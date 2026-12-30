// add-reading-history unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için sarma, stil dosyasının
// sayfanın öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

const anna = {
  username: 'anna',
  email: 'anna@example.com',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
};

const entry = (
  slug: string,
  title: string,
  username = 'jake',
  readAt = '2026-12-29T12:00:00.000Z',
) => ({ article: { slug, title, author: { username } }, readAt });

type Entry = ReturnType<typeof entry>;

const olive = entry('zeytin-yazisi', 'Zeytin yazısı', 'jake', '2025-11-12T12:00:00.000Z');
const apple = entry('elma-yazisi', 'Elma yazısı', 'maria', '2024-03-05T12:00:00.000Z');

// Son okunan başta: `En eski yazı` ikinci sayfadaki tek kayıttır.
const manyEntries = () => [
  ...Array.from({ length: 20 }, (_, index) => entry(`yazi-${index}`, `Yazı ${index}`)),
  entry('eski', 'En eski yazı'),
];

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: unknown;
};
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

const HISTORY = 'GET /api/user/history';
const SAVE_SETTING = 'PUT /api/user/history';
const CLEAR = 'DELETE /api/user/history';
const remove = (slug: string) => `DELETE /api/user/history/${slug}`;

let calls: ApiCall[];
let routes: Record<string, Handler>;
// API'nin sırasıyla: son okunan başta.
let history: Entry[];
let enabled: boolean;
let address: { pathname: string; search: string };

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const deletions = () => calls.filter((call) => call.method === 'DELETE');

// Sahte API geçmişi tutar: silme ve ayar istekleri sonraki `GET` cevabına yansır.
function fakeHistory(call: ApiCall): Response | undefined {
  const route = `${call.method} ${call.path}`;
  if (route === HISTORY) {
    const offset = Number(call.query.get('offset') ?? 0);
    const limit = Number(call.query.get('limit') ?? 20);
    return json(200, {
      history: history.slice(offset, offset + limit),
      historyCount: history.length,
      enabled,
    });
  }
  if (route === SAVE_SETTING) {
    enabled = (call.body as { enabled: boolean }).enabled;
    return json(200, { enabled });
  }
  if (route === CLEAR) {
    history = [];
    return noContent();
  }
  if (call.method === 'DELETE' && call.path.startsWith('/api/user/history/')) {
    const slug = decodeURIComponent(call.path.slice('/api/user/history/'.length));
    history = history.filter((item) => item.article.slug !== slug);
    return noContent();
  }
  return undefined;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  const response = handler
    ? await handler(call)
    : (fakeHistory(call) ?? json(404, { errors: { article: ['not found'] } }));
  // İptal edilen istek tarayıcıdaki gibi cevap vermez.
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  return response;
}

