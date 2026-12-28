// add-article-stats unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade,
// ./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

type Stat = {
  slug: string;
  title: string;
  readCount: number;
  favoritesCount: number;
  commentsCount: number;
};

const stat = (
  slug: string,
  title: string,
  readCount: number,
  favoritesCount: number,
  commentsCount: number,
): Stat => ({ slug, title, readCount, favoritesCount, commentsCount });

// API'nin sırası: başlık, beğeni ya da yorum sayısına göre yeniden sıralanırsa bozulur.
const stats = [
  stat('b-yazisi', 'B yazısı', 12, 1, 4),
  stat('c-yazisi', 'C yazısı', 7, 5, 9),
  stat('a-yazisi', 'A yazısı', 3, 2, 0),
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

const serverError = () => new Response('Internal Server Error', { status: 500 });

type ApiCall = { method: string; path: string; authorization: string | null };

type Handler = () => Response | Promise<Response>;

let calls: ApiCall[];
let routes: Record<string, Handler>;
// Uygulamanın o anki adresi.
let address: string;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const STATS = 'GET /api/user/article-stats';

const withStats = (articles: Stat[]) =>
  on(STATS, () => json(200, { articles, articlesCount: articles.length }));

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler() : notFound();
}

const profile = (username: string) =>
  json(200, {
    profile: {
      username,
      bio: null,
      image: null,
      following: false,
      followersCount: 0,
      blocking: false,
    },
  });

beforeEach(() => {
  calls = [];
  routes = {};
  address = '';
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/profiles/jake', () => profile('jake'));
  on('GET /api/profiles/anna', () => profile('anna'));
  withStats(stats);
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
}

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    const { pathname } = useLocation();
    address = pathname;
    return null;
  }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const heading = () => screen.queryByRole('heading', { name: 'İstatistikler' });

async function findTable() {
  return (await screen.findByRole('table', {}, { timeout: 3000 })) as HTMLTableElement;
}

const cellTexts = (row: HTMLTableRowElement) =>
  Array.from(row.cells, (cell) => cell.textContent?.trim());

// --- 2.1: sayfa ve yönlendirme ---

test('[add-article-stats#2.1] /stats shows the İstatistikler page with the statistics of the signed-in user', async () => {
  signedIn();

  await openApp('/stats');

  await findTable();
  expect(heading()).not.toBeNull();
  expect(address).toBe('/stats');
  const requests = calls.filter((call) => `${call.method} ${call.path}` === STATS);
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) expect(request.authorization).toBe(`Token ${jake.token}`);
});

test('[add-article-stats#2.1] a visitor without a token is sent from /stats to /login', async () => {
  await openApp('/stats');

  await waitFor(() => expect(address).toBe('/login'));
});

test('[add-article-stats#2.1] a visitor with a rejected token is sent from /stats to /login', async () => {
  localStorage.setItem('jwtToken', 'eski.payload.signature');
  on('GET /api/user', () => json(401, { errors: { token: ['is invalid'] } }));

  await openApp('/stats');

  await waitFor(() => expect(address).toBe('/login'));
});

test('[add-article-stats#2.1] /stats does not redirect while the session is still loading', async () => {
  localStorage.setItem('jwtToken', jake.token);
  let answer!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (answer = resolve)));

  await openApp('/stats');
  await settle();

  expect(address).toBe('/stats');

  await act(async () => answer(json(200, { user: jake })));

  await findTable();
  expect(address).toBe('/stats');
});

// --- 2.2: tablo ---

test('[add-article-stats#2.2] the table has the four columns and one row per article in the API order', async () => {
  signedIn();

  await openApp('/stats');
  const table = await findTable();

  expect(table.tagName).toBe('TABLE');
  const [header, ...rows] = Array.from(table.rows);
  expect(cellTexts(header)).toEqual(['Yazı', 'Okunma', 'Beğeni', 'Yorum']);
  expect(Array.from(header.cells, (cell) => cell.tagName)).toEqual(['TH', 'TH', 'TH', 'TH']);
  expect(rows.map(cellTexts)).toEqual([
    ['B yazısı', '12', '1', '4'],
    ['C yazısı', '7', '5', '9'],
    ['A yazısı', '3', '2', '0'],
  ]);
});

test('[add-article-stats#2.2] an article title is a link that opens the article page', async () => {
  signedIn();

  await openApp('/stats');
  const table = await findTable();
  const link = within(table).getByRole('link', { name: 'C yazısı' });

  expect(link.getAttribute('href')).toBe('/article/c-yazisi');
  fireEvent.click(link);

  await waitFor(() => expect(address).toBe('/article/c-yazisi'));
});

