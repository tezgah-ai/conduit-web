// add-draft-articles unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve window.__conduit_debug__ üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type Article = {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  draft: boolean;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: string;
};

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const published: Article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const unfinished: Article = {
  ...published,
  slug: 'unfinished-story',
  title: 'Unfinished story',
  draft: true,
};

// API'nin döndürdüğü sırayla: "Taslak <count>" ilk, "Taslak 1" son sıradadır.
const manyDrafts = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...unfinished, slug: `taslak-${number}`, title: `Taslak ${number}` };
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

const tokenOf = (call: ApiCall) => call.headers.get('Authorization')?.replace(/^Token /, '');

const preview = ({ body: _body, ...rest }: Article) => rest;

const listResponse = (call: ApiCall, articles: Article[]) => {
  const limit = Number(call.query.get('limit') ?? 20);
  const offset = Number(call.query.get('offset') ?? 0);
  return json(200, {
    articles: articles.slice(offset, offset + limit).map(preview),
    articlesCount: articles.length,
  });
};

// Sahte API: makaleyi saklar. Taslağı gerçek API gibi yalnızca yazarına gösterir ve
// taslağın yorum endpoint'i 404 döner.
function withArticle(initial: Article) {
  let current: Article = { ...initial };
  const path = `/api/articles/${initial.slug}`;
  on(`GET ${path}`, (call) =>
    current.draft && tokenOf(call) !== jake.token ? notFound() : json(200, { article: current }),
  );
  on(`PUT ${path}`, (call) => {
    current = { ...current, ...JSON.parse(call.body).article };
    return json(200, { article: current });
  });
  on(`GET ${path}/comments`, () => (current.draft ? notFound() : json(200, { comments: [] })));
}

function acceptsNewArticle() {
  on('POST /api/articles', (call) => {
    const article: Article = {
      ...unfinished,
      tagList: [],
      draft: false,
      ...JSON.parse(call.body).article,
    };
    withArticle(article);
    return json(201, { article });
  });
}

function withDrafts(drafts: Article[]) {
  on('GET /api/articles/drafts', (call) =>
    tokenOf(call) === jake.token
      ? listResponse(call, drafts)
      : json(401, { errors: { token: ['is missing'] } }),
  );
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/profiles/jake', () =>
    json(200, { profile: { username: 'jake', bio: null, image: null, following: false } }),
  );
  on('GET /api/articles', (call) => listResponse(call, [published]));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname, search } = useLocation();
    return <output data-testid="location">{pathname + search}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function closeApp() {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

const sessionRestored = () =>
  waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));

// Bekleyen istek cevaplarının sayfaya işlenmesi için.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const address = () => screen.getByTestId('location').textContent;

function field(selector: string) {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}

const titleInput = () => field('input[name="title"]');

const fill = (selector: string, value: string) =>
  fireEvent.change(field(selector), { target: { value } });

function fillRequired() {
  fill('input[name="title"]', unfinished.title);
  fill('input[name="description"]', unfinished.description);
  fill('textarea[name="body"]', unfinished.body);
}

const saveDraftButton = () => screen.queryByRole('button', { name: 'Taslak Kaydet' });

const saveDraft = () => fireEvent.click(screen.getByRole('button', { name: 'Taslak Kaydet' }));

const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Yayımla' }));

const sentArticle = (route: string) => JSON.parse(callsTo(route)[0].body).article;

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

const pageText = () => document.querySelector('.article-page')?.textContent ?? '';

const draftMarkers = () =>
  Array.from(document.querySelectorAll('.article-page *')).filter(
    (element) => element.textContent?.trim() === 'Taslak',
  );

const commentBox = () => document.querySelector('textarea[placeholder="Yorum yazın..."]');

const draftsLink = () => screen.queryByRole('link', { name: 'Taslaklar' });

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const pageItems = () => Array.from(document.querySelectorAll('.pagination .page-item'));

async function openEditor(article?: Article) {
  signedIn();
  if (article) withArticle(article);
  await openApp(article ? `/editor/${article.slug}` : '/editor');
  await waitFor(() => expect(titleInput().value).toBe(article?.title ?? ''));
}

async function openArticle(article: Article) {
  withArticle(article);
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(pageText()).toContain(article.title));
}

