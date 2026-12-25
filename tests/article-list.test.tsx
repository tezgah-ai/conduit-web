// add-article-list unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const phoenix: Article = {
  ...dragon,
  slug: 'raising-a-phoenix',
  title: 'Raising a phoenix',
  description: 'Ashes everywhere',
  tagList: ['birds'],
  author: { username: 'anna', bio: null, image: 'https://example.com/anna.png', following: false },
};

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number, tagList: string[] = ['dragons']): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...dragon, slug: `makale-${number}`, title: `Makale ${number}`, tagList };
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

const lastListQuery = () => callsTo('GET /api/articles').at(-1)!.query;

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
  return handler ? handler(call) : notFound();
}

// Sahte API: tag, limit ve offset parametrelerini gerçek API gibi uygular.
function withArticles(articles: Article[]) {
  on('GET /api/articles', ({ query }) => {
    const tag = query.get('tag');
    const limit = Number(query.get('limit') ?? 20);
    const offset = Number(query.get('offset') ?? 0);
    const matching = articles.filter((article) => tag === null || article.tagList.includes(tag));
    return json(200, {
      articles: matching.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
      articlesCount: matching.length,
    });
  });
  for (const article of articles) {
    on(`GET /api/articles/${article.slug}`, () => json(200, { article }));
  }
}

const withTags = (tags: string[]) => on('GET /api/tags', () => json(200, { tags }));

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  withArticles([]);
  withTags([]);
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

const sidebarTags = () =>
  Array.from(document.querySelectorAll('.sidebar .tag-list .tag-pill')).map((tag) =>
    tag.textContent?.trim(),
  );

function sidebarTag(tag: string) {
  const element = Array.from(document.querySelectorAll('.sidebar .tag-list .tag-pill')).find(
    (pill) => pill.textContent?.trim() === tag,
  );
  expect(element, `kenar çubuğunda "${tag}" etiketi`).toBeTruthy();
  return element!;
}

const activeTabs = () =>
  Array.from(document.querySelectorAll('.feed-toggle a.active')).map((link) =>
    link.textContent?.trim(),
  );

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

const emptyMessage = () => document.querySelector('.empty-feed-message');

// 2.1: API istemcisi

test('[add-article-list#2.1] the home page requests the article list and the tag list', async () => {
  await openApp('/');

  await waitFor(() => expect(callsTo('GET /api/articles').length).toBeGreaterThan(0));
  await waitFor(() => expect(callsTo('GET /api/tags').length).toBeGreaterThan(0));
  expect(lastListQuery().get('tag')).toBeNull();
  expect(lastListQuery().get('limit') ?? '20').toBe('20');
  expect(lastListQuery().get('offset') ?? '0').toBe('0');
});

test('[add-article-list#2.1] a tag with reserved characters reaches the API unchanged', async () => {
  const tag = 'c# & d';
  withArticles([{ ...dragon, tagList: [tag] }, phoenix]);
  await openApp(`/tag/${encodeURIComponent(tag)}`);

  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(lastListQuery().get('tag')).toBe(tag);
});

// 2.2: ana sayfa

test('[add-article-list#2.2] the home page has an active Global Feed tab and the cards in API order', async () => {
  withArticles([phoenix, dragon]);
  await openApp('/');

  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title, dragon.title]));
  expect(activeTabs()).toEqual(['Global Feed']);
});

test('[add-article-list#2.2] a card shows the author, date, title, description and tags', async () => {
  withArticles([dragon]);
  await openApp('/');

  await waitFor(() => expect(cards()).toHaveLength(1));
  const [card] = cards();
  expect(card.querySelector('.article-meta .author')?.textContent?.trim()).toBe('jake');
  expect(card.querySelector('.article-meta')?.textContent).toMatch(/25/);
  expect(card.textContent).toContain(dragon.title);
  expect(card.textContent).toContain(dragon.description);
  expect(card.textContent).toContain('dragons');
  expect(card.textContent).toContain('training');
  expect(card.querySelector('button')).toBeNull();
});

test('[add-article-list#2.2] a card shows the author image, or the default avatar without one', async () => {
  withArticles([phoenix, dragon]);
  await openApp('/');

  await waitFor(() => expect(cards()).toHaveLength(2));
  const sources = cards().map((card) => card.querySelector('.article-meta img')?.getAttribute('src'));
  expect(sources[0]).toBe(phoenix.author.image);
  expect(sources[1]).toContain('default-avatar.svg');
});