test('[add-article-stats#2.2] more than twenty articles are all listed on one page', async () => {
  signedIn();
  withStats(
    Array.from({ length: 21 }, (_, index) =>
      stat(`yazi-${index}`, `Yazı numarası ${index}`, 21 - index, 0, 0),
    ),
  );

  await openApp('/stats');
  const table = await findTable();

  expect(table.rows).toHaveLength(22);
});

test.each(['light', 'dark'])(
  '[add-article-stats#2.2] the heading and the table are readable in the %s theme',
  async (theme) => {
    signedIn();

    await openApp('/stats');
    const table = await findTable();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    const texts = [heading()!, ...table.querySelectorAll('*')].filter((element) =>
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      ),
    );
    expect(texts.length).toBeGreaterThanOrEqual(17);
    for (const element of texts) {
      const ratio = contrast(styles.color(element), styles.visibleBackground(element));
      expect(ratio, element.textContent ?? '').toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-article-stats#2.2] a long title without spaces wraps in the table at 360 px', async () => {
  signedIn();
  const title = 'a'.repeat(100);
  withStats([stat('uzun-baslik', title, 1, 0, 0)]);

  await openApp('/stats');
  const table = await findTable();
  const link = within(table).getByRole('link', { name: title });
  const style = (element: Element, property: string) => styleOf(element, property, { width: 360 });

  expect(style(link, 'white-space') ?? 'normal').not.toMatch(/^(nowrap|pre)$/);
  // Otomatik tablo yerleşiminde `overflow-wrap: break-word` sütunu daraltmaz.
  const breaks =
    style(link, 'overflow-wrap') === 'anywhere' ||
    /^(break-all|break-word)$/.test(style(link, 'word-break') ?? '') ||
    (style(table, 'table-layout') === 'fixed' && style(link, 'overflow-wrap') === 'break-word');
  expect(breaks).toBe(true);
});

// --- 2.3: boş liste ve hatalar ---

test('[add-article-stats#2.3] a user without published articles sees the empty message and no table', async () => {
  signedIn();
  withStats([]);

  await openApp('/stats');

  expect(
    await screen.findByText('Henüz yayımlanmış yazın yok.', {}, { timeout: 3000 }),
  ).toBeTruthy();
  expect(heading()).not.toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
});