// 2.1: API istemcisi

test('[add-draft-articles#2.1] the Drafts page reads GET /api/articles/drafts with the token', async () => {
  signedIn();
  withDrafts([unfinished]);
  await openApp('/profile/jake/drafts');

  await waitFor(() => expect(cardTitles()).toEqual([unfinished.title]));
  const call = callsTo('GET /api/articles/drafts').at(-1)!;
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.query.get('limit') ?? '20').toBe('20');
  expect(call.query.get('offset') ?? '0').toBe('0');
});

// 2.2: editor

test('[add-draft-articles#2.2] Save Draft creates a draft and opens its page', async () => {
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  saveDraft();

  await waitFor(() => expect(address()).toBe(`/article/${unfinished.slug}`));
  expect(callsTo('POST /api/articles')).toHaveLength(1);
  expect(sentArticle('POST /api/articles')).toEqual({
    title: unfinished.title,
    description: unfinished.description,
    body: unfinished.body,
    tagList: [],
    draft: true,
  });
  await waitFor(() => expect(draftMarkers().length).toBeGreaterThan(0));
});

test('[add-draft-articles#2.2] Publish Article on a new article sends draft false', async () => {
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  publish();

  await waitFor(() => expect(callsTo('POST /api/articles')).toHaveLength(1));
  expect(sentArticle('POST /api/articles').draft).toBe(false);
});

test('[add-draft-articles#2.2] Save Draft on an edited draft keeps it a draft', async () => {
  await openEditor(unfinished);

  fill('textarea[name="body"]', 'yeni gövde');
  saveDraft();

  const route = `PUT /api/articles/${unfinished.slug}`;
  await waitFor(() => expect(address()).toBe(`/article/${unfinished.slug}`));
  expect(callsTo(route)).toHaveLength(1);
  expect(sentArticle(route).body).toBe('yeni gövde');
  expect(sentArticle(route).draft).toBe(true);
  await waitFor(() =>
    expect(document.querySelector('.article-content')?.textContent).toContain('yeni gövde'),
  );
});

test.each([unfinished, published])(
  '[add-draft-articles#2.2] Publish Article on the editor of $slug sends draft false',
  async (article) => {
    await openEditor(article);

    publish();

    const route = `PUT /api/articles/${article.slug}`;
    await waitFor(() => expect(address()).toBe(`/article/${article.slug}`));
    expect(callsTo(route)).toHaveLength(1);
    expect(sentArticle(route).draft).toBe(false);
  },
);

test('[add-draft-articles#2.2] Save Draft is offered for a draft but not for a published article', async () => {
  await openEditor(unfinished);
  expect(saveDraftButton()).not.toBeNull();
  expect(screen.queryByRole('button', { name: 'Makaleyi Yayımla' })).not.toBeNull();

  closeApp();
  await openEditor(published);

  expect(screen.queryByRole('button', { name: 'Makaleyi Yayımla' })).not.toBeNull();
  expect(saveDraftButton()).toBeNull();
});

test('[add-draft-articles#2.2] API errors of Save Draft are listed and the editor stays open', async () => {
  on('POST /api/articles', () => json(422, { errors: { title: ["can't be blank"] } }));
  await openEditor();

  saveDraft();

  await waitFor(() => expect(errorMessages()).toContain('Başlık boş bırakılamaz'));
  expect(address()).toBe('/editor');
});

// 2.3: makale sayfası

test('[add-draft-articles#2.3] the author sees Draft without comments or favorite button', async () => {
  signedIn();
  await openArticle(unfinished);
  await sessionRestored();
  await settle();

  expect(draftMarkers().length).toBeGreaterThan(0);
  expect(commentBox()).toBeNull();
  expect(screen.queryByRole('button', { name: /Favorilere Ekle/ })).toBeNull();
  expect(document.querySelector('.error-messages')).toBeNull();
  expect(screen.queryByText('İstek tamamlanamadı')).toBeNull();
});

test('[add-draft-articles#2.3] only a draft is marked, a published article keeps its comment form', async () => {
  signedIn();
  await openArticle(unfinished);
  expect(draftMarkers().length).toBeGreaterThan(0);

  closeApp();
  signedIn();
  await openArticle(published);

  await waitFor(() => expect(commentBox()).not.toBeNull());
  expect(draftMarkers()).toHaveLength(0);
});

