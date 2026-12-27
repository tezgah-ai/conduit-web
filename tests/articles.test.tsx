// add-articles unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage
// ve window.__conduit_debug__ üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const dragon: Article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons', 'training'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let navigateTo: (path: string) => unknown;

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
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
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
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    navigateTo = useNavigate();
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

const address = () => screen.getByTestId('location').textContent;

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: makaleyi saklar; GET, PUT ve DELETE aynı kaydı görür.
function withArticle(initial: Article = dragon) {
  let current: Article | null = { ...initial };
  const path = `/api/articles/${initial.slug}`;
  on(`GET ${path}`, () => (current ? json(200, { article: current }) : notFound()));
  on(`PUT ${path}`, (call) => {
    current = { ...current!, ...JSON.parse(call.body).article };
    return json(200, { article: current });
  });
  on(`DELETE ${path}`, () => {
    current = null;
    return new Response(null, { status: 204 });
  });
}

function acceptsNewArticle() {
  on('POST /api/articles', (call) => {
    const article: Article = { ...dragon, tagList: [], ...JSON.parse(call.body).article };
    withArticle(article);
    return json(201, { article });
  });
}

const sentArticle = (route: string) => JSON.parse(callsTo(route)[0].body).article;

const selectors = {
  title: 'input[name="title"]',
  description: 'input[name="description"]',
  body: 'textarea[name="body"]',
  tags: 'input[placeholder="Etiket girin"]',
};

type Field = keyof typeof selectors;

function field(name: Field) {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selectors[name]);
  expect(element, selectors[name]).not.toBeNull();
  return element!;
}

const fill = (name: Field, value: string) => fireEvent.change(field(name), { target: { value } });

function fillRequired() {
  fill('title', dragon.title);
  fill('description', dragon.description);
  fill('body', dragon.body);
}

// Tarayıcı gibi davranır: Enter engellenmezse formun submit butonu tetiklenir.
function pressEnter() {
  const input = field('tags');
  const enter = { key: 'Enter', code: 'Enter', keyCode: 13, charCode: 13 };
  const allowed = fireEvent.keyDown(input, enter) && fireEvent.keyPress(input, enter);
  if (allowed) {
    const submitter = input.form?.querySelector(
      'button:not([type]), button[type="submit"], input[type="submit"]',
    );
    if (submitter) fireEvent.click(submitter);
  }
  fireEvent.keyUp(input, enter);
}

function addTag(tag: string) {
  fill('tags', tag);
  pressEnter();
}

const shownTags = () =>
  Array.from(document.querySelectorAll('.tag-list .tag-pill')).map((tag) => tag.textContent?.trim());

function removeTag(tag: string) {
  const icon = Array.from(document.querySelectorAll('.tag-list .ion-close-round')).find(
    (element) => element.parentElement?.textContent?.trim() === tag,
  );
  expect(icon, `"${tag}" etiketinin .ion-close-round ikonu`).toBeTruthy();
  fireEvent.click(icon!);
}

const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Yayımla' }));

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

const pageText = () => document.querySelector('.article-page')?.textContent ?? '';

const content = () => document.querySelector('.article-content');

const editLinks = () => screen.queryAllByRole('link', { name: 'Makaleyi Düzenle' });

const deleteButtons = () => screen.queryAllByRole('button', { name: 'Makaleyi Sil' });

const menuToggle = () => screen.queryByRole('button', { name: 'Diğer işlemler' });

// `Makaleyi Sil` menüdedir ve onay penceresi ister.
async function openMenu() {
  await waitFor(() => expect(menuToggle()).not.toBeNull());
  fireEvent.click(menuToggle()!);
}

async function deleteFromMenu() {
  // jsdom <dialog> yöntemlerini sağlamayabilir.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  await openMenu();
  fireEvent.click(deleteButtons()[0]);
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Makaleyi Sil' }));
}

const newArticleLink = () =>
  Array.from(document.querySelectorAll('nav.navbar a')).find(
    (link) => link.textContent?.trim() === 'Yeni Makale',
  );

async function openEditor(path = '/editor') {
  await openApp(path);
  await waitFor(() => field('title'));
}

async function openEditPage(article: Article = dragon) {
  signedIn();
  withArticle(article);
  await openApp(`/editor/${article.slug}`);
  await waitFor(() => expect(field('title').value).toBe(article.title));
}

async function openArticle(article: Article = dragon) {
  withArticle(article);
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(pageText()).toContain(article.title));
}

// 2.1: API client

test('[add-articles#2.1] the article page reads the article with GET /api/articles/:slug', async () => {
  await openArticle();

  expect(callsTo(`GET /api/articles/${dragon.slug}`).length).toBeGreaterThan(0);
});

