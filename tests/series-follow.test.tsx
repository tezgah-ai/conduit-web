// add-series-follow-notifications unit test'leri. Uygulamaya yalnızca <App /> (router içinde),
// fetch ve localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla
// (./css-cascade, ./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

const FOLLOW = 'Seriyi takip et';
const UNFOLLOW = 'Seriyi takibi bırak';
const HINT = 'Yeni yazı çıkınca bildirim gelir';
const FAILED = 'İstek tamamlanamadı';

const makeUser = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
  hideCovers: false,
});

// jake yazıların yazarı, anna okuyucudur.
const jake = makeUser('jake');
const anna = makeUser('anna');

const makeArticle = (slug: string, title: string, series: string | null) => ({
  slug,
  title,
  description: `${title} özeti`,
  body: `${title} metni`,
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null as string | null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series,
  author: { username: 'jake', bio: null, image: null, following: false },
});

type Article = ReturnType<typeof makeArticle>;

const goPart = makeArticle('go-part', 'Go bölümü', 'Go dersleri');
const rustPart = makeArticle('rust-part', 'Rust bölümü', 'Rust notları');
const plain = makeArticle('plain-story', 'Serisiz yazı', null);
const articles = [goPart, rustPart, plain];

type Stat = {
  slug: string;
  title: string;
  readCount: number;
  favoritesCount: number;
  commentsCount: number;
  seriesFollowersCount: number | null;
};

const stat = (slug: string, title: string, seriesFollowersCount: number | null): Stat => ({
  slug,
  title,
  readCount: 7,
  favoritesCount: 2,
  commentsCount: 1,
  seriesFollowersCount,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = (): Response => {
  throw new TypeError('Failed to fetch');
};
const followState = (following: boolean) => json(200, { series: { following } });

type ApiCall = { method: string; path: string; authorization: string | null };
type Answer = () => Response | Promise<Response>;

let calls: ApiCall[];
// Takip edilen seriler: `<token>|<seri adı>`. Sayfa yeniden açılınca da korunur.
let followed: Set<string>;
// Verilirse ilgili isteğin cevabı bu olur.
let answerState: ((article: Article) => Response | Promise<Response>) | null;
let answerChange: Answer | null;
let answerUser: Answer | null;
let nextOf: Map<string, Article>;
let stats: Stat[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const route = `${call.method} ${call.path}`;
  const user = [jake, anna].find((item) => call.authorization === `Token ${item.token}`);

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: [] });
  if (route === 'GET /api/user') {
    if (answerUser) return answerUser();
    return user ? json(200, { user }) : json(401, { errors: { token: ['is invalid'] } });
  }
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/user/article-stats') {
    return json(200, { articles: stats, articlesCount: stats.length });
  }

  const match = /^\/api\/articles\/([^/]+)(\/series\/follow|\/series|\/next|\/comments)?$/.exec(
    call.path,
  );
  const article = match && articles.find((item) => item.slug === match[1]);
  if (!match || !article) return notFound();

  if (match[2] === '/series/follow') {
    if (!user) return json(401, { errors: { token: ['is missing'] } });
    if (article.series === null) return json(404, { errors: { series: ['not found'] } });
    const key = `${user.token}|${article.series}`;
    if (call.method === 'GET') {
      return answerState ? answerState(article) : followState(followed.has(key));
    }
    if (call.method !== 'POST' && call.method !== 'DELETE') return notFound();
    if (answerChange) return answerChange();
    if (call.method === 'POST') followed.add(key);
    else followed.delete(key);
    return followState(followed.has(key));
  }
  if (call.method !== 'GET') return notFound();
  if (match[2] === '/series') {
    return json(200, {
      series:
        article.series === null
          ? null
          : { name: article.series, articles: [{ slug: article.slug, title: article.title }] },
    });
  }
  if (match[2] === '/next') return json(200, { article: nextOf.get(article.slug) ?? null });
  if (match[2] === '/comments') return json(200, { comments: [] });
  return json(200, { article });
}