// 2.4: profil

test('[add-draft-articles#2.4] the Drafts tab opens the drafts in API order without buttons', async () => {
  signedIn();
  withDrafts(manyDrafts(2));
  await openApp('/profile/jake');
  await sessionRestored();
  await waitFor(() => expect(draftsLink()).not.toBeNull());

  fireEvent.click(draftsLink()!);

  await waitFor(() => expect(address()).toBe('/profile/jake/drafts'));
  await waitFor(() => expect(cardTitles()).toEqual(['Taslak 2', 'Taslak 1']));
  expect(draftsLink()?.classList.contains('active')).toBe(true);
  expect(document.querySelectorAll('.article-preview button')).toHaveLength(0);
});

test.each([
  { who: 'a visitor', user: null },
  { who: 'another user', user: anna },
])('[add-draft-articles#2.4] $who does not get the Drafts tab', async ({ user }) => {
  signedIn();
  await openApp('/profile/jake');
  await waitFor(() => expect(draftsLink()?.getAttribute('href')).toBe('/profile/jake/drafts'));

  closeApp();
  if (user) signedIn(user);
  await openApp('/profile/jake');
  await waitFor(() =>
    expect(debug().getAuthState()).toBe(user ? 'authenticated' : 'unauthenticated'),
  );
  await waitFor(() => expect(cardTitles()).toEqual([published.title]));

  expect(draftsLink()).toBeNull();
});

test.each([
  { who: 'a visitor', user: null },
  { who: 'another user', user: anna },
])(
  '[add-draft-articles#2.4] $who opening the drafts address is sent to the profile',
  async ({ user }) => {
    if (user) signedIn(user);
    withDrafts([unfinished]);
    await openApp('/profile/jake/drafts');

    await waitFor(() => expect(address()).toBe('/profile/jake'));
    await waitFor(() => expect(cardTitles()).toEqual([published.title]));
    expect(screen.queryByText(unfinished.title)).toBeNull();
  },
);

test('[add-draft-articles#2.4] the Drafts page stays while the session is being restored', async () => {
  localStorage.setItem('jwtToken', jake.token);
  let respond!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (respond = resolve)));
  withDrafts([unfinished]);
  await openApp('/profile/jake/drafts');

  await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
  await settle();
  expect(address()).toBe('/profile/jake/drafts');

  await act(async () => respond(json(200, { user: jake })));

  await waitFor(() => expect(cardTitles()).toEqual([unfinished.title]));
  expect(address()).toBe('/profile/jake/drafts');
  expect(draftsLink()?.classList.contains('active')).toBe(true);
});

test('[add-draft-articles#2.4] an empty Drafts page shows the empty feed message', async () => {
  signedIn();
  withDrafts([]);
  await openApp('/profile/jake/drafts');

  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-draft-articles#2.4] the second Drafts page shows the last of 21 drafts', async () => {
  signedIn();
  withDrafts(manyDrafts(21));
  await openApp('/profile/jake/drafts');
  await waitFor(() => expect(pageItems()).toHaveLength(2));
  expect(cards()).toHaveLength(20);

  const second = pageItems()[1];
  fireEvent.click(second.querySelector('a, button') ?? second);

  await waitFor(() => expect(address()).toBe('/profile/jake/drafts?page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Taslak 1']));
});

// 2.5: yeni davranışların birlikte çalışması

test('[add-draft-articles#2.5] a saved draft can be edited and published from its page', async () => {
  acceptsNewArticle();
  await openEditor();
  fillRequired();
  saveDraft();
  await waitFor(() => expect(draftMarkers().length).toBeGreaterThan(0));

  fireEvent.click(screen.getByRole('link', { name: 'Makaleyi Düzenle' }));
  await waitFor(() => expect(titleInput().value).toBe(unfinished.title));
  publish();

  await waitFor(() => expect(address()).toBe(`/article/${unfinished.slug}`));
  await waitFor(() => expect(commentBox()).not.toBeNull());
  expect(draftMarkers()).toHaveLength(0);
});
