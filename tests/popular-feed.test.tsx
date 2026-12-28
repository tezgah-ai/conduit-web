// add-popular-feed unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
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

type ApiCall = { method: string; path: string; query: URLSearchParams };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const base: Article = {
  slug: 'base',
  title: 'Base',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anna', bio: null, image: null, following: true },
};

const article = (title: string, favoritesCount: number): Article => ({
  ...base,
  slug: title.toLowerCase().replaceAll(' ', '-'),
  title,
  favoritesCount,
});

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır. Beğeni sayısı numaraya
// ters orantılıdır: beğeni sırasında "Makale 1" ilk sıraya gelir.
const many = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) =>
    article(`Makale ${count - index}`, index),
  );

// Akış sekmesinin ilk sayfası: sayfanın en çok beğenileni (`many` için sonuncusu) en üste
// alınır, ötekiler sırasını korur.
const magazine = (articles: Article[]): Article[] => {
  const page = articles.slice(0, 50);
  return [page.at(-1)!, ...page.slice(0, -1)];
};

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

const lastQuery = (route: string) => callsTo(route).at(-1)!.query;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

function slice(query: URLSearchParams, articles: Article[]) {
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('offset') ?? 0);
  return json(200, {
    articles: articles.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
    articlesCount: articles.length,
  });
}

// Sahte API: `articles` en yeniden eskiye verilir. `sort=favorites` gerçek API gibi beğeni
// sayısına, eşitlikte yeniliğe göre sıralar. Favori isteği sayıyı kalıcı olarak değiştirir.
function withArticles(articles: Article[]) {
  const store = articles.map((item) => ({ ...item }));
  on('GET /api/articles', ({ query }) => {
    const list =
      query.get('sort') === 'favorites'
        ? [...store].sort((a, b) => b.favoritesCount - a.favoritesCount)
        : store;
    return slice(query, list);
  });
  on('GET /api/articles/feed', ({ query }) => slice(query, store));
  for (const item of store) {
    on(`POST /api/articles/${item.slug}/favorite`, () => {
      item.favorited = true;
      item.favoritesCount += 1;
      return json(200, { article: item });
    });
  }
}