test('[add-articles#2.1] publishing sends POST /api/articles with the token and a JSON body', async () => {
  signedIn();
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  addTag('dragons');
  addTag('training');
  publish();

  await waitFor(() => expect(callsTo('POST /api/articles')).toHaveLength(1));
  const [call] = callsTo('POST /api/articles');
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(sentArticle('POST /api/articles')).toEqual({
    title: dragon.title,
    description: dragon.description,
    body: dragon.body,
    tagList: ['dragons', 'training'],
    draft: false,
  });
});

test('[add-articles#2.1] saving an edit sends PUT /api/articles/:slug with the token', async () => {
  await openEditPage();

  fill('body', 'yeni gövde');
  publish();

  const route = `PUT /api/articles/${dragon.slug}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  const [call] = callsTo(route);
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(sentArticle(route).body).toBe('yeni gövde');
});

test('[add-articles#2.1] deleting sends DELETE /api/articles/:slug with the token', async () => {
  signedIn();
  await openArticle();

  await deleteFromMenu();

  const route = `DELETE /api/articles/${dragon.slug}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

// 2.2: /article/:slug

test('[add-articles#2.2] a visitor sees the title, author, tags and Markdown body', async () => {
  await openArticle({ ...dragon, body: '## Başlık\n\nBu **kalın** bir metin.' });

  expect(pageText()).toContain('jake');
  expect(pageText()).toContain('dragons');
  expect(pageText()).toContain('training');
  expect(content()?.querySelector('h2')?.textContent).toBe('Başlık');
  expect(content()?.querySelector('strong')?.textContent).toBe('kalın');
  expect(address()).toBe(`/article/${dragon.slug}`);
});

test('[add-articles#2.2] raw HTML in the body does not become active elements', async () => {
  await openArticle({
    ...dragon,
    body: [
      'güvenli metin',
      '<script>window.__xss = 1</script>',
      '<img src="x" onerror="window.__xss = 2">',
      '<a href="javascript:window.__xss=4">ham link</a>',
    ].join('\n\n'),
  });

  await waitFor(() => expect(content()?.textContent).toContain('güvenli metin'));
  expect(content()!.querySelector('script')).toBeNull();
  expect(content()!.querySelector('[onerror]')).toBeNull();
  const hrefs = Array.from(content()!.querySelectorAll('a'), (link) => link.protocol);
  expect(hrefs).not.toContain('javascript:');
  expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
});

test('[add-articles#2.2] javascript: links are neutralised and safe links are kept', async () => {
  await openArticle({
    ...dragon,
    body: [
      '[tıkla](javascript:window.__xss=3)',
      '[büyük](JavaScript:window.__xss=5)',
      '[belge](https://example.com/docs)',
    ].join('\n\n'),
  });

  await waitFor(() =>
    expect(content()?.querySelector('a[href="https://example.com/docs"]')?.textContent).toBe(
      'belge',
    ),
  );
  const protocols = Array.from(content()!.querySelectorAll('a'), (link) => link.protocol);
  expect(protocols).not.toContain('javascript:');
});

test('[add-articles#2.2] a missing article shows "Makale bulunamadı"', async () => {
  await openApp('/article/no-such-article');

  expect(await screen.findByText('Makale bulunamadı')).toBeTruthy();
});

// 2.3: yazar işlemleri

test('[add-articles#2.3] Edit Article takes the author to the filled editor', async () => {
  signedIn();
  await openArticle();
  await waitFor(() => expect(editLinks().length).toBeGreaterThan(0));
  await openMenu();
  expect(deleteButtons().length).toBeGreaterThan(0);

  fireEvent.click(editLinks()[0]);

  await waitFor(() => expect(address()).toBe(`/editor/${dragon.slug}`));
  await waitFor(() => expect(field('title').value).toBe(dragon.title));
});

test('[add-articles#2.3] Delete Article removes the article and opens the home page', async () => {
  signedIn();
  await openArticle();

  await deleteFromMenu();

  await waitFor(() => expect(address()).toBe('/'));
  expect(callsTo(`DELETE /api/articles/${dragon.slug}`)).toHaveLength(1);
});

test('[add-articles#2.3] another signed in user sees no author actions', async () => {
  signedIn(anna);
  await openArticle();
  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));

  expect(editLinks()).toHaveLength(0);
  expect(deleteButtons()).toHaveLength(0);
});

test('[add-articles#2.3] a visitor sees no author actions', async () => {
  await openArticle();

  expect(editLinks()).toHaveLength(0);
  expect(deleteButtons()).toHaveLength(0);
});

// 2.4: /editor ve /editor/:slug

test('[add-articles#2.4] publishing opens the page of the new article', async () => {
  signedIn();
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  publish();

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  await waitFor(() => expect(pageText()).toContain(dragon.title));
});

test('[add-articles#2.4] Enter adds the tag without submitting the form', async () => {
  signedIn();
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  addTag('a');

  await waitFor(() => expect(shownTags()).toEqual(['a']));
  expect(field('tags').value).toBe('');
  expect(address()).toBe('/editor');
  expect(callsTo('POST /api/articles')).toHaveLength(0);
});

