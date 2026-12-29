// add-profile-year-archive unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve public/styles.css (`styles-cascade.ts`) üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { contrast, styleOf } from './styles-cascade';

type ApiCall = { method: string; path: string; query: URLSearchParams };
type Handler = (call: ApiCall) => Response | Promise<Response>;
type YearCount = { year: number; count: number };

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

const article = (slug: string, title: string, createdAt: string, author = 'jake') => ({
  slug,
  title,
  description: 'Kısa açıklama',
  tagList: ['dragons'],
  createdAt,
  updatedAt: createdAt,
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username: author, bio: null, image: null, following: false },
});

type Article = ReturnType<typeof article>;

const newer = article('yeni-b', 'Yeni B', '2026-06-02T10:00:00.000Z');
const newest = article('yeni-a', 'Yeni A', '2026-05-01T10:00:00.000Z');
const middle = article('orta', 'Orta yazı', '2025-05-01T10:00:00.000Z');
const oldest = article('eski', 'Eski yazı', '2023-05-01T10:00:00.000Z');
const threeYears = [newer, newest, middle, oldest];

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number, year = 2025): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return article(`makale-${number}`, `Makale ${number}`, `${year}-05-01T10:00:00.000Z`);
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

const listCalls = () => callsTo('GET /api/articles');
const lastList = () => listCalls().at(-1);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : json(404, { errors: { profile: ['not found'] } });
}

const yearOf = (item: Article) =>
  new Date(Date.parse(item.createdAt) + 3 * 60 * 60 * 1000).getUTCFullYear();

