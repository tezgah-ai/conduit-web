// increase-home-page-size unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type ApiCall = { path: string; query: URLSearchParams };

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const profile = { username: 'jake', bio: null, image: null, following: false };

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number, draft = false) =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return {
      slug: `makale-${number}`,
      title: `Makale ${number}`,
      description: 'Ever wonder how?',
      tagList: ['dragons'],
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
      favorited: false,
      favoritesCount: 0,
      draft,
      author: profile,
    };
  });

const follows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: count - index,
    type: 'follow',
    actor: { username: `user${count - index}`, image: null },
    article: null,
    createdAt: '2026-12-25T10:00:00.000Z',
    read: true,
  }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let total: number;

// Sahte API: bütün listeler `total` öğelidir ve limit ile offset gerçek API gibi uygulanır.
async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  calls.push({ path: url.pathname, query: url.searchParams });
  const limit = Number(url.searchParams.get('limit') ?? 20);
  const offset = Number(url.searchParams.get('offset') ?? 0);
  const articles = (draft: boolean) =>
    json(200, {
      articles: many(total, draft).slice(offset, offset + limit),
      articlesCount: total,
    });

  switch (url.pathname) {
    case '/api/version':
      return json(200, { version: '0.1.0' });
    case '/api/tags':
      return json(200, { tags: [] });
    case '/api/user':
      return json(200, { user: jake });
    case '/api/profiles/jake':
      return json(200, { profile });
    case '/api/articles':
    case '/api/articles/feed':
      return articles(false);
    case '/api/articles/drafts':
      return articles(true);
    case '/api/notifications':
      return json(200, {
        notifications: follows(total).slice(offset, offset + limit),
        notificationsCount: total,
        unreadCount: 0,
      });
    default:
      return json(404, { errors: { resource: ['not found'] } });
  }
}

beforeEach(() => {
  calls = [];
  total = 0;
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const titles = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, index) => `Makale ${from - index}`);

const pageNumbers = () =>
  Array.from(document.querySelectorAll('.pagination .page-item')).map((item) =>
    item.textContent?.trim(),
  );

const lastQuery = (path: string) => calls.filter((call) => call.path === path).at(-1)!.query;

const homeLists = [
  { name: 'Global Feed', path: '/', api: '/api/articles' },
  { name: 'the tag page', path: '/tag/dragons', api: '/api/articles' },
  { name: 'Your Feed', path: '/?feed=following', api: '/api/articles/feed' },
  { name: 'Most Favorited', path: '/?feed=popular', api: '/api/articles' },
];

const nextPage = (path: string) => `${path}${path.includes('?') ? '&' : '?'}page=2`;

test.each(homeLists)(
  '[increase-home-page-size#1.1] $name asks for 50 articles per page',
  async ({ path, api }) => {
    total = 101;
    await openApp(path);

    await waitFor(() => expect(cardTitles()).toEqual(titles(101, 52)));
    expect(pageNumbers()).toEqual(['1', '2', '3']);
    expect(lastQuery(api).get('limit')).toBe('50');
    expect(lastQuery(api).get('offset') ?? '0').toBe('0');

    await openApp(nextPage(path));

    await waitFor(() => expect(cardTitles()).toEqual(titles(51, 2)));
    expect(lastQuery(api).get('limit')).toBe('50');
    expect(lastQuery(api).get('offset')).toBe('50');
  },
);

test.each([
  { name: 'profile articles', path: '/profile/jake', item: '.article-preview' },
  { name: 'profile favorites', path: '/profile/jake/favorites', item: '.article-preview' },
  { name: 'drafts', path: '/profile/jake/drafts', item: '.article-preview' },
  { name: 'notifications', path: '/notifications', item: '.notification-item' },
])(
  '[increase-home-page-size#1.2] $name keep 20 per page while the home page shows 50',
  async ({ path, item }) => {
    total = 51;
    await openApp('/');
    await waitFor(() => expect(cards()).toHaveLength(50));

    await openApp(path);

    await waitFor(() => expect(document.querySelectorAll(item)).toHaveLength(20));
    expect(pageNumbers()).toEqual(['1', '2', '3']);
  },
);

test.each(homeLists)(
  '[increase-home-page-size#1.3] $name shows 50 articles on one page without page items',
  async ({ path }) => {
    total = 50;
    await openApp(path);

    await waitFor(() => expect(cardTitles()).toEqual(titles(50, 1)));
    expect(document.querySelectorAll('.page-item')).toHaveLength(0);
  },
);

test.each(homeLists)(
  '[increase-home-page-size#1.3] $name puts the 51st article on a second page',
  async ({ path }) => {
    total = 51;
    await openApp(path);

    await waitFor(() => expect(cardTitles()).toEqual(titles(51, 2)));
    expect(pageNumbers()).toEqual(['1', '2']);

    await openApp(nextPage(path));

    await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  },
);