test('[add-articles#2.4] a removed tag is not sent', async () => {
  signedIn();
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  addTag('a');
  addTag('b');
  removeTag('a');
  expect(shownTags()).toEqual(['b']);
  publish();

  await waitFor(() => expect(callsTo('POST /api/articles')).toHaveLength(1));
  expect(sentArticle('POST /api/articles').tagList).toEqual(['b']);
});

test('[add-articles#2.4] API errors are listed and the editor stays open', async () => {
  signedIn();
  on('POST /api/articles', () =>
    json(422, {
      errors: {
        title: ["can't be blank"],
        description: ["can't be blank"],
        body: ["can't be blank"],
      },
    }),
  );
  await openEditor();

  publish();

  await waitFor(() => expect(errorMessages()).toHaveLength(3));
  expect(errorMessages()).toEqual(
    expect.arrayContaining([
      'Başlık boş bırakılamaz',
      'Açıklama boş bırakılamaz',
      'Metin boş bırakılamaz',
    ]),
  );
  expect(address()).toBe('/editor');
});

test('[add-articles#2.4] the edit form opens filled with the article', async () => {
  await openEditPage();

  expect(field('description').value).toBe(dragon.description);
  expect(field('body').value).toBe(dragon.body);
  expect(shownTags()).toEqual(dragon.tagList);
});

test('[add-articles#2.4] saving an edit with all tags removed opens the updated article', async () => {
  await openEditPage();

  fill('body', 'yeni gövde');
  removeTag('dragons');
  removeTag('training');
  publish();

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  await waitFor(() => expect(content()?.textContent).toContain('yeni gövde'));
  expect(sentArticle(`PUT /api/articles/${dragon.slug}`).tagList).toEqual([]);
});

test('[add-articles#2.4] a missing article shows "Makale bulunamadı" instead of the form', async () => {
  signedIn();
  await openApp('/editor/no-such-article');

  expect(await screen.findByText('Makale bulunamadı')).toBeTruthy();
  expect(document.querySelector(selectors.title)).toBeNull();
});

test('[add-articles#2.4] the form is reset when moving between /editor/:slug and /editor', async () => {
  await openEditPage();

  await act(async () => {
    await navigateTo('/editor');
  });

  await waitFor(() => expect(field('title').value).toBe(''));
  expect(field('description').value).toBe('');
  expect(field('body').value).toBe('');
  expect(shownTags()).toEqual([]);

  fill('title', 'taslak');
  await act(async () => {
    await navigateTo(`/editor/${dragon.slug}`);
  });

  await waitFor(() => expect(field('title').value).toBe(dragon.title));
  expect(shownTags()).toEqual(dragon.tagList);
});

// 2.5: editor erişim kuralları

test.each(['/editor', `/editor/${dragon.slug}`])(
  '[add-articles#2.5] a visitor opening %s is sent to /login',
  async (path) => {
    withArticle();
    await openApp(path);

    await waitFor(() => expect(address()).toBe('/login'));
  },
);

test('[add-articles#2.5] an invalid stored token leads from /editor to /login', async () => {
  localStorage.setItem('jwtToken', 'abc.def.ghi');
  on('GET /api/user', () => json(401, { errors: { token: ['is invalid'] } }));
  await openApp('/editor');

  await waitFor(() => expect(address()).toBe('/login'));
});

test.each(['/editor', `/editor/${dragon.slug}`])(
  '[add-articles#2.5] %s is not redirected while the session is being restored',
  async (path) => {
    localStorage.setItem('jwtToken', jake.token);
    let respond!: (response: Response) => void;
    on('GET /api/user', () => new Promise<Response>((resolve) => (respond = resolve)));
    withArticle();
    await openApp(path);

    await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
    // Makale cevabı oturumdan önce işlensin.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    expect(address()).toBe(path);

    await act(async () => respond(json(200, { user: jake })));

    await waitFor(() =>
      expect(field('title').value).toBe(path === '/editor' ? '' : dragon.title),
    );
    expect(address()).toBe(path);
  },
);

test('[add-articles#2.5] a user who is not the author is sent to the article page', async () => {
  signedIn(anna);
  withArticle();
  await openApp(`/editor/${dragon.slug}`);

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
});

// 2.6: navbar

test('[add-articles#2.6] the New Article link of a signed in user opens the editor', async () => {
  signedIn();
  await openApp('/');

  await waitFor(() => expect(newArticleLink()?.getAttribute('href')).toBe('/editor'));
  fireEvent.click(newArticleLink()!);

  await waitFor(() => expect(address()).toBe('/editor'));
  await waitFor(() => field('title'));
});

test('[add-articles#2.6] only a signed in user has the New Article link', async () => {
  signedIn();
  await openApp('/');
  await waitFor(() => expect(newArticleLink()).toBeTruthy());

  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  expect(newArticleLink()).toBeUndefined();
});