function signIn() {
  localStorage.setItem('jwtToken', jake.token);
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/user', () => json(200, { user: jake }));
  on('GET /api/profiles/anna', () => json(200, { profile: base.author }));
  withArticles([]);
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

const titleOf = (card: Element) => card.querySelector('.preview-link h1')?.textContent?.trim();

const cardTitles = () => cards().map(titleOf);

const titlesOf = (articles: Article[]) => articles.map((item) => item.title);

const cardButton = (title: string) =>
  cards()
    .find((card) => titleOf(card) === title)
    ?.querySelector('button');

const countOn = (title: string) => cardButton(title)?.textContent?.match(/\d+/)?.[0];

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

const pageNumbers = () => pageItems().map((item) => item.textContent?.trim());

const activePages = () =>
  pageItems()
    .filter((item) => item.classList.contains('active'))
    .map((item) => item.textContent?.trim());

function clickPage(number: string) {
  const item = pageItems().find((element) => element.textContent?.trim() === number);
  expect(item, `"${number}" sayfa düğmesi`).toBeTruthy();
  fireEvent.click(item!.querySelector('a, button') ?? item!);
}

// 2.1: sayfa boyutu

test('[add-popular-feed#2.1] the home page lists show 50 articles per page and the profile keeps 20', async () => {
  const articles = many(51);
  withArticles(articles);
  signIn();

  for (const [path, route, expected] of [
    ['/', 'GET /api/articles', magazine(articles)],
    ['/tag/dragons', 'GET /api/articles', articles.slice(0, 50)],
    ['/?feed=following', 'GET /api/articles/feed', magazine(articles)],
  ] as const) {
    await openApp(path);
    await waitFor(() => expect(cardTitles()).toEqual(titlesOf([...expected])));
    expect(pageNumbers()).toEqual(['1', '2']);
    expect(lastQuery(route).get('limit')).toBe('50');
    cleanup();
  }

  await openApp('/profile/anna');
  await waitFor(() => expect(cards()).toHaveLength(20));
  expect(pageNumbers()).toEqual(['1', '2', '3']);
  expect(lastQuery('GET /api/articles').get('limit')).toBe('20');
});

// 2.2: API istemcisi

test('[add-popular-feed#2.2] fetchArticles sends the sort parameter only when it is given', async () => {
  withArticles([article('Newer', 0), article('Older', 3)]);
  const { fetchArticles } = await import('../src/api');

  const sorted = await fetchArticles({ limit: 10, offset: 0, sort: 'favorites' }, null);

  expect(lastQuery('GET /api/articles').get('sort')).toBe('favorites');
  expect(lastQuery('GET /api/articles').get('limit')).toBe('10');
  expect(lastQuery('GET /api/articles').get('offset')).toBe('0');
  expect(sorted).toMatchObject({
    status: 'ok',
    articles: [{ title: 'Older' }, { title: 'Newer' }],
  });

  await fetchArticles({ limit: 10, offset: 0 }, null);

  expect(lastQuery('GET /api/articles').has('sort')).toBe(false);
});

// 2.3: Most Favorited sekmesi

test('[add-popular-feed#2.3] a visitor opens Most Favorited from the home page', async () => {
  withArticles([article('Newer', 0), article('Middle', 1), article('Older', 2)]);
  await openApp('/');
  await waitFor(() => expect(cardTitles()).toEqual(['Older', 'Newer', 'Middle']));
  expect(tabNames()).toEqual(['Genel Akış', 'En Beğenilenler']);
  expect(lastQuery('GET /api/articles').has('sort')).toBe(false);

  clickTab('En Beğenilenler');

  await waitFor(() => expect(address()).toBe('/?feed=popular'));
  await waitFor(() => expect(cardTitles()).toEqual(['Older', 'Middle', 'Newer']));
  expect(activeTabs()).toEqual(['En Beğenilenler']);
  expect(lastQuery('GET /api/articles').get('sort')).toBe('favorites');
  expect(lastQuery('GET /api/articles').get('limit')).toBe('50');
  expect(lastQuery('GET /api/articles').get('offset')).toBe('0');
});

test('[add-popular-feed#2.3] the pages of Most Favorited have their own address', async () => {
  const articles = many(51);
  withArticles(articles);
  await openApp('/?feed=popular');
  await waitFor(() => expect(cardTitles()).toEqual(titlesOf([...articles].reverse().slice(0, 50))));

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/?feed=popular&page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 51']));
  expect(activePages()).toEqual(['2']);
  expect(activeTabs()).toEqual(['En Beğenilenler']);
  expect(lastQuery('GET /api/articles').get('sort')).toBe('favorites');
  expect(lastQuery('GET /api/articles').get('offset')).toBe('50');
});

test('[add-popular-feed#2.3] /?feed=popular&page=2 opens the second page directly', async () => {
  withArticles(many(51));
  await openApp('/?feed=popular&page=2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 51']));
  expect(activePages()).toEqual(['2']);
  expect(activeTabs()).toEqual(['En Beğenilenler']);
});

test('[add-popular-feed#2.3] a signed-in user finds Most Favorited after Global Feed', async () => {
  withArticles([article('Newer', 0), article('Older', 1)]);
  signIn();
  await openApp('/?feed=popular');

  await waitFor(() =>
    expect(tabNames()).toEqual(['Akışım', 'Genel Akış', 'En Beğenilenler']),
  );
  await waitFor(() => expect(cardTitles()).toEqual(['Older', 'Newer']));
  expect(activeTabs()).toEqual(['En Beğenilenler']);
});

// 2.4: listede favori

test('[add-popular-feed#2.4] favoriting on Most Favorited updates the count but not the order until a reload', async () => {
  // Eşit beğenide yeni makale öne geçer: "Newer" favorilenince sunucudaki sıra değişir.
  withArticles([
    { ...article('Newer', 0), createdAt: '2026-12-26T10:00:00.000Z' },
    article('Older', 1),
  ]);
  signIn();
  await openApp('/?feed=popular');
  await waitFor(() => expect(tabNames()).toContain('Akışım'));
  await waitFor(() => expect(cardTitles()).toEqual(['Older', 'Newer']));

  fireEvent.click(cardButton('Newer')!);

  await waitFor(() => expect(countOn('Newer')).toBe('1'));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  expect(cardTitles()).toEqual(['Older', 'Newer']);
  expect(countOn('Older')).toBe('1');

  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  await openApp('/?feed=popular');

  await waitFor(() => expect(cardTitles()).toEqual(['Newer', 'Older']));
});

// 2.5: sekmeler arasında sayfa boyutu ve sıralama

test('[add-popular-feed#2.5] leaving page 2 of Most Favorited opens the first page of Global Feed', async () => {
  const articles = many(51);
  withArticles(articles);
  await openApp('/?feed=popular&page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 51']));

  clickTab('Genel Akış');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(magazine(articles))));
  expect(activeTabs()).toEqual(['Genel Akış']);
  expect(activePages()).toEqual(['1']);
  expect(lastQuery('GET /api/articles').has('sort')).toBe(false);
});