function yearsOf(items: Article[]): YearCount[] {
  const counts = new Map<number, number>();
  for (const item of items) counts.set(yearOf(item), (counts.get(yearOf(item)) ?? 0) + 1);
  return Array.from(counts, ([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
}

function withProfile(username: string) {
  on(`GET /api/profiles/${encodeURIComponent(username)}`, () =>
    json(200, {
      profile: {
        username,
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
        blocking: false,
      },
    }),
  );
}

// Sahte API: yıllar ve liste aynı makalelerden hesaplanır.
function withArticles(items: Article[]) {
  on('GET /api/articles', (call) => {
    const author = call.query.get('author');
    const year = call.query.get('year');
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    const matching = items.filter(
      (item) =>
        (author === null || item.author.username === author) &&
        (year === null || String(yearOf(item)) === year),
    );
    return json(200, {
      articles: matching.slice(offset, offset + limit),
      articlesCount: matching.length,
    });
  });
  for (const username of ['jake', 'anna']) {
    on(`GET /api/profiles/${username}/article-years`, () =>
      json(200, { years: yearsOf(items.filter((item) => item.author.username === username)) }),
    );
  }
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  withProfile('jake');
  withProfile('anna');
  withArticles(threeYears);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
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

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
}

const address = () => screen.getByTestId('location').textContent;

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const cardTitles = () =>
  Array.from(document.querySelectorAll('.article-preview .preview-link h1'), (title) =>
    title.textContent?.trim(),
  );

const yearFilter = () => document.querySelector('.year-filter');

const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

const filterLinks = () => Array.from(document.querySelectorAll('.year-filter a'));

const yearLabels = () =>
  filterLinks()
    .map(textOf)
    .filter((text) => text !== 'Tümü');

const filterLink = (name: string) => filterLinks().find((link) => textOf(link) === name);

const findFilterLink = (name: string) =>
  waitFor(() => {
    const link = filterLink(name);
    expect(link, `.year-filter içinde "${name}" linki`).toBeDefined();
    return link!;
  });

const activeLinks = () =>
  filterLinks()
    .filter((link) => link.classList.contains('active'))
    .map(textOf);

const pageLink = (number: string) =>
  Array.from(document.querySelectorAll('.pagination a')).find((link) => textOf(link) === number);

const findPageLink = (number: string) =>
  waitFor(() => {
    const link = pageLink(number);
    expect(link, `${number}. sayfa linki`).toBeDefined();
    return link!;
  });

// --- 2.1: yılların gösterilmesi -----------------------------------------------------------------

test('[add-profile-year-archive#2.1] the Makaleler tab shows Tümü and every year with its count in API order', async () => {
  await openApp('/profile/jake');

  await waitFor(() => expect(yearLabels()).toEqual(['2026 (2)', '2025 (1)', '2023 (1)']));
  expect(filterLink('Tümü')).toBeDefined();
  expect(activeLinks()).toEqual(['Tümü']);
  expect(callsTo('GET /api/profiles/jake/article-years').length).toBeGreaterThan(0);
});

test('[add-profile-year-archive#2.1] a username with reserved characters reaches the years address unchanged', async () => {
  const username = 'c# & d';
  const path = `/api/profiles/${encodeURIComponent(username)}`;
  withProfile(username);
  on(`GET ${path}/article-years`, () => json(200, { years: [{ year: 2024, count: 3 }] }));
  await openApp(`/profile/${encodeURIComponent(username)}`);

  const link = await findFilterLink('2024 (3)');
  fireEvent.click(link);

  await waitFor(() =>
    expect(address()).toBe(`/profile/${encodeURIComponent(username)}?year=2024`),
  );
});

test('[add-profile-year-archive#2.1] an author without articles has no year filter', async () => {
  withArticles([]);
  await openApp('/profile/jake');

  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());
  await settle();
  expect(yearFilter()).toBeNull();
});

test.each([
  {
    failure: 'a 500 response',
    handler: () => json(500, { errors: { server: ['error'] } }),
  },
  {
    failure: 'a network error',
    handler: (): Response => {
      throw new TypeError('network');
    },
  },
])(
  '[add-profile-year-archive#2.1] $failure for the years hides the filter and keeps the list',
  async ({ handler }) => {
    on('GET /api/profiles/jake/article-years', handler);
    await openApp('/profile/jake');

    await waitFor(() =>
      expect(callsTo('GET /api/profiles/jake/article-years').length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(cardTitles()).toEqual(['Yeni B', 'Yeni A', 'Orta yazı', 'Eski yazı']),
    );
    await settle();
    expect(yearFilter()).toBeNull();
  },
);

test('[add-profile-year-archive#2.1] the favorites tab has no year filter', async () => {
  await openApp('/profile/jake');
  await findFilterLink('2026 (2)');

  const favorites = Array.from(document.querySelectorAll('.articles-toggle a')).find(
    (link) => textOf(link) === 'Favori Makaleler',
  )!;
  fireEvent.click(favorites);

  await waitFor(() => expect(lastList()!.query.get('favorited')).toBe('jake'));
  await waitFor(() => expect(yearFilter()).toBeNull());
  expect(lastList()!.query.get('year')).toBeNull();
});

test('[add-profile-year-archive#2.1] moving to another profile shows the years of that author', async () => {
  signedIn();
  withArticles([...threeYears, article('anna-yazi', 'Anna yazısı', '2021-05-01T10:00:00Z', 'anna')]);
  await openApp('/profile/jake?year=2025');
  await findFilterLink('2025 (1)');

  fireEvent.click(document.querySelector('nav.navbar a[href="/profile/anna"]')!);

  await waitFor(() => expect(yearLabels()).toEqual(['2021 (1)']));
  await waitFor(() => expect(cardTitles()).toEqual(['Anna yazısı']));
  expect(activeLinks()).toEqual(['Tümü']);
});

// --- 2.2: seçili yıl ----------------------------------------------------------------------------

test('[add-profile-year-archive#2.2] clicking a year puts it in the address and lists only that year', async () => {
  await openApp('/profile/jake');

  fireEvent.click(await findFilterLink('2025 (1)'));

  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025'));
  await waitFor(() => expect(cardTitles()).toEqual(['Orta yazı']));
  expect(activeLinks()).toEqual(['2025 (1)']);
  expect(lastList()!.query.get('year')).toBe('2025');
  expect(lastList()!.query.get('author')).toBe('jake');
  expect(lastList()!.query.get('pinnedFirst')).toBe('true');
});

test('[add-profile-year-archive#2.2] the previous list is not shown while the selected year loads', async () => {
  await openApp('/profile/jake');
  const link = await findFilterLink('2025 (1)');
  await waitFor(() => expect(cardTitles()).toHaveLength(4));

  on('GET /api/articles', () => new Promise<Response>(() => {}));
  fireEvent.click(link);

  await waitFor(() => expect(lastList()!.query.get('year')).toBe('2025'));
  expect(cardTitles()).toEqual([]);
});

test('[add-profile-year-archive#2.2] a year without articles stays in the address after reopening', async () => {
  for (let visit = 0; visit < 2; visit += 1) {
    await openApp('/profile/jake?year=2024');

    expect(await screen.findByText('Henüz makale yok.')).toBeTruthy();
    await findFilterLink('2025 (1)');
    expect(address()).toBe('/profile/jake?year=2024');
    expect(lastList()!.query.get('year')).toBe('2024');
    cleanup();
  }
});

test('[add-profile-year-archive#2.2] Tümü removes the year from the address and lists everything', async () => {
  await openApp('/profile/jake?year=2025');
  await waitFor(() => expect(cardTitles()).toEqual(['Orta yazı']));

  fireEvent.click(await findFilterLink('Tümü'));

  await waitFor(() => expect(address()).toBe('/profile/jake'));
  await waitFor(() => expect(cardTitles()).toHaveLength(4));
  expect(activeLinks()).toEqual(['Tümü']);
  expect(lastList()!.query.get('year')).toBeNull();
});

test.each(['abc', '', '26', '1899', '3000', '9999', '2025a'])(
  '[add-profile-year-archive#2.2] the invalid year "%s" in the address counts as Tümü',
  async (value) => {
    await openApp(`/profile/jake?year=${value}`);

    await findFilterLink('Tümü');
    await waitFor(() => expect(cardTitles()).toHaveLength(4));
    expect(activeLinks()).toEqual(['Tümü']);
    expect(listCalls().every((call) => !call.query.has('year'))).toBe(true);
  },
);

test('[add-profile-year-archive#2.2] changing the page keeps the selected year', async () => {
  withArticles([...many(1, 2026), ...many(21)]);
  await openApp('/profile/jake?year=2025');

  fireEvent.click(await findPageLink('2'));

  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025&page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(lastList()!.query.get('year')).toBe('2025');
  expect(lastList()!.query.get('offset')).toBe('20');

  fireEvent.click(await findPageLink('1'));

  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025'));
  await waitFor(() => expect(cardTitles()).toHaveLength(20));
});

test('[add-profile-year-archive#2.2] selecting a year from the second page returns to the first page', async () => {
  withArticles(many(21));
  await openApp('/profile/jake?page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));

  fireEvent.click(await findFilterLink('2025 (21)'));

  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025'));
  await waitFor(() => expect(cardTitles()).toHaveLength(20));
  expect(lastList()!.query.get('year')).toBe('2025');
  expect(lastList()!.query.get('offset')).toBe('0');
});

// --- 2.3: stil ve erişilebilirlik ---------------------------------------------------------------

test('[add-profile-year-archive#2.3] only the selected link carries aria-current', async () => {
  const current = () =>
    filterLinks()
      .filter((link) => !['false', null].includes(link.getAttribute('aria-current')))
      .map(textOf);
  await openApp('/profile/jake');
  await findFilterLink('2025 (1)');
  expect(current()).toEqual(['Tümü']);

  fireEvent.click(filterLink('2025 (1)')!);

  await waitFor(() => expect(current()).toEqual(['2025 (1)']));
});

test('[add-profile-year-archive#2.3] many years wrap onto new rows on a narrow screen', async () => {
  const years = Array.from({ length: 10 }, (_, index) => ({ year: 2026 - index, count: 1 }));
  on('GET /api/profiles/jake/article-years', () => json(200, { years }));
  await openApp('/profile/jake');
  await findFilterLink('2017 (1)');
  expect(yearLabels()).toHaveLength(10);

  const filter = yearFilter()!;
  for (const link of filterLinks()) {
    for (let node = link.parentElement!; filter.contains(node); node = node.parentElement!) {
      const display = styleOf(node, 'display', { width: 360 }) ?? '';
      if (/flex/.test(display)) {
        const wrap =
          styleOf(node, 'flex-wrap', { width: 360 }) ??
          styleOf(node, 'flex-flow', { width: 360 }) ??
          '';
        expect(wrap, `${node.className} flex-wrap`).toMatch(/(^|\s)wrap(-reverse)?(\s|$)/);
      } else {
        expect(styleOf(node, 'white-space', { width: 360 }) ?? 'normal').not.toBe('nowrap');
      }
    }
  }
});

test.each(['light', 'dark'])(
  '[add-profile-year-archive#2.3] in the %s theme every year link is readable',
  async (theme) => {
    await openApp('/profile/jake?year=2025');
    await findFilterLink('2025 (1)');
    document.documentElement.setAttribute('data-theme', theme);

    for (const link of filterLinks()) {
      expect(contrast(link, 360), `${textOf(link)} karşıtlığı`).toBeGreaterThanOrEqual(4.5);
    }
    expect(activeLinks()).toEqual(['2025 (1)']);
  },
);

// --- 2.4: birlikte -------------------------------------------------------------------------------

test('[add-profile-year-archive#2.4] years, selection, reopening from the address and paging work together', async () => {
  withArticles([...many(1, 2026), ...many(21), oldest]);
  await openApp('/profile/jake');
  await waitFor(() => expect(yearLabels()).toEqual(['2026 (1)', '2025 (21)', '2023 (1)']));

  fireEvent.click(filterLink('2025 (21)')!);
  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025'));
  fireEvent.click(await findPageLink('2'));
  await waitFor(() => expect(address()).toBe('/profile/jake?year=2025&page=2'));

  cleanup();
  await openApp('/profile/jake?year=2025&page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect((await findFilterLink('2025 (21)')).classList.contains('active')).toBe(true);

  fireEvent.click(filterLink('2023 (1)')!);
  await waitFor(() => expect(address()).toBe('/profile/jake?year=2023'));
  await waitFor(() => expect(cardTitles()).toEqual(['Eski yazı']));
});