beforeEach(() => {
  calls = [];
  followed = new Set();
  answerState = null;
  answerChange = null;
  answerUser = null;
  nextOf = new Map();
  stats = [];
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

const signIn = (user: typeof jake) => localStorage.setItem('jwtToken', user.token);

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
const section = () => document.querySelector<HTMLElement>('.article-series');
const bannerTitle = () => document.querySelector('.article-page .banner h1')?.textContent;

async function openArticle(article: Article) {
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(bannerTitle()).toBe(article.title), { timeout: 3000 });
}

async function openSeriesArticle(article: Article) {
  await openArticle(article);
  await waitFor(() => expect(section()).not.toBeNull());
}

// Adı tam olarak `name` olan buton: açıklama butonun adına girerse bulunmaz.
const seriesButton = (name: string) => {
  const current = section();
  return current ? within(current).queryByRole('button', { name }) : null;
};

const findSeriesButton = (name: string) =>
  waitFor(() => {
    const button = seriesButton(name);
    expect(button, name).not.toBeNull();
    return button!;
  });

// Açıklamayı taşıyan metin düğümü; hangi öğenin içinde olduğu önemli değildir.
function hintNode(): Node | null {
  const current = section();
  if (!current) return null;
  const walker = document.createTreeWalker(current, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.includes(HINT)) return node;
  }
  return null;
}

