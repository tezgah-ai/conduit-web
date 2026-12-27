// add-read-later unit test'leri. Uygulamaya <App /> (router içinde), api istemcisi, fetch ve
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

// Makalelerin yazarı jake'tir; okuyan anna'dır.
const first = {
  slug: 'ilk-makale',
  title: 'İlk makale',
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
  pinned: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const second = {
  ...first,
  slug: 'ikinci-makale',
  title: 'İkinci makale',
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
let articles: (typeof first)[];
// anna'nın okuma listesindeki `slug` değerleri; en son kaydedilen baştadır.
let saved: string[];
// Uygulamanın o anki adresi.
let address: string;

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
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

// Gerçek API gibi `readLater` yalnızca listenin sahibinin token'ı ile true olur.
const seen = (article: typeof first, call: ApiCall) => ({
  ...article,
  readLater:
    call.headers.get('Authorization') === `Token ${anna.token}` && saved.includes(article.slug),
});

function preview(article: typeof first, call: ApiCall) {
  const { body: _body, ...rest } = seen(article, call);
  return rest;
}

function page(list: (typeof first)[], call: ApiCall) {
  const limit = Number(call.query.get('limit') ?? 20);
  const offset = Number(call.query.get('offset') ?? 0);
  return json(200, {
    articles: list.slice(offset, offset + limit).map((article) => preview(article, call)),
    articlesCount: list.length,
  });
}

function withArticles(list: (typeof first)[]) {
  articles = list;
  for (const article of list) {
    const path = `/api/articles/${article.slug}`;
    on(`GET ${path}`, (call) => json(200, { article: seen(article, call) }));
    on(`GET ${path}/comments`, () => json(200, { comments: [] }));
    on(`POST ${path}/read-later`, (call) => {
      if (!saved.includes(article.slug)) saved.unshift(article.slug);
      return json(200, { article: seen(article, call) });
    });
    on(`DELETE ${path}/read-later`, (call) => {
      saved = saved.filter((slug) => slug !== article.slug);
      return json(200, { article: seen(article, call) });
    });
  }
}

beforeEach(() => {
  calls = [];
  routes = {};
  saved = [];
  address = '';
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  on('GET /api/articles', (call) => page(articles, call));
  on('GET /api/user/read-later', (call) =>
    page(
      saved.map((slug) => articles.find((article) => article.slug === slug)!),
      call,
    ),
  );
  withArticles([second, first]);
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
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    const { pathname, search } = useLocation();
    address = `${pathname}${search}`;
    return null;
  }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

function closeApp() {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const saveButton = () => button('Sonra Oku');
const removeButton = () => button('Okuma Listesinden Çıkar');

async function find(query: () => HTMLButtonElement | null) {
  await waitFor(() => expect(query()).not.toBeNull());
  return query()!;
}

const cardTitles = () =>
  Array.from(document.querySelectorAll('.article-preview')).map((card) =>
    card.querySelector('.preview-link h1')?.textContent?.trim(),
  );

const pageText = () => document.body.textContent ?? '';

const navLink = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('nav.navbar a')).find(
    (link) => link.textContent?.trim() === 'Okuma Listesi',
  );

async function findNavLink() {
  await waitFor(() => expect(navLink()).toBeDefined());
  return navLink()!;
}

// 2.1: API istemcisi

test.each([
  { readLater: true, method: 'POST' },
  { readLater: false, method: 'DELETE' },
])(
  '[add-read-later#2.1] setReadLater($readLater) sends $method with the token and returns the article',
  async ({ readLater, method }) => {
    if (!readLater) saved = [first.slug];
    const { setReadLater } = await import('../src/api');

    const result = await setReadLater(anna.token, first.slug, readLater);

    expect(result).toEqual({ ok: true, article: { ...first, readLater } });
    const sent = callsTo(`${method} /api/articles/${first.slug}/read-later`);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  },
);

test('[add-read-later#2.1] setReadLater reports a server error and a network failure', async () => {
  const { setReadLater } = await import('../src/api');
  const failed = { ok: false, errors: ['İstek tamamlanamadı'] };

  on(`POST /api/articles/${first.slug}/read-later`, serverError);
  expect(await setReadLater(anna.token, first.slug, true)).toEqual(failed);

  on(`DELETE /api/articles/${first.slug}/read-later`, () => {
    throw new TypeError('network');
  });
  expect(await setReadLater(anna.token, first.slug, false)).toEqual(failed);
});

test('[add-read-later#2.1] fetchReadLater sends the range and the token and returns the list', async () => {
  saved = [first.slug, second.slug];
  const { fetchReadLater } = await import('../src/api');

  const result = await fetchReadLater({ limit: 1, offset: 1 }, anna.token);

  const { body: _body, ...expected } = second;
  expect(result).toEqual({
    status: 'ok',
    articles: [{ ...expected, readLater: true }],
    articlesCount: 2,
  });
  const sent = callsTo('GET /api/user/read-later');
  expect(sent).toHaveLength(1);
  expect(sent[0].query.get('limit')).toBe('1');
  expect(sent[0].query.get('offset')).toBe('1');
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-read-later#2.1] fetchReadLater reports a server error', async () => {
  on('GET /api/user/read-later', serverError);
  const { fetchReadLater } = await import('../src/api');

  expect(await fetchReadLater({ limit: 20, offset: 0 }, anna.token)).toEqual({
    status: 'error',
    message: 'İstek tamamlanamadı',
  });
});

// 2.2: makale sayfasındaki düğme

test('[add-read-later#2.2] a reader saves the article and it stays saved after a reload', async () => {
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  const save = await find(saveButton);
  expect(removeButton()).toBeNull();

  fireEvent.click(save);

  await waitFor(() => expect(removeButton()).not.toBeNull());
  expect(saveButton()).toBeNull();
  const sent = callsTo(`POST /api/articles/${first.slug}/read-later`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);

  closeApp();
  await openApp(`/article/${first.slug}`);
  await find(removeButton);
  expect(saveButton()).toBeNull();
});

test('[add-read-later#2.2] a reader removes a saved article', async () => {
  saved = [first.slug];
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  const remove = await find(removeButton);
  expect(saveButton()).toBeNull();

  fireEvent.click(remove);

  await waitFor(() => expect(saveButton()).not.toBeNull());
  expect(removeButton()).toBeNull();
  expect(callsTo(`DELETE /api/articles/${first.slug}/read-later`)).toHaveLength(1);
  expect(saved).toEqual([]);
});

test('[add-read-later#2.2] the button is disabled while the request is pending', async () => {
  let respond!: (response: Response) => void;
  on(
    `POST /api/articles/${first.slug}/read-later`,
    () => new Promise<Response>((resolve) => (respond = resolve)),
  );
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  const save = await find(saveButton);

  fireEvent.click(save);

  await waitFor(() => expect(saveButton()?.disabled).toBe(true));
  fireEvent.click(saveButton()!);
  expect(callsTo(`POST /api/articles/${first.slug}/read-later`)).toHaveLength(1);

  respond(json(200, { article: { ...first, readLater: true } }));
  await waitFor(() => expect(removeButton()?.disabled).toBe(false));
});

test.each([
  { method: 'POST', readLater: false, name: 'Sonra Oku' },
  { method: 'DELETE', readLater: true, name: 'Okuma Listesinden Çıkar' },
])(
  '[add-read-later#2.2] a failing $method request keeps the button and shows an error',
  async ({ method, readLater, name }) => {
    if (readLater) saved = [first.slug];
    on(`${method} /api/articles/${first.slug}/read-later`, serverError);
    signedIn(anna);
    await openApp(`/article/${first.slug}`);

    fireEvent.click(await find(() => button(name)));

    await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
    await waitFor(() => expect(button(name)?.disabled).toBe(false));
  },
);

test('[add-read-later#2.2] a visitor who presses the button goes to the login page', async () => {
  await openApp(`/article/${first.slug}`);

  fireEvent.click(await find(saveButton));

  await waitFor(() => expect(address).toBe('/login'));
  expect(callsTo(`POST /api/articles/${first.slug}/read-later`)).toHaveLength(0);
});

test('[add-read-later#2.2] the button does not use the favorite button classes', async () => {
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  const save = await find(saveButton);
  expect(save.classList.contains('btn-primary')).toBe(false);
  expect(save.classList.contains('btn-outline-primary')).toBe(false);

  fireEvent.click(save);

  const remove = await find(removeButton);
  expect(remove.classList.contains('btn-primary')).toBe(false);
  expect(remove.classList.contains('btn-outline-primary')).toBe(false);
});

test('[add-read-later#2.2] the author gets no read later button', async () => {
  signedIn(jake);
  await openApp(`/article/${first.slug}`);
  await find(() => button('Diğer işlemler'));

  expect(saveButton()).toBeNull();
  expect(removeButton()).toBeNull();
});

test('[add-read-later#2.2] a draft has no read later button', async () => {
  withArticles([{ ...first, draft: true }]);
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  // Takip düğmesi, oturum durumu belli olduktan sonra yazar olmayanlara görünür.
  await find(() => button('Takip et: jake'));

  expect(saveButton()).toBeNull();
  expect(removeButton()).toBeNull();
});

// 2.3: /reading-list sayfası

test('[add-read-later#2.3] the reading list shows the saved articles in the API order', async () => {
  saved = [first.slug, second.slug];
  signedIn(anna);
  await openApp('/reading-list');

  await waitFor(() => expect(cardTitles()).toEqual([first.title, second.title]));
  expect(screen.getByRole('heading', { level: 1, name: 'Okuma Listesi' })).toBeTruthy();
  expect(address).toBe('/reading-list');
  const sent = callsTo('GET /api/user/read-later').at(-1)!;
  expect(sent.query.get('limit')).toBe('20');
  expect(sent.query.get('offset')).toBe('0');
  expect(sent.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-read-later#2.3] an empty reading list shows its own message', async () => {
  signedIn(anna);
  await openApp('/reading-list');

  await waitFor(() =>
    expect(document.querySelector('.empty-feed-message')?.textContent?.trim()).toBe(
      'Okuma listeniz boş.',
    ),
  );
  expect(cardTitles()).toEqual([]);
});

test('[add-read-later#2.3] the second page holds the oldest of 21 saved articles', async () => {
  const many = Array.from({ length: 21 }, (_, index) => ({
    ...first,
    slug: `makale-${index + 1}`,
    title: `Makale ${index + 1}`,
  }));
  withArticles(many);
  // "Makale 1" ilk kaydedilendir.
  saved = many.map((article) => article.slug).reverse();
  signedIn(anna);
  await openApp('/reading-list');
  await waitFor(() => expect(cardTitles()).toHaveLength(20));

  const link = Array.from(document.querySelectorAll('.pagination a')).find(
    (item) => item.textContent?.trim() === '2',
  );
  expect(link).toBeDefined();
  fireEvent.click(link!);

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(address).toBe('/reading-list?page=2');
  expect(callsTo('GET /api/user/read-later').at(-1)!.query.get('offset')).toBe('20');
});

test('[add-read-later#2.3] a visitor is sent to the login page', async () => {
  await openApp('/reading-list');

  await waitFor(() => expect(address).toBe('/login'));
  expect(navLink()).toBeUndefined();
  expect(callsTo('GET /api/user/read-later')).toHaveLength(0);
});

test('[add-read-later#2.3] an unverifiable session shows an error instead of redirecting', async () => {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', serverError);
  await openApp('/reading-list');

  await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
  expect(address).toBe('/reading-list');
});

// 2.4: navbar linki

test('[add-read-later#2.4] a signed in user opens the reading list from the navbar', async () => {
  saved = [second.slug, first.slug];
  signedIn(anna);
  await openApp('/');

  const link = await findNavLink();
  expect(link.getAttribute('href')).toBe('/reading-list');
  fireEvent.click(link);

  await waitFor(() => expect(address).toBe('/reading-list'));
  await waitFor(() => expect(cardTitles()).toEqual([second.title, first.title]));
});

test('[add-read-later#2.4] a visitor has no reading list link', async () => {
  await openApp('/');
  await waitFor(() => expect(cardTitles()).toEqual([second.title, first.title]));

  expect(navLink()).toBeUndefined();
});

// 2.5: düğme, sayfa ve navbar linki birlikte

test('[add-read-later#2.5] an article saved and removed on its page follows into the list', async () => {
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  fireEvent.click(await find(saveButton));
  await find(removeButton);

  fireEvent.click(await findNavLink());
  await waitFor(() => expect(cardTitles()).toEqual([first.title]));

  fireEvent.click(document.querySelector('.article-preview .preview-link')!);
  fireEvent.click(await find(removeButton));
  await find(saveButton);

  fireEvent.click(await findNavLink());
  await waitFor(() =>
    expect(document.querySelector('.empty-feed-message')?.textContent?.trim()).toBe(
      'Okuma listeniz boş.',
    ),
  );
});
