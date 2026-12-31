// add-personal-feed unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

// Takip edilen yazarın makalesi.
const followed: Article = {
  slug: 'raising-a-phoenix',
  title: 'Raising a phoenix',
  description: 'Ashes everywhere',
  body: 'It takes a Jacobian',
  tagList: ['birds'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anna', bio: null, image: null, following: true },
};

// Takip edilmeyen yazarın makalesi: yalnızca genel listede görünür.
const stranger: Article = {
  ...followed,
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  tagList: ['dragons'],
  author: { username: 'bob', bio: null, image: null, following: false },
};

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...followed, slug: `makale-${number}`, title: `Makale ${number}` };
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const lastFeedCall = () => callsTo('GET /api/articles/feed').at(-1)!;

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
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

function page(query: URLSearchParams, articles: Article[]) {
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('offset') ?? 0);
  return json(200, {
    articles: articles.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
    articlesCount: articles.length,
  });
}

function withArticles(articles: Article[]) {
  on('GET /api/articles', ({ query }) => {
    const tag = query.get('tag');
    return page(
      query,
      articles.filter((article) => tag === null || article.tagList.includes(tag)),
    );
  });
}

// Sahte feed endpoint'i: gerçek API gibi token ister.
function withFeed(articles: Article[]) {
  on('GET /api/articles/feed', ({ query, headers }) =>
    headers.get('Authorization') === `Token ${jake.token}`
      ? page(query, articles)
      : json(401, { errors: { token: ['is missing'] } }),
  );
}

const signIn = () => localStorage.setItem('jwtToken', jake.token);

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/user', () => json(200, { user: jake }));
  // add-saved-searches: oturumlu `/` sayfası kayıtlı aramaları da ister.
  on('GET /api/user/saved-searches', () => json(200, { savedSearches: [] }));
  withArticles([stranger, followed]);
  withFeed([followed]);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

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

const address = () => screen.getByTestId('location').textContent;

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const titlesOf = (articles: Article[]) => articles.map((article) => article.title);

const tabs = () => Array.from(document.querySelectorAll('.feed-toggle a'));

const tabNames = () => tabs().map((link) => link.textContent?.trim());

const activeTabs = () =>
  tabs()
    .filter((link) => link.classList.contains('active'))
    .map((link) => link.textContent?.trim());

function clickTab(name: string) {
  const tab = tabs().find((link) => link.textContent?.trim() === name);
  expect(tab, `"${name}" sekmesi`).toBeTruthy();
  fireEvent.click(tab!);
}

const pageItems = () => Array.from(document.querySelectorAll('.pagination .page-item'));

const activePages = () =>
  pageItems()
    .filter((item) => item.classList.contains('active'))
    .map((item) => item.textContent?.trim());

function clickPage(number: string) {
  const item = pageItems().find((element) => element.textContent?.trim() === number);
  expect(item, `"${number}" sayfa düğmesi`).toBeTruthy();
  fireEvent.click(item!.querySelector('a, button') ?? item!);
}

const emptyMessage = () => document.querySelector('.empty-feed-message');

// 2.1: API istemcisi