// Açıklama butonun yanındadır: butonun dışındadır ve aralarına bölüm listesi girmez.
function expectHintBeside(button: HTMLElement) {
  const hint = hintNode();
  expect(hint, HINT).not.toBeNull();
  expect(hint!.parentElement!.closest('button')).toBeNull();
  const list = section()!.querySelector('ol')!;
  expect(list.contains(hint)).toBe(false);
  const beforeList = (node: Node) =>
    Boolean(node.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(beforeList(hint!)).toBe(beforeList(button));
}

function expectNoSeriesControls() {
  expect(screen.queryByRole('button', { name: FOLLOW })).toBeNull();
  expect(screen.queryByRole('button', { name: UNFOLLOW })).toBeNull();
  expect(document.body.textContent).not.toContain(HINT);
}

const followCalls = (method?: string) =>
  calls.filter(
    (call) =>
      call.path.endsWith('/series/follow') && (method === undefined || call.method === method),
  );

// --- 2.1: API istekleri ---

test('[add-series-follow-notifications#2.1] the follow state is read with the token of the reader', async () => {
  followed.add(`${anna.token}|Go dersleri`);
  signIn(anna);

  await openSeriesArticle(goPart);

  await findSeriesButton(UNFOLLOW);
  expect(seriesButton(FOLLOW)).toBeNull();
  expect(followCalls('GET').length).toBeGreaterThan(0);
  for (const call of followCalls('GET')) {
    expect(call.path).toBe(`/api/articles/${goPart.slug}/series/follow`);
    expect(call.authorization).toBe(`Token ${anna.token}`);
  }
});

test('[add-series-follow-notifications#2.1] following sends POST and leaving sends DELETE', async () => {
  signIn(anna);
  await openSeriesArticle(goPart);

  fireEvent.click(await findSeriesButton(FOLLOW));
  await findSeriesButton(UNFOLLOW);

  expect(followCalls('POST')).toEqual([
    {
      method: 'POST',
      path: `/api/articles/${goPart.slug}/series/follow`,
      authorization: `Token ${anna.token}`,
    },
  ]);

  fireEvent.click(seriesButton(UNFOLLOW)!);
  await findSeriesButton(FOLLOW);

  expect(followCalls('DELETE')).toEqual([
    {
      method: 'DELETE',
      path: `/api/articles/${goPart.slug}/series/follow`,
      authorization: `Token ${anna.token}`,
    },
  ]);
});

// --- 2.2: buton ---

test('[add-series-follow-notifications#2.2] the followed state stays after the page is opened again', async () => {
  signIn(anna);
  await openSeriesArticle(goPart);
  fireEvent.click(await findSeriesButton(FOLLOW));
  await findSeriesButton(UNFOLLOW);

  cleanup();
  await openSeriesArticle(goPart);

  await findSeriesButton(UNFOLLOW);
});

test('[add-series-follow-notifications#2.2] a signed-out visitor is sent to /login by the button', async () => {
  await openSeriesArticle(goPart);

  fireEvent.click(await findSeriesButton(FOLLOW));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(followCalls('POST')).toHaveLength(0);
});

test('[add-series-follow-notifications#2.2] the author keeps the İstatistikler link instead of the button', async () => {
  // Önce okuyucunun butonu gördüğünü doğrularız.
  signIn(anna);
  await openSeriesArticle(goPart);
  await findSeriesButton(FOLLOW);

  cleanup();
  signIn(jake);
  await openSeriesArticle(goPart);
  const link = await within(section()!).findByRole('link', { name: 'İstatistikler' });
  await settle();

  expect(link.getAttribute('href')).toBe('/stats');
  expectNoSeriesControls();
});

test('[add-series-follow-notifications#2.2] the author sees no button while the session is being restored', async () => {
  signIn(anna);
  await openSeriesArticle(goPart);
  await findSeriesButton(FOLLOW);

  cleanup();
  signIn(jake);
  let release!: (response: Response) => void;
  answerUser = () =>
    new Promise<Response>((resolve) => {
      release = resolve;
    });
  await openSeriesArticle(goPart);
  await settle();

  expectNoSeriesControls();

  await act(async () => release(json(200, { user: jake })));
  await within(section()!).findByRole('link', { name: 'İstatistikler' });
  await settle();
  expectNoSeriesControls();
});

test.each([
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
])(
  '[add-series-follow-notifications#2.2] a failed follow request ($name) keeps the button and shows the error',
  async ({ answer }) => {
    signIn(anna);
    answerChange = answer;
    await openSeriesArticle(goPart);

    fireEvent.click(await findSeriesButton(FOLLOW));

    expect(await screen.findByText(FAILED)).toBeTruthy();
    await settle();
    expect(seriesButton(FOLLOW)).not.toBeNull();
    expect(seriesButton(UNFOLLOW)).toBeNull();
    expect(hintNode()).not.toBeNull();
  },
);

test('[add-series-follow-notifications#2.2] a failed unfollow request keeps the button and shows the error', async () => {
  followed.add(`${anna.token}|Go dersleri`);
  signIn(anna);
  answerChange = serverError;
  await openSeriesArticle(goPart);

  fireEvent.click(await findSeriesButton(UNFOLLOW));

  expect(await screen.findByText(FAILED)).toBeTruthy();
  await settle();
  expect(seriesButton(UNFOLLOW)).not.toBeNull();
  expect(seriesButton(FOLLOW)).toBeNull();
});

test('[add-series-follow-notifications#2.2] the state of the previous article is not shown on the next one', async () => {
  followed.add(`${anna.token}|Go dersleri`);
  nextOf.set(goPart.slug, rustPart);
  let release!: (response: Response) => void;
  answerState = (article) =>
    article.slug === rustPart.slug
      ? new Promise<Response>((resolve) => {
          release = resolve;
        })
      : followState(true);
  signIn(anna);
  await openSeriesArticle(goPart);
  await findSeriesButton(UNFOLLOW);
  await waitFor(() => expect(document.querySelector('.next-article h3 a')).not.toBeNull());

  fireEvent.click(document.querySelector('.next-article h3 a')!);
  await waitFor(() => expect(bannerTitle()).toBe(rustPart.title));
  await waitFor(() =>
    expect(followCalls('GET').some((call) => call.path.includes(rustPart.slug))).toBe(true),
  );

  expect(seriesButton(UNFOLLOW)).toBeNull();

  await act(async () => release(followState(false)));
  await findSeriesButton(FOLLOW);
  expect(seriesButton(UNFOLLOW)).toBeNull();
});

// --- 2.3: görünüm ve alınamayan durum ---

const unavailable = [
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
  { name: 'the API answers 404', answer: notFound },
  { name: 'the body is not JSON', answer: () => new Response('<html></html>', { status: 200 }) },
  { name: 'the body has no state', answer: () => json(200, {}) },
];

// Durum alınabilen yazıda butonun göründüğünü doğrular, sonra durum alınamayan yazıyı açar.
async function openWithUnavailableState(answer: () => Response) {
  signIn(anna);
  await openSeriesArticle(goPart);
  await findSeriesButton(FOLLOW);

  cleanup();
  calls = [];
  answerState = answer;
  await openSeriesArticle(goPart);
  await waitFor(() => expect(followCalls('GET').length).toBeGreaterThan(0));
  await settle();
}

test.each(unavailable)(
  '[add-series-follow-notifications#2.3] the button is hidden when $name for the follow state',
  async ({ answer }) => {
    await openWithUnavailableState(answer);

    expect(seriesButton(FOLLOW)).toBeNull();
    expect(seriesButton(UNFOLLOW)).toBeNull();
    expect(section()).not.toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  },
);

const themes = [
  { name: 'light', theme: 'light', paper: false },
  { name: 'dark', theme: 'dark', paper: false },
  { name: 'paper', theme: 'light', paper: true },
];

function applyTheme({ theme, paper }: { theme: string; paper: boolean }) {
  document.documentElement.setAttribute('data-theme', theme);
  if (paper) document.documentElement.setAttribute('data-paper', 'on');
  else document.documentElement.removeAttribute('data-paper');
}

function expectContrast(element: Element) {
  const styles = computedStyles(360);
  expect(
    contrast(styles.color(element), styles.visibleBackground(element)),
    element.textContent ?? '',
  ).toBeGreaterThanOrEqual(4.5);
}

test.each(themes)(
  '[add-series-follow-notifications#2.3] both button states are readable at 360 px ($name)',
  async (theme) => {
    signIn(anna);
    await openSeriesArticle(goPart);
    const follow = await findSeriesButton(FOLLOW);
    applyTheme(theme);
    expect(computedStyles(360).displayed(follow)).toBe(true);
    expectContrast(follow);

    fireEvent.click(follow);
    const unfollow = await findSeriesButton(UNFOLLOW);
    applyTheme(theme);
    expect(computedStyles(360).displayed(unfollow)).toBe(true);
    expectContrast(unfollow);
  },
);

test('[add-series-follow-notifications#2.3] the button has the shape of the author follow button on a phone', async () => {
  signIn(anna);
  await openSeriesArticle(goPart);
  const button = await findSeriesButton(FOLLOW);
  const other = screen.getByRole('button', { name: /^Takip et: jake$/ });

  const styles = computedStyles(360);
  const shape = (element: Element) => ({
    fontSize: styles.fontSize(element),
    radius: styles.value(element, 'border-top-left-radius'),
    borderWidth: styles.value(element, 'border-top-width'),
    borderStyle: styles.value(element, 'border-top-style'),
  });
  expect(shape(button)).toEqual(shape(other));
  // Dokunma alanı öteki takip butonununkinden küçük değildir.
  expect(
    Math.max(styles.length(button, 'min-height'), styles.length(button, 'height')),
  ).toBeGreaterThanOrEqual(styles.length(other, 'min-height'));
});

// --- 2.4: istatistik tablosu ---

async function openStats(list: Stat[]) {
  stats = list;
  signIn(jake);
  await openApp('/stats');
  return (await screen.findByRole('table', {}, { timeout: 3000 })) as HTMLTableElement;
}

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim();

test('[add-series-follow-notifications#2.4] the article cell shows the series follower count, also zero', async () => {
  const table = await openStats([
    stat('takipli', 'Takipli yazı', 1),
    stat('takipsiz', 'Takipsiz yazı', 0),
    stat('serisiz', 'Serisiz yazı', null),
  ]);
  const [header, ...rows] = Array.from(table.rows);

  [
    { row: rows[0], title: 'Takipli yazı', shown: 'Seri takipçisi: 1' },
    { row: rows[1], title: 'Takipsiz yazı', shown: 'Seri takipçisi: 0' },
  ].forEach(({ row, title, shown }) => {
    const items = row.querySelectorAll('.series-followers');
    expect(items).toHaveLength(1);
    expect(row.cells[0].contains(items[0])).toBe(true);
    expect(text(items[0])).toBe(shown);
    expect(items[0].closest('a')).toBeNull();
    expect(text(row.cells[0].querySelector('a'))).toBe(title);
  });
  expect(rows[2].querySelector('.series-followers')).toBeNull();
  expect(text(rows[2].cells[0])).toBe('Serisiz yazı');
  expect(Array.from(header.cells, (cell) => text(cell))).toEqual([
    'Yazı',
    'Okunma',
    'Beğeni',
    'Yorum',
  ]);
  for (const row of rows) expect(row.cells).toHaveLength(4);
});

test.each(['light', 'dark'])(
  '[add-series-follow-notifications#2.4] the follower count is readable and fits at 360 px (%s)',
  async (theme) => {
    const table = await openStats([stat('uzun', 'a'.repeat(100), 1234)]);
    document.documentElement.setAttribute('data-theme', theme);
    const item = table.querySelector('.series-followers')!;

    expect(item).not.toBeNull();
    const styles = computedStyles(360);
    expect(styles.displayed(item)).toBe(true);
    for (const element of [item, ...item.querySelectorAll('*')]) expectContrast(element);
    expect(styles.fixedWidth(item, 'width')).toBeLessThanOrEqual(200);
    expect(styles.fixedWidth(item, 'min-width')).toBeLessThanOrEqual(200);
    // Uzun başlık satır kırmaya devam eder; tablo yana taşmaz.
    const link = table.querySelector('td a')!;
    expect(styleOf(link, 'overflow-wrap', { width: 360 })).toBe('anywhere');
  },
);

// --- 2.5: butonun açıklaması ---

test('[add-series-follow-notifications#2.5] the description is beside the button before and after following', async () => {
  signIn(anna);
  await openSeriesArticle(goPart);

  expectHintBeside(await findSeriesButton(FOLLOW));

  fireEvent.click(seriesButton(FOLLOW)!);
  expectHintBeside(await findSeriesButton(UNFOLLOW));

  cleanup();
  await openSeriesArticle(goPart);
  expectHintBeside(await findSeriesButton(UNFOLLOW));

  fireEvent.click(seriesButton(UNFOLLOW)!);
  expectHintBeside(await findSeriesButton(FOLLOW));
});

test('[add-series-follow-notifications#2.5] a signed-out visitor sees the description', async () => {
  await openSeriesArticle(goPart);

  expectHintBeside(await findSeriesButton(FOLLOW));
});

test.each([
  { name: 'the author', user: jake, article: goPart },
  { name: 'a reader of an article without a series', user: anna, article: plain },
])(
  '[add-series-follow-notifications#2.5] there is no description for $name',
  async ({ user, article }) => {
    // Önce butonun olduğu yazıda açıklamanın göründüğünü doğrularız.
    signIn(anna);
    await openSeriesArticle(goPart);
    await findSeriesButton(FOLLOW);
    expect(hintNode()).not.toBeNull();

    cleanup();
    signIn(user);
    await openArticle(article);
    await settle();

    expectNoSeriesControls();
  },
);

test.each(unavailable)(
  '[add-series-follow-notifications#2.5] the description is hidden when $name for the follow state',
  async ({ answer }) => {
    await openWithUnavailableState(answer);

    expect(section()).not.toBeNull();
    expectNoSeriesControls();
    // Aynı yazıda durum alınabilince açıklama görünür.
    cleanup();
    answerState = null;
    await openSeriesArticle(goPart);
    expectHintBeside(await findSeriesButton(FOLLOW));
  },
);

test.each(themes)(
  '[add-series-follow-notifications#2.5] the description is readable and wraps at 360 px ($name)',
  async (theme) => {
    signIn(anna);
    await openSeriesArticle(goPart);
    await findSeriesButton(FOLLOW);
    applyTheme(theme);
    const element = hintNode()?.parentElement;

    expect(element, HINT).toBeTruthy();
    const styles = computedStyles(360);
    expect(styles.displayed(element!)).toBe(true);
    expectContrast(element!);
    expect(styleOf(element!, 'white-space', { width: 360 }) ?? 'normal').not.toMatch(
      /^(nowrap|pre)$/,
    );
    expect(styles.fixedWidth(element!, 'width')).toBeLessThanOrEqual(300);
    expect(styles.fixedWidth(element!, 'min-width')).toBeLessThanOrEqual(300);
  },
);
