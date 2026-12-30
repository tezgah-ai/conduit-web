// add-author-top-articles unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve public/styles.css (`styles-cascade.ts`) üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { contrast, styleOf } from './styles-cascade';

type ApiCall = { method: string; path: string; query: URLSearchParams };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

const article = (
  slug: string,
  title: string,
  day: number,
  favoritesCount = 0,
  author = 'jake',
) => ({
  slug,
  title,
  description: 'Kısa açıklama',
  tagList: ['dragons'],
  createdAt: `2025-05-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  updatedAt: `2025-05-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  favorited: false,
  favoritesCount,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  contentWarning: null as string | null,
  author: { username: author, bio: null, image: null, following: false },
});

type Article = ReturnType<typeof article>;

// Yayımlanma sırası: Ada, Bora, Cem, Deniz. En sevilenler: Ada (2), Bora (1), Deniz (0, en yeni).
const fourArticles = (): Article[] => [
  article('ada', 'Ada yazısı', 1, 2),
  article('bora', 'Bora yazısı', 2, 1),
  article('cem', 'Cem yazısı', 3),
  article('deniz', 'Deniz yazısı', 4),
];

const annaArticles = (): Article[] => [
  article('elma', 'Elma yazısı', 5, 0, 'anna'),
  article('fidan', 'Fidan yazısı', 6, 0, 'anna'),
  article('gül', 'Gül yazısı', 7, 0, 'anna'),
];

const TOP_JAKE = ['Ada yazısı', 'Bora yazısı', 'Deniz yazısı'];
const ALL_JAKE = ['Deniz yazısı', 'Cem yazısı', 'Bora yazısı', 'Ada yazısı'];
const TOP_ANNA = ['Gül yazısı', 'Fidan yazısı', 'Elma yazısı'];
const HEADING = 'En Sevilen Yazıları';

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

const listCalls = () =>
  calls.filter((call) => call.method === 'GET' && call.path === '/api/articles');
const topCalls = () => listCalls().filter((call) => call.query.get('sort') === 'favorites');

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

function withProfile(username: string) {
  on(`GET /api/profiles/${username}`, () =>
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
  on(`GET /api/profiles/${username}/article-years`, () =>
    json(200, { years: [{ year: 2025, count: 4 }] }),
  );
}

// Gerçek API gibi: `sort=favorites` çoktan aza, eşitlikte yeniden eskiye; yoksa yeniden eskiye.
function listResponse(items: Article[], call: ApiCall) {
  const author = call.query.get('author');
  const limit = Number(call.query.get('limit') ?? 20);
  const offset = Number(call.query.get('offset') ?? 0);
  const matching = items
    .filter((item) => author === null || item.author.username === author)
    .sort(
      (a, b) =>
        (call.query.get('sort') === 'favorites' ? b.favoritesCount - a.favoritesCount : 0) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  return json(200, {
    articles: matching.slice(offset, offset + limit),
    articlesCount: matching.length,
  });
}

function withArticles(items: Article[]) {
  on('GET /api/articles', (call) => listResponse(items, call));
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  withProfile('jake');
  withProfile('anna');
  withArticles(fourArticles());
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

const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '';

const area = () => document.querySelector('.top-articles');

const findArea = () =>
  waitFor(() => {
    const element = area();
    expect(element, '.top-articles alanı').not.toBeNull();
    return element!;
  });

const topLinks = () => Array.from(document.querySelectorAll('.top-articles a'));
const topTitles = () => topLinks().map(textOf);

// Linkin öğesi: alan içinde başka link içermeyen en geniş ata.
function itemOf(link: Element) {
  let item = link;
  while (
    item.parentElement &&
    item.parentElement !== area() &&
    item.parentElement.querySelectorAll('a').length === 1
  ) {
    item = item.parentElement;
  }
  return item;
}

const cards = () => Array.from(document.querySelectorAll('.article-preview'));
const cardTitles = () =>
  Array.from(document.querySelectorAll('.article-preview .preview-link h1'), textOf);

const clickLink = (selector: string, text: string) => {
  const link = Array.from(document.querySelectorAll(`${selector} a`)).find(
    (item) => textOf(item) === text,
  );
  expect(link, `${selector} içinde "${text}" linki`).toBeDefined();
  fireEvent.click(link!);
};

// --- 1.1: liste isteği ve alanın görünme koşulu -------------------------------------------------

test('[add-author-top-articles#1.1] the area is filled from the author list sorted by favorites', async () => {
  await openApp('/profile/jake');

  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));
  expect(topCalls().length).toBeGreaterThan(0);
  const { query } = topCalls().at(-1)!;
  expect(query.get('author')).toBe('jake');
  expect(query.get('limit')).toBe('3');
  expect(query.get('offset')).toBe('0');
});

test.each([0, 2])(
  '[add-author-top-articles#1.1] an author with %i articles has no area',
  async (count) => {
    withArticles(fourArticles().slice(0, count));
    await openApp('/profile/jake');

    await waitFor(() => expect(topCalls().length).toBeGreaterThan(0));
    await waitFor(() => expect(cards()).toHaveLength(count));
    await settle();
    expect(area()).toBeNull();
  },
);

test.each([
  {
    failure: 'a 500 response',
    handler: (): Response => json(500, { errors: { server: ['error'] } }),
  },
  {
    failure: 'a network error',
    handler: (): Response => {
      throw new TypeError('network');
    },
  },
])(
  '[add-author-top-articles#1.1] $failure for the area draws nothing and keeps the profile',
  async ({ handler }) => {
    const items = fourArticles();
    on('GET /api/articles', (call) =>
      call.query.get('sort') === 'favorites' ? handler() : listResponse(items, call),
    );
    await openApp('/profile/jake');

    await waitFor(() => expect(topCalls().length).toBeGreaterThan(0));
    await waitFor(() => expect(cardTitles()).toEqual(ALL_JAKE));
    await settle();
    expect(area()).toBeNull();
    expect(screen.queryByText(HEADING)).toBeNull();
    expect(screen.queryByText('İstek tamamlanamadı')).toBeNull();
  },
);

test('[add-author-top-articles#1.1] a late answer for the previous author is not shown', async () => {
  signedIn();
  const items = [...fourArticles(), ...annaArticles()];
  let release = () => {};
  on('GET /api/articles', (call) => {
    if (call.query.get('sort') === 'favorites' && call.query.get('author') === 'jake') {
      return new Promise<Response>((resolve) => {
        release = () => resolve(listResponse(items, call));
      });
    }
    return listResponse(items, call);
  });
  await openApp('/profile/jake');
  await waitFor(() => expect(topCalls().length).toBeGreaterThan(0));

  fireEvent.click(document.querySelector('nav.navbar a[href="/profile/anna"]')!);
  await waitFor(() => expect(topTitles()).toEqual(TOP_ANNA));
  release();
  await settle();

  expect(topTitles()).toEqual(TOP_ANNA);
});

// --- 1.2: alanın içeriği ------------------------------------------------------------------------

test('[add-author-top-articles#1.2] the area has a subheading, title links and favorite counts', async () => {
  await openApp('/profile/jake');
  const element = await findArea();
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));

  const headings = Array.from(element.querySelectorAll('h2, h3, h4, h5, h6, [role="heading"]'));
  expect(headings.map(textOf)).toContain(HEADING);
  expect(topLinks().map((link) => link.getAttribute('href'))).toEqual([
    '/article/ada',
    '/article/bora',
    '/article/deniz',
  ]);
  expect(topLinks().map((link) => textOf(itemOf(link)).match(/\d+ favori/)?.[0])).toEqual([
    '2 favori',
    '1 favori',
    '0 favori',
  ]);
  expect(element.querySelector('.article-preview')).toBeNull();
  expect(element.closest('.article-preview')).toBeNull();
  expect(element.querySelector('.content-warning-label')).toBeNull();
});