test('[add-personal-feed#2.1] fetchFeed requests the feed with the token, limit and offset', async () => {
  const articles = many(41);
  withFeed(articles);
  const { fetchFeed } = await import('../src/api');

  const result = await fetchFeed({ limit: 20, offset: 40 }, jake.token);

  expect(callsTo('GET /api/articles/feed')).toHaveLength(1);
  expect(lastFeedCall().headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(lastFeedCall().query.get('limit')).toBe('20');
  expect(lastFeedCall().query.get('offset')).toBe('40');
  expect(result).toMatchObject({
    status: 'ok',
    articles: [{ title: 'Makale 1' }],
    articlesCount: 41,
  });
});

test('[add-personal-feed#2.1] fetchFeed reports an error status and a network failure', async () => {
  const { fetchFeed } = await import('../src/api');
  const failed = { status: 'error', message: 'İstek tamamlanamadı' };

  on('GET /api/articles/feed', () => json(500, { errors: { server: ['error'] } }));
  expect(await fetchFeed({ limit: 20, offset: 0 }, jake.token)).toEqual(failed);

  on('GET /api/articles/feed', () => {
    throw new TypeError('network');
  });
  expect(await fetchFeed({ limit: 20, offset: 0 }, jake.token)).toEqual(failed);
});

// 2.2: sekmeler

test('[add-personal-feed#2.2] a signed-in user sees Your Feed next to an active Global Feed', async () => {
  signIn();
  await openApp('/');

  await waitFor(() =>
    expect(tabNames()).toEqual(['Akışım', 'Genel Akış', 'En Beğenilenler']),
  );
  expect(activeTabs()).toEqual(['Genel Akış']);
  await waitFor(() => expect(cardTitles()).toEqual([stranger.title, followed.title]));
});

test('[add-personal-feed#2.2] Your Feed disappears after logging out', async () => {
  signIn();
  await openApp('/');
  await waitFor(() => expect(tabNames()).toContain('Akışım'));

  fireEvent.click(screen.getByRole('link', { name: 'Ayarlar' }));
  fireEvent.click(await screen.findByRole('button', { name: /Çıkış Yap/ }));
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Ayarlar' })).toBeNull());
  fireEvent.click(screen.getByRole('link', { name: 'conduit' }));

  await waitFor(() => expect(tabNames()).toEqual(['Genel Akış', 'En Beğenilenler']));
});

test('[add-personal-feed#2.2] the tag page has a Your Feed tab that opens the personal feed', async () => {
  signIn();
  await openApp('/tag/dragons');
  await waitFor(() =>
    expect(tabNames()).toEqual(['Akışım', 'Genel Akış', 'En Beğenilenler', 'dragons']),
  );
  expect(activeTabs()).toEqual(['dragons']);

  clickTab('Akışım');

  await waitFor(() => expect(address()).toBe('/?feed=following'));
  await waitFor(() => expect(activeTabs()).toEqual(['Akışım']));
  await waitFor(() => expect(cardTitles()).toEqual([followed.title]));
});

// 2.3: kişisel akış

test('[add-personal-feed#2.3] clicking Your Feed shows only the followed articles', async () => {
  signIn();
  await openApp('/');
  await waitFor(() => expect(tabNames()).toContain('Akışım'));
  await waitFor(() => expect(cards()).toHaveLength(2));

  clickTab('Akışım');

  await waitFor(() => expect(address()).toBe('/?feed=following'));
  await waitFor(() => expect(cardTitles()).toEqual([followed.title]));
  expect(activeTabs()).toEqual(['Akışım']);
});

test('[add-personal-feed#2.3] /?feed=following shows the feed to a user and Global Feed to a visitor', async () => {
  signIn();
  await openApp('/?feed=following');

  await waitFor(() => expect(cardTitles()).toEqual([followed.title]));
  expect(activeTabs()).toEqual(['Akışım']);
  expect(lastFeedCall().query.get('limit')).toBe('50');
  expect(lastFeedCall().query.get('offset') ?? '0').toBe('0');

  cleanup();
  localStorage.clear();
  await openApp('/?feed=following');

  await waitFor(() => expect(cardTitles()).toEqual([stranger.title, followed.title]));
  expect(tabNames()).toEqual(['Genel Akış', 'En Beğenilenler']);
  expect(activeTabs()).toEqual(['Genel Akış']);
});

test('[add-personal-feed#2.3] no list is shown before the session is known', async () => {
  let answer!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (answer = resolve)));
  signIn();
  await openApp('/?feed=following');
  await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

  expect(cards()).toHaveLength(0);
  expect(emptyMessage()).toBeNull();

  await act(async () => answer(json(200, { user: jake })));

  await waitFor(() => expect(cardTitles()).toEqual([followed.title]));
});

test('[add-personal-feed#2.3] an expired token falls back to Global Feed only after the check', async () => {
  let answer!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (answer = resolve)));
  signIn();
  await openApp('/?feed=following');
  await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

  expect(cards()).toHaveLength(0);

  await act(async () => answer(json(401, { errors: { token: ['is invalid'] } })));

  await waitFor(() => expect(cardTitles()).toEqual([stranger.title, followed.title]));
  expect(tabNames()).toEqual(['Genel Akış', 'En Beğenilenler']);
  expect(activeTabs()).toEqual(['Genel Akış']);
});

test('[add-personal-feed#2.3] an empty feed shows the empty feed message without cards', async () => {
  withFeed([]);
  signIn();
  await openApp('/?feed=following');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-personal-feed#2.3] a failed feed request shows "İstek tamamlanamadı"', async () => {
  on('GET /api/articles/feed', () => json(500, { errors: { server: ['error'] } }));
  signIn();
  await openApp('/?feed=following');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(emptyMessage()).toBeNull();
});

test('[add-personal-feed#2.3] Global Feed leads from the personal feed back to all articles', async () => {
  signIn();
  await openApp('/?feed=following');
  await waitFor(() => expect(activeTabs()).toEqual(['Akışım']));

  clickTab('Genel Akış');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(cardTitles()).toEqual([stranger.title, followed.title]));
  expect(activeTabs()).toEqual(['Genel Akış']);
});

// 2.4: sayfalama

test('[add-personal-feed#2.4] the page buttons stay in the personal feed', async () => {
  const articles = many(51);
  withFeed(articles);
  signIn();
  await openApp('/?feed=following');
  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 50))));

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/?feed=following&page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(activePages()).toEqual(['2']);
  expect(activeTabs()).toEqual(['Akışım']);

  clickPage('1');

  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 50))));
  expect(address()).toMatch(/^\/\?feed=following(&page=1)?$/);
  expect(activePages()).toEqual(['1']);
});

test('[add-personal-feed#2.4] /?feed=following&page=2 opens the second page of the feed', async () => {
  withFeed(many(51));
  signIn();
  await openApp('/?feed=following&page=2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(activePages()).toEqual(['2']);
  expect(activeTabs()).toEqual(['Akışım']);
  expect(lastFeedCall().query.get('offset')).toBe('50');
});