test('[add-article-list#2.2] the preview link opens the article page', async () => {
  withArticles([dragon]);
  await openApp('/');
  await waitFor(() => expect(cards()).toHaveLength(1));

  fireEvent.click(document.querySelector('.article-preview .preview-link')!);

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(dragon.title),
  );
});

test('[add-article-list#2.2] the sidebar shows the tags from the API in order', async () => {
  withTags(['dragons', 'birds', 'training']);
  await openApp('/');

  await waitFor(() => expect(sidebarTags()).toEqual(['dragons', 'birds', 'training']));
});

test('[add-article-list#2.2] an empty list shows the empty feed message', async () => {
  await openApp('/');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-article-list#2.2] an error status shows "İstek tamamlanamadı" instead of the empty message', async () => {
  on('GET /api/articles', () => json(500, { errors: { server: ['error'] } }));
  await openApp('/');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(emptyMessage()).toBeNull();
});

test('[add-article-list#2.2] a network failure shows "İstek tamamlanamadı"', async () => {
  on('GET /api/articles', () => {
    throw new TypeError('network');
  });
  await openApp('/');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(emptyMessage()).toBeNull();
});

// 2.3: sayfalama

test('[add-article-list#2.3] 45 articles give three pages and the first one is active', async () => {
  const articles = many(45);
  withArticles(articles);
  await openApp('/');

  await waitFor(() => expect(pageNumbers()).toEqual(['1', '2', '3']));
  expect(activePages()).toEqual(['1']);
  expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 20)));
});

test('[add-article-list#2.3] /?page=2 shows the second page', async () => {
  const articles = many(21);
  withArticles(articles);
  await openApp('/?page=2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(activePages()).toEqual(['2']);
  expect(lastListQuery().get('limit') ?? '20').toBe('20');
  expect(lastListQuery().get('offset')).toBe('20');
});

test('[add-article-list#2.3] the page buttons move between the pages', async () => {
  const articles = many(21);
  withArticles(articles);
  await openApp('/');
  await waitFor(() => expect(pageNumbers()).toEqual(['1', '2']));

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/?page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await waitFor(() => expect(activePages()).toEqual(['2']));

  clickPage('1');

  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 20))));
  expect(activePages()).toEqual(['1']);
});

test.each(['abc', '0', '-1', '1.5'])(
  '[add-article-list#2.3] /?page=%s shows the first page',
  async (page) => {
    const articles = many(21);
    withArticles(articles);
    await openApp(`/?page=${page}`);

    await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 20))));
    expect(activePages()).toEqual(['1']);
  },
);

test('[add-article-list#2.3] 20 articles fit on one page without page items', async () => {
  withArticles(many(20));
  await openApp('/');

  await waitFor(() => expect(cards()).toHaveLength(20));
  expect(document.querySelectorAll('.page-item')).toHaveLength(0);
});

// 2.4: /tag/:tag

test('[add-article-list#2.4] the tag page shows only that tag under an active tag tab', async () => {
  withArticles([dragon, phoenix]);
  await openApp('/tag/birds');

  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(activeTabs()).toEqual(['birds']);
});

test('[add-article-list#2.4] clicking a sidebar tag opens the tag page', async () => {
  withArticles([dragon, phoenix]);
  withTags(['birds', 'dragons']);
  await openApp('/');
  await waitFor(() => expect(cards()).toHaveLength(2));
  await waitFor(() => sidebarTag('birds'));

  fireEvent.click(sidebarTag('birds'));

  await waitFor(() => expect(address()).toBe('/tag/birds'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(activeTabs()).toEqual(['birds']);
});

test('[add-article-list#2.4] the tag page is paginated within the tag', async () => {
  withArticles([phoenix, ...many(21)]);
  await openApp('/tag/dragons');
  await waitFor(() => expect(pageNumbers()).toEqual(['1', '2']));

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/tag/dragons?page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await waitFor(() => expect(activePages()).toEqual(['2']));
});

test('[add-article-list#2.4] choosing another tag from page 2 starts at its first page', async () => {
  withArticles([phoenix, ...many(21)]);
  withTags(['dragons', 'birds']);
  await openApp('/tag/dragons?page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await waitFor(() => sidebarTag('birds'));

  fireEvent.click(sidebarTag('birds'));

  await waitFor(() => expect(address()).toBe('/tag/birds'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(activeTabs()).toEqual(['birds']);
});

test('[add-article-list#2.4] a tag without articles shows the empty feed message', async () => {
  withArticles([dragon]);
  await openApp('/tag/no-such-tag');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});
