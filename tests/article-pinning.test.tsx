// add-article-pinning unit test'leri. Uygulamaya <App /> (router içinde), api istemcisi, fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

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

// İki makalenin de yazarı jake'tir.
const older = {
  slug: 'eski-makale',
  title: 'Eski makale',
  description: 'Açıklama',
  body: 'Gövde',
  tagList: ['dragons'],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const newer = {
  ...older,
  slug: 'yeni-makale',
  title: 'Yeni makale',
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

const serverError = () => new Response('Internal Server Error', { status: 500 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let articles: (typeof older)[];
// Sabit makalenin `slug` değeri; yazarın en fazla bir sabit makalesi vardır.
let pinnedSlug: string | null;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const lastList = () => callsTo('GET /api/articles').at(-1);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

const seen = (article: typeof older) => ({ ...article, pinned: article.slug === pinnedSlug });

function preview(article: typeof older) {
  const { body: _body, ...rest } = seen(article);
  return rest;
}

// Sahte API: gerçek API gibi sabit makaleyi yalnızca `author` ve `pinnedFirst=true` birlikte
// gönderildiğinde öne alır.
function listArticles(call: ApiCall) {
  const author = call.query.get('author');
  const limit = Number(call.query.get('limit') ?? 20);
  const offset = Number(call.query.get('offset') ?? 0);
  const matching = articles
    .filter((article) => author === null || article.author.username === author)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (author !== null && call.query.get('pinnedFirst') === 'true') {
    matching.sort((a, b) => Number(b.slug === pinnedSlug) - Number(a.slug === pinnedSlug));
  }
  return json(200, {
    articles: matching.slice(offset, offset + limit).map(preview),
    articlesCount: matching.length,
  });
}

function withArticles(list: (typeof older)[]) {
  articles = list;
  for (const article of list) {
    const path = `/api/articles/${article.slug}`;
    on(`GET ${path}`, () => json(200, { article: seen(article) }));
    on(`GET ${path}/comments`, () => json(200, { comments: [] }));
    on(`POST ${path}/pin`, () => {
      pinnedSlug = article.slug;
      return json(200, { article: seen(article) });
    });
    on(`DELETE ${path}/pin`, () => {
      if (pinnedSlug === article.slug) pinnedSlug = null;
      return json(200, { article: seen(article) });
    });
  }
}

beforeEach(() => {
  calls = [];
  routes = {};
  pinnedSlug = null;
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/profiles/jake', () =>
    json(200, {
      profile: {
        username: 'jake',
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
      },
    }),
  );
  on('GET /api/articles', listArticles);
  on('GET /api/articles/feed', () =>
    json(200, { articles: articles.map(preview), articlesCount: articles.length }),
  );
  withArticles([newer, older]);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(user: User) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function closeApp() {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
// Sabitleme düğmeleri `Diğer işlemler` menüsündedir; sorgudan önce menü açılır.
function menuButton(name: string) {
  const toggle = button('Diğer işlemler');
  if (toggle && toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  return button(name);
}

const pinButton = () => menuButton('Makaleyi Sabitle');
const unpinButton = () => menuButton('Sabitlemeyi Kaldır');

async function find(query: () => HTMLButtonElement | null) {
  await waitFor(() => expect(query()).not.toBeNull());
  return query()!;
}

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const cardOf = (title: string) =>
  cards().find((card) => card.querySelector('.preview-link h1')?.textContent?.trim() === title);

const pageText = () => document.body.textContent ?? '';

function follow(selector: string) {
  const link = document.querySelector(selector);
  expect(link).not.toBeNull();
  fireEvent.click(link!);
}

// 2.1: API istemcisi

test.each([
  { pinned: true, method: 'POST' },
  { pinned: false, method: 'DELETE' },
])(
  '[add-article-pinning#2.1] setPinned($pinned) sends $method with the token and returns the article',
  async ({ pinned, method }) => {
    if (!pinned) pinnedSlug = older.slug;
    const { setPinned } = await import('../src/api');

    const result = await setPinned(jake.token, older.slug, pinned);

    expect(result).toEqual({ ok: true, article: { ...older, pinned } });
    const sent = callsTo(`${method} /api/articles/${older.slug}/pin`);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  },
);

test('[add-article-pinning#2.1] setPinned reports a server error and a network failure', async () => {
  const { setPinned } = await import('../src/api');
  const failed = { ok: false, errors: ['İstek tamamlanamadı'] };

  on(`POST /api/articles/${older.slug}/pin`, serverError);
  expect(await setPinned(jake.token, older.slug, true)).toEqual(failed);

  on(`DELETE /api/articles/${older.slug}/pin`, () => {
    throw new TypeError('network');
  });
  expect(await setPinned(jake.token, older.slug, false)).toEqual(failed);
});

test('[add-article-pinning#2.1] fetchArticles sends pinnedFirst only when it is given', async () => {
  const { fetchArticles } = await import('../src/api');

  await fetchArticles({ limit: 20, offset: 0, author: 'jake', pinnedFirst: true }, null);
  expect(lastList()!.query.get('pinnedFirst')).toBe('true');
  expect(lastList()!.query.get('author')).toBe('jake');

  await fetchArticles({ limit: 20, offset: 0, author: 'jake' }, null);
  expect(lastList()!.query.has('pinnedFirst')).toBe(false);
});

// 2.2: makale sayfasındaki düğme

test('[add-article-pinning#2.2] the author pins the article and it stays pinned after a reload', async () => {
  signedIn(jake);
  await openApp(`/article/${older.slug}`);
  const pin = await find(pinButton);
  expect(unpinButton()).toBeNull();

  fireEvent.click(pin);

  await waitFor(() => expect(unpinButton()).not.toBeNull());
  expect(pinButton()).toBeNull();
  const sent = callsTo(`POST /api/articles/${older.slug}/pin`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);

  closeApp();
  await openApp(`/article/${older.slug}`);
  await find(unpinButton);
  expect(pinButton()).toBeNull();
});

test('[add-article-pinning#2.2] the author unpins a pinned article', async () => {
  pinnedSlug = older.slug;
  signedIn(jake);
  await openApp(`/article/${older.slug}`);
  const unpin = await find(unpinButton);
  expect(pinButton()).toBeNull();

  fireEvent.click(unpin);

  await waitFor(() => expect(pinButton()).not.toBeNull());
  expect(unpinButton()).toBeNull();
  expect(callsTo(`DELETE /api/articles/${older.slug}/pin`)).toHaveLength(1);
  expect(pinnedSlug).toBeNull();
});

test('[add-article-pinning#2.2] the button is disabled while the request is pending', async () => {
  let respond!: (response: Response) => void;
  on(
    `POST /api/articles/${older.slug}/pin`,
    () => new Promise<Response>((resolve) => (respond = resolve)),
  );
  signedIn(jake);
  await openApp(`/article/${older.slug}`);
  const pin = await find(pinButton);

  fireEvent.click(pin);

  await waitFor(() => expect(pinButton()?.disabled).toBe(true));
  fireEvent.click(pinButton()!);
  expect(callsTo(`POST /api/articles/${older.slug}/pin`)).toHaveLength(1);

  respond(json(200, { article: { ...older, pinned: true } }));
  await waitFor(() => expect(unpinButton()?.disabled).toBe(false));
});

test.each([
  { method: 'POST', pinned: false, name: 'Makaleyi Sabitle' },
  { method: 'DELETE', pinned: true, name: 'Sabitlemeyi Kaldır' },
])(
  '[add-article-pinning#2.2] a failing $method request keeps the button and shows an error',
  async ({ method, pinned, name }) => {
    if (pinned) pinnedSlug = older.slug;
    on(`${method} /api/articles/${older.slug}/pin`, serverError);
    signedIn(jake);
    await openApp(`/article/${older.slug}`);

    fireEvent.click(await find(() => menuButton(name)));

    await waitFor(() =>
      expect(document.querySelector('.error-messages')?.textContent).toContain(
        'İstek tamamlanamadı',
      ),
    );
    await waitFor(() => expect(menuButton(name)?.disabled).toBe(false));
  },
);

test.each([
  ['a visitor', null],
  ['a signed in reader', anna],
])('[add-article-pinning#2.2] %s gets no pin button', async (_who, account) => {
  pinnedSlug = older.slug;
  if (account) signedIn(account);
  await openApp(`/article/${older.slug}`);
  // Takip düğmesi, oturum durumu belli olduktan sonra yazar olmayanlara görünür.
  await find(() => button('Takip et: jake'));
  if (account) {
    await waitFor(() =>
      expect(document.querySelector('.navbar a[href="/profile/anna"]')).not.toBeNull(),
    );
  }

  expect(pinButton()).toBeNull();
  expect(unpinButton()).toBeNull();
});

test('[add-article-pinning#2.2] a draft has no pin button even for its author', async () => {
  withArticles([{ ...older, draft: true }]);
  signedIn(jake);
  await openApp(`/article/${older.slug}`);
  await find(() => menuButton('Makaleyi Sil'));

  expect(pinButton()).toBeNull();
  expect(unpinButton()).toBeNull();
});

// 2.3: profilin My Articles sekmesi

test('[add-article-pinning#2.3] a visitor sees the pinned article first with the Pinned label', async () => {
  pinnedSlug = older.slug;
  await openApp('/profile/jake');

  await waitFor(() => expect(cardTitles()).toEqual([older.title, newer.title]));
  expect(cardOf(older.title)!.textContent).toContain('Sabitlendi');
  expect(cardOf(newer.title)!.textContent).not.toContain('Sabitlendi');
  expect(lastList()!.query.get('pinnedFirst')).toBe('true');
  expect(lastList()!.query.get('author')).toBe('jake');
});

test('[add-article-pinning#2.3] the second page of My Articles keeps the pinned order', async () => {
  const many = Array.from({ length: 21 }, (_, index) => ({
    ...older,
    slug: `makale-${index + 1}`,
    title: `Makale ${index + 1}`,
    createdAt: `2026-12-01T10:${String(index).padStart(2, '0')}:00.000Z`,
  }));
  withArticles(many);
  pinnedSlug = 'makale-1';

  await openApp('/profile/jake?page=2');

  // İlk sayfa: sabit "Makale 1" ve 21'den 3'e kadar; ikinci sayfada yalnızca "Makale 2" kalır.
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 2']));
  expect(lastList()!.query.get('pinnedFirst')).toBe('true');
  expect(pageText()).not.toContain('Sabitlendi');
});

// 2.4: düğme, profil sırası ve etiketin öteki listelerde görünmemesi

test('[add-article-pinning#2.4] an article pinned on its page moves to the top of the profile', async () => {
  signedIn(jake);
  await openApp(`/article/${older.slug}`);
  fireEvent.click(await find(pinButton));
  await find(unpinButton);

  follow('.article-meta a.author');

  await waitFor(() => expect(cardTitles()).toEqual([older.title, newer.title]));
  expect(cardOf(older.title)!.textContent).toContain('Sabitlendi');

  follow('nav.navbar a[href="/"]');

  await waitFor(() => expect(cardTitles()).toEqual([newer.title, older.title]));
  expect(pageText()).not.toContain('Sabitlendi');
});

test('[add-article-pinning#2.4] the label disappears on the Favorited Articles tab', async () => {
  pinnedSlug = older.slug;
  await openApp('/profile/jake');
  await waitFor(() => expect(cardOf(older.title)?.textContent).toContain('Sabitlendi'));

  follow('.profile-page a[href="/profile/jake/favorites"]');

  await waitFor(() => expect(lastList()!.query.get('favorited')).toBe('jake'));
  await waitFor(() => expect(cardTitles()).toEqual([newer.title, older.title]));
  expect(lastList()!.query.has('pinnedFirst')).toBe(false);
  expect(pageText()).not.toContain('Sabitlendi');
});

test.each([
  ['the home page', '/'],
  ['the tag page', '/tag/dragons'],
  ['the Most Favorited list', '/?feed=popular'],
  ['the search results', '/?q=makale'],
  ['Your Feed', '/?feed=following'],
])('[add-article-pinning#2.4] %s shows no Pinned label', async (_name, path) => {
  pinnedSlug = older.slug;
  if (path === '/?feed=following') signedIn(anna);
  await openApp(path);

  await waitFor(() => expect(cardTitles()).toEqual([newer.title, older.title]));

  expect(pageText()).not.toContain('Sabitlendi');
  expect(calls.some((call) => call.query.has('pinnedFirst'))).toBe(false);
});