test.each([
  { name: 'a server error', handler: async () => serverError() },
  {
    name: 'a network error',
    handler: async (): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    },
  },
])(
  '[add-article-stats#2.3] $name on the statistics request shows İstek tamamlanamadı',
  async ({ handler }) => {
    signedIn();
    on(STATS, handler);

    await openApp('/stats');

    expect(await screen.findByText('İstek tamamlanamadı', {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText('Henüz yayımlanmış yazın yok.')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  },
);

test('[add-article-stats#2.3] an unavailable session shows İstek tamamlanamadı without redirecting', async () => {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', serverError);

  await openApp('/stats');

  expect(await screen.findByText('İstek tamamlanamadı', {}, { timeout: 3000 })).toBeTruthy();
  expect(address).toBe('/stats');
  expect(screen.queryByRole('table')).toBeNull();
});

// --- 2.4: profildeki link ---

const statsLink = () => screen.queryByRole('link', { name: 'İstatistikler' });
const settingsLink = () => screen.queryByRole('link', { name: /Profil Ayarlarını Düzenle/ });

test('[add-article-stats#2.4] the İstatistikler link on the own profile opens /stats', async () => {
  signedIn();

  await openApp('/profile/jake');
  const link = await screen.findByRole('link', { name: 'İstatistikler' }, { timeout: 3000 });

  expect(link.getAttribute('href')).toBe('/stats');
  fireEvent.click(link);

  await findTable();
  expect(address).toBe('/stats');
});

test('[add-article-stats#2.4] the İstatistikler link is in the action area and looks like the settings link', async () => {
  signedIn();

  await openApp('/profile/jake');
  const link = await screen.findByRole('link', { name: 'İstatistikler' }, { timeout: 3000 });
  const settings = settingsLink()!;

  expect(settings.closest('.profile-actions')!.contains(link)).toBe(true);
  const properties = [
    'display',
    'height',
    'min-height',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'border-top-width',
    'border-top-style',
    'border-top-color',
    'border-top-left-radius',
    'background-color',
    'text-decoration',
  ];
  for (const width of [360, 1024]) {
    const styles = computedStyles(width);
    const look = (element: Element) => ({
      ...Object.fromEntries(properties.map((name) => [name, styles.value(element, name)])),
      color: styles.color(element),
      fontSize: styles.fontSize(element),
      lineHeight: styles.lineHeight(element),
      fontFamily: styles.fontFamily(element),
    });
    expect(look(link)).toEqual(look(settings));
  }
});

test("[add-article-stats#2.4] another user's profile has no İstatistikler link", async () => {
  signedIn();

  await openApp('/profile/anna');
  await screen.findByRole('heading', { name: 'anna' }, { timeout: 3000 });
  await settle();

  expect(statsLink()).toBeNull();
});

test('[add-article-stats#2.4] a signed-out visitor sees no İstatistikler link on a profile', async () => {
  await openApp('/profile/jake');
  await screen.findByRole('heading', { name: 'jake' }, { timeout: 3000 });
  await settle();

  expect(statsLink()).toBeNull();
});

// --- 2.5: seri bölümündeki link ---

const anna = { ...jake, username: 'anna', email: 'anna@anna.anna', token: 'anna.payload.signature' };

// jake'in makalesini ve ona bağlı istekleri tanımlar. `series` null ise makale serisizdir.
function withArticle(slug: string, series: string | null, draft = false) {
  const article = {
    slug,
    title: `${slug} başlığı`,
    description: 'Özet',
    body: 'Metin',
    tagList: ['dragons'],
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
    favorited: false,
    favoritesCount: 0,
    draft,
    publishAt: null,
    commentsClosed: false,
    pinned: false,
    readLater: false,
    readingProgress: 0,
    series,
    author: { username: 'jake', bio: null, image: null, following: false },
  };
  on(`GET /api/articles/${slug}`, () => json(200, { article }));
  on(`GET /api/articles/${slug}/comments`, () => json(200, { comments: [] }));
  on(`GET /api/articles/${slug}/next`, () => json(200, { article: null }));
  on(`GET /api/articles/${slug}/series`, () =>
    json(200, {
      series:
        series === null
          ? null
          : {
              name: series,
              articles: [
                { slug, title: article.title },
                { slug: 'ikinci-bolum', title: 'İkinci bölüm' },
              ],
            },
    }),
  );
  return article;
}

async function openArticle(article: { slug: string; title: string }) {
  await openApp(`/article/${article.slug}`);
  await screen.findByRole('heading', { level: 1, name: article.title }, { timeout: 3000 });
}

async function findSeriesSection() {
  return waitFor(() => {
    const section = document.querySelector<HTMLElement>('.article-series');
    expect(section).not.toBeNull();
    return section!;
  });
}

async function openOwnSeriesArticle() {
  signedIn();
  await openArticle(withArticle('birinci-bolum', 'Go dersleri'));
  const section = await findSeriesSection();
  const link = await within(section).findByRole('link', { name: 'İstatistikler' });
  return { section, link };
}

test('[add-article-stats#2.5] the owner gets an İstatistikler link to /stats below the list of the series', async () => {
  const { section, link } = await openOwnSeriesArticle();
  const list = section.querySelector('ol')!;

  expect(link.getAttribute('href')).toBe('/stats');
  expect(list.contains(link)).toBe(false);
  expect(list.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(link);

  await findTable();
  expect(address).toBe('/stats');
});

test('[add-article-stats#2.5] the link in the series section is a text link, not a button', async () => {
  const { link } = await openOwnSeriesArticle();

  const styles = computedStyles(360);
  expect(styles.background(link)[3]).toBe(0);
  const borderless =
    /^(none|hidden)$/.test(styles.value(link, 'border-top-style') ?? 'none') ||
    styles.borderColor(link, 'top')[3] === 0;
  expect(borderless).toBe(true);
});

test.each([
  { name: 'a signed-out visitor', signIn: () => {} },
  {
    name: 'another signed-in user',
    signIn: () => {
      localStorage.setItem('jwtToken', anna.token);
      on('GET /api/user', () => json(200, { user: anna }));
    },
  },
])(
  '[add-article-stats#2.5] $name sees the series section without an İstatistikler link',
  async ({ signIn }) => {
    signIn();

    await openArticle(withArticle('birinci-bolum', 'Go dersleri'));
    await findSeriesSection();
    await settle();

    expect(statsLink()).toBeNull();
  },
);

test.each([
  { name: 'an article without a series', series: null, draft: false },
  { name: 'a draft in a series', series: 'Go dersleri', draft: true },
])(
  '[add-article-stats#2.5] the owner sees no İstatistikler link on $name',
  async ({ series, draft }) => {
    signedIn();

    await openArticle(withArticle('tek-yazi', series, draft));
    await settle();

    expect(statsLink()).toBeNull();
  },
);