beforeEach(() => {
  calls = [];
  routes = {};
  history = [];
  enabled = true;
  address = { pathname: '', search: '' };
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    address = useLocation();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const eventually = (check: () => void) => waitFor(check, { timeout: 3000 });

// Bekleyen cevapların ve ardından gelen çizimlerin bitmesini bekler.
const settle = (ms = 50) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const titleLinks = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/article/"]'));

const titles = () => titleLinks().map((link) => link.textContent?.trim());

async function shownTitles(expected: string[]) {
  await eventually(() => expect(titles()).toEqual(expected));
}

const emptyMessage = () => document.querySelector('.empty-feed-message')?.textContent?.trim();

async function shownEmpty() {
  await eventually(() => expect(emptyMessage()).toBe('Okuma geçmişiniz boş.'));
}

async function shownFailure() {
  await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
}

// Başlık linkini içeren, başka yazı başlığı içermeyen en dıştaki öğe: kaydın satırı.
function row(title: string): HTMLElement {
  let node: HTMLElement = titleLinks().find((link) => link.textContent?.trim() === title)!;
  while (
    node.parentElement &&
    node.parentElement.querySelectorAll('a[href^="/article/"]').length === 1
  ) {
    node = node.parentElement;
  }
  return node;
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

const deleteButton = (title: string) =>
  within(row(title)).getByRole<HTMLButtonElement>('button', { name: 'Sil' });

const keepBox = () =>
  screen.findByRole<HTMLInputElement>(
    'checkbox',
    { name: 'Okuma geçmişimi tut' },
    { timeout: 3000 },
  );

function pageLink(number: number) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('.pagination a')).find(
    (link) => link.textContent?.trim() === String(number),
  )!;
}

async function openHistory(path = '/history') {
  signedIn();
  await renderApp(path);
}

// --- 2.1: sayfa ---

test('[add-reading-history#2.1] /history lists the entries of the reader, last read first', async () => {
  history = [olive, apple];
  await openHistory();

  await shownTitles([olive.article.title, apple.article.title]);
  expect(screen.getByRole('heading', { name: 'Okuma Geçmişi' })).toBeTruthy();
  expect(address.pathname).toBe('/history');
  expect(callsTo(HISTORY).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(titleLinks().map((link) => link.getAttribute('href'))).toEqual([
    `/article/${olive.article.slug}`,
    `/article/${apple.article.slug}`,
  ]);
  expect(row(olive.article.title).textContent).toContain('jake');
  expect(row(olive.article.title).textContent).toMatch(/12 Kasım 2025|12\.11\.2025/);
  expect(row(apple.article.title).textContent).toContain('maria');
  expect(row(apple.article.title).textContent).toMatch(/5 Mart 2024|05\.03\.2024/);
  expect(document.querySelector('.pagination')).toBeNull();
});

test('[add-reading-history#2.1] the title link opens the article', async () => {
  history = [olive, apple];
  await openHistory();
  await shownTitles([olive.article.title, apple.article.title]);

  fireEvent.click(titleLinks()[1]);

  await eventually(() => expect(address.pathname).toBe(`/article/${apple.article.slug}`));
});

test('[add-reading-history#2.1] a page shows 20 entries and keeps the page in the address', async () => {
  history = manyEntries();
  await openHistory();

  await eventually(() => expect(titles()).toHaveLength(20));
  expect(titles()).not.toContain('En eski yazı');

  fireEvent.click(pageLink(2));

  await shownTitles(['En eski yazı']);
  expect(address.pathname + address.search).toBe('/history?page=2');
  expect(callsTo(HISTORY).at(-1)!.query.get('limit')).toBe('20');
  expect(callsTo(HISTORY).at(-1)!.query.get('offset')).toBe('20');
});

test('[add-reading-history#2.1] ?page=2 opens the second page', async () => {
  history = manyEntries();
  await openHistory('/history?page=2');

  await shownTitles(['En eski yazı']);
});

test('[add-reading-history#2.1] a reader without history sees the empty message', async () => {
  await openHistory();

  await shownEmpty();
  expect(titles()).toEqual([]);
});

test('[add-reading-history#2.1] a visitor is sent to /login', async () => {
  await renderApp('/history');

  await eventually(() => expect(address.pathname).toBe('/login'));
  expect(callsTo(HISTORY)).toHaveLength(0);
});

test('[add-reading-history#2.1] a session that cannot be checked shows the failure', async () => {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', serverError);
  await renderApp('/history');

  await shownFailure();
  expect(address.pathname).toBe('/history');
  expect(callsTo(HISTORY)).toHaveLength(0);
});

test('[add-reading-history#2.1] a long title without spaces wraps on a narrow screen', async () => {
  const long = 'x'.repeat(100);
  history = [entry('uzun', long), apple];
  await openHistory();
  await shownTitles([long, apple.article.title]);

  const styles = computedStyles(360);
  const inherited = (element: Element, ...properties: string[]) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      for (const property of properties) {
        const value = styles.value(node, property);
        if (value !== undefined) return value;
      }
    }
    return undefined;
  };
  const link = titleLinks()[0];

  expect(
    /anywhere|break-word/.test(inherited(link, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(link, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(link, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  expect(styles.value(link.parentElement!, 'text-overflow')).not.toBe('ellipsis');
});

// --- 2.2: silme ---

test('[add-reading-history#2.2] Sil removes only that entry', async () => {
  history = [olive, apple];
  await openHistory();
  await shownTitles([olive.article.title, apple.article.title]);

  fireEvent.click(deleteButton(olive.article.title));

  await shownTitles([apple.article.title]);
  expect(deletions().map((call) => call.path)).toEqual([
    `/api/user/history/${olive.article.slug}`,
  ]);
  expect(deletions()[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-reading-history#2.2] deleting the only entry shows the empty message', async () => {
  history = [olive];
  await openHistory();
  await shownTitles([olive.article.title]);

  fireEvent.click(deleteButton(olive.article.title));

  await shownEmpty();
  expect(titles()).toEqual([]);
});

test('[add-reading-history#2.2] deleting the last entry of page 2 returns to page 1', async () => {
  history = manyEntries();
  await openHistory('/history?page=2');
  await shownTitles(['En eski yazı']);

  fireEvent.click(deleteButton('En eski yazı'));

  await eventually(() => expect(titles()).toHaveLength(20));
  expect(address.pathname).toBe('/history');
  expect(new URLSearchParams(address.search).get('page') ?? '1').toBe('1');
  expect(emptyMessage()).toBeUndefined();
});

test('[add-reading-history#2.2] Tümünü Sil asks first and Vazgeç keeps the history', async () => {
  history = [olive, apple];
  await openHistory();
  await shownTitles([olive.article.title, apple.article.title]);
  expect(screen.queryByRole('button', { name: 'Evet, Sil' })).toBeNull();

  fireEvent.click(button('Tümünü Sil'));
  expect(button('Evet, Sil')).toBeTruthy();
  expect(deletions()).toHaveLength(0);
  fireEvent.click(button('Vazgeç'));
  await settle();

  expect(screen.queryByRole('button', { name: 'Evet, Sil' })).toBeNull();
  expect(titles()).toEqual([olive.article.title, apple.article.title]);
  expect(deletions()).toHaveLength(0);

  fireEvent.click(button('Tümünü Sil'));
  fireEvent.click(button('Evet, Sil'));

  await shownEmpty();
  expect(titles()).toEqual([]);
  expect(deletions().map((call) => call.path)).toEqual(['/api/user/history']);
  expect(deletions()[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

// --- 2.2: geçmiş tutma ayarı ---

test('[add-reading-history#2.2] the box saves the setting on every change', async () => {
  history = [olive];
  await openHistory();
  await shownTitles([olive.article.title]);
  const box = await keepBox();
  expect(box.checked).toBe(true);

  fireEvent.click(box);

  await eventually(() => expect(callsTo(SAVE_SETTING)).toHaveLength(1));
  expect(callsTo(SAVE_SETTING)[0].body).toEqual({ enabled: false });
  expect(callsTo(SAVE_SETTING)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  await settle();
  expect((await keepBox()).checked).toBe(false);
  expect(titles()).toEqual([olive.article.title]);

  fireEvent.click(await keepBox());

  await eventually(() => expect(callsTo(SAVE_SETTING)).toHaveLength(2));
  expect(callsTo(SAVE_SETTING)[1].body).toEqual({ enabled: true });
  await settle();
  expect((await keepBox()).checked).toBe(true);
});

test('[add-reading-history#2.2] a closed history shows an unchecked box and the old entries', async () => {
  history = [olive];
  enabled = false;
  await openHistory();

  await shownTitles([olive.article.title]);
  expect((await keepBox()).checked).toBe(false);
});

// --- 2.3: Okuma Listesi'ndeki link ---

test('[add-reading-history#2.3] Okuma Listesi links to Okuma Geçmişi', async () => {
  history = [olive];
  signedIn();
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));
  await renderApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Okuma Geçmişi' }, { timeout: 3000 });
  expect(link.getAttribute('href')).toBe('/history');
  expect(link.closest('.reading-list-page')).not.toBeNull();

  fireEvent.click(link);

  await shownTitles([olive.article.title]);
  expect(address.pathname).toBe('/history');
});

// --- 2.4: hata durumları ---

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])(
  '[add-reading-history#2.4] $name while loading shows the failure, not an empty history',
  async ({ handler }) => {
    on(HISTORY, handler);
    await openHistory();

    await shownFailure();
    expect(emptyMessage()).toBeUndefined();
  },
);

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-reading-history#2.4] Sil with $name keeps the entries', async ({ handler }) => {
  history = [olive, apple];
  on(remove(olive.article.slug), handler);
  await openHistory();
  await shownTitles([olive.article.title, apple.article.title]);

  fireEvent.click(deleteButton(olive.article.title));

  await shownFailure();
  expect(titles()).toEqual([olive.article.title, apple.article.title]);
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-reading-history#2.4] Evet, Sil with $name keeps the entries', async ({ handler }) => {
  history = [olive, apple];
  on(CLEAR, handler);
  await openHistory();
  await shownTitles([olive.article.title, apple.article.title]);

  fireEvent.click(button('Tümünü Sil'));
  fireEvent.click(button('Evet, Sil'));

  await shownFailure();
  expect(titles()).toEqual([olive.article.title, apple.article.title]);
  expect(emptyMessage()).toBeUndefined();
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-reading-history#2.4] the box with $name stays as it was', async ({ handler }) => {
  history = [olive];
  on(SAVE_SETTING, handler);
  await openHistory();
  await shownTitles([olive.article.title]);

  fireEvent.click(await keepBox());

  await shownFailure();
  expect((await keepBox()).checked).toBe(true);
  expect(titles()).toEqual([olive.article.title]);
});