test('[add-author-top-articles#1.2] a title link opens the article', async () => {
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));

  fireEvent.click(topLinks()[1]);

  await waitFor(() => expect(address()).toBe('/article/bora'));
});

test('[add-author-top-articles#1.2] only the warned article carries the warning label', async () => {
  const items = fourArticles();
  items[1].contentWarning = 'Şiddet';
  withArticles(items);
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));

  const labels = Array.from(document.querySelectorAll('.top-articles .content-warning-label'));
  expect(labels.map(textOf)).toEqual(['İçerik uyarısı: Şiddet']);
  expect(itemOf(topLinks()[1]).contains(labels[0])).toBe(true);
});

// --- 1.3: alanın yeri ---------------------------------------------------------------------------

test('[add-author-top-articles#1.3] the area sits between the tabs and the unchanged list', async () => {
  await openApp('/profile/jake');
  const element = await findArea();
  await waitFor(() => expect(cardTitles()).toEqual(ALL_JAKE));

  const tabs = document.querySelector('.articles-toggle')!;
  expect(tabs.contains(element)).toBe(false);
  expect(tabs.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(
    element.compareDocumentPosition(cards()[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const lists = listCalls().filter((call) => call.query.get('sort') === null);
  expect(lists.at(-1)!.query.get('author')).toBe('jake');
  expect(lists.at(-1)!.query.get('pinnedFirst')).toBe('true');
  expect(lists.at(-1)!.query.get('limit')).toBe('20');
});

test('[add-author-top-articles#1.3] a selected year, the favorites tab and the drafts tab have no area', async () => {
  signedIn();
  withArticles(annaArticles());
  on('GET /api/articles/drafts', () => json(200, { articles: [], articlesCount: 0 }));
  await openApp('/profile/anna');
  await findArea();
  await waitFor(() => expect(document.querySelector('.year-filter a')).not.toBeNull());

  clickLink('.year-filter', '2025 (4)');
  await waitFor(() => expect(address()).toBe('/profile/anna?year=2025'));
  await waitFor(() => expect(area()).toBeNull());
  await settle();
  expect(area()).toBeNull();

  clickLink('.year-filter', 'Tümü');
  await findArea();

  clickLink('.articles-toggle', 'Favori Makaleler');
  await waitFor(() => expect(address()).toBe('/profile/anna/favorites'));
  await settle();
  expect(area()).toBeNull();

  clickLink('.articles-toggle', 'Taslaklar');
  await waitFor(() => expect(address()).toBe('/profile/anna/drafts'));
  await settle();
  expect(area()).toBeNull();

  clickLink('.articles-toggle', 'Makaleler');
  await findArea();
});

test('[add-author-top-articles#1.3] the second page has no area and the first page has it again', async () => {
  withArticles(
    Array.from({ length: 21 }, (_, index) =>
      article(`makale-${index + 1}`, `Makale ${index + 1}`, index + 1),
    ),
  );
  await openApp('/profile/jake');
  await findArea();
  await waitFor(() => expect(document.querySelector('.pagination')).not.toBeNull());

  clickLink('.pagination', '2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await settle();
  expect(area()).toBeNull();

  clickLink('.pagination', '1');
  await findArea();

  cleanup();
  await openApp('/profile/jake?page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await settle();
  expect(area()).toBeNull();
});

// --- 1.4: stil ----------------------------------------------------------------------------------

test.each(['light', 'dark'])(
  '[add-author-top-articles#1.4] in the %s theme the area is readable',
  async (theme) => {
    const items = fourArticles();
    items[0].contentWarning = 'Şiddet';
    withArticles(items);
    await openApp('/profile/jake');
    const element = await findArea();
    await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));
    document.documentElement.setAttribute('data-theme', theme);

    // Metni doğrudan taşıyan her öğe: başlık, linkler, favori sayıları ve uyarı etiketi.
    const texts = Array.from(element.querySelectorAll('*')).filter((node) =>
      Array.from(node.childNodes).some(
        (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
      ),
    );
    expect(texts.length).toBeGreaterThan(0);
    for (const node of texts) {
      expect(contrast(node, 360), `${textOf(node)} karşıtlığı`).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-author-top-articles#1.4] a 100 character title without spaces wraps at 360 px', async () => {
  const long = 'u'.repeat(100);
  const items = fourArticles();
  items[0].title = long;
  withArticles(items);
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()[0]).toBe(long));

  const link = topLinks()[0];
  const style = (property: string) => styleOf(link, property, { width: 360 }) ?? '';
  expect(
    /^(anywhere|break-word)$/.test(style('overflow-wrap')) ||
      /^(break-all|break-word)$/.test(style('word-break')),
  ).toBe(true);
  expect(style('white-space')).not.toMatch(/^(pre|nowrap)$/);
});

// --- 1.5: favori butonu ve profil değişimi ------------------------------------------------------

test('[add-author-top-articles#1.5] favoriting an article in the list does not change the area', async () => {
  signedIn();
  const items = fourArticles();
  withArticles(items);
  on('POST /api/articles/cem/favorite', () => {
    const cem = items.find((item) => item.slug === 'cem')!;
    cem.favorited = true;
    cem.favoritesCount = 1;
    return json(200, { article: { ...cem, body: 'Metin' } });
  });
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));
  const before = textOf(area()!);

  fireEvent.click(
    await waitFor(() => {
      const card = cards().find((item) => item.textContent?.includes('Cem yazısı'));
      const button = card?.querySelector('button[aria-label="Favorilere Ekle (0)"]');
      expect(button).toBeTruthy();
      return button!;
    }),
  );

  await waitFor(() =>
    expect(document.querySelector('button[aria-label="Favorilerden Çıkar (1)"]')).not.toBeNull(),
  );
  await settle();
  expect(textOf(area()!)).toBe(before);
  expect(topTitles()).toEqual(TOP_JAKE);
});

test('[add-author-top-articles#1.5] the previous author is not shown while the next one loads', async () => {
  signedIn();
  const items = [...fourArticles(), ...annaArticles()];
  on('GET /api/articles', (call) =>
    call.query.get('author') === 'anna'
      ? new Promise<Response>(() => {})
      : listResponse(items, call),
  );
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));

  fireEvent.click(document.querySelector('nav.navbar a[href="/profile/anna"]')!);

  await waitFor(() => expect(address()).toBe('/profile/anna'));
  await waitFor(() => expect(topTitles()).toEqual([]));
  await settle();
  expect(topTitles()).toEqual([]);
});

test('[add-author-top-articles#1.5] moving to an author with two articles removes the area', async () => {
  signedIn();
  withArticles([...fourArticles(), ...annaArticles().slice(0, 2)]);
  await openApp('/profile/jake');
  await waitFor(() => expect(topTitles()).toEqual(TOP_JAKE));

  fireEvent.click(document.querySelector('nav.navbar a[href="/profile/anna"]')!);

  await waitFor(() => expect(cardTitles()).toEqual(['Fidan yazısı', 'Elma yazısı']));
  await settle();
  expect(area()).toBeNull();
});
