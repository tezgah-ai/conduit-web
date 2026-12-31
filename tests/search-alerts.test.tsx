// add-saved-search-alerts unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. jsdom yerleşim yapmaz: görünüm public/styles.css'in öğeye uyguladığı
// değerlerden hesaplanır (bkz. css-cascade.ts).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

vi.setConfig({ testTimeout: 20000 });

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  pinned: false,
  readingProgress: 0,
  contentWarning: null,
  author: { username: 'bob', bio: null, image: null, following: false },
};

type Saved = {
  id: number;
  name: string;
  q: string;
  period: string | null;
  sort: string | null;
  notify: boolean;
};

type ApiCall = {
  method: string;
  path: string;
  body: any;
};

type Handler = (call: ApiCall) => Response | Promise<Response>;

const API = '/api/user/saved-searches';
const CHECKBOX = 'Yeni yazı bildirimi';
const FAILED = 'İstek tamamlanamadı';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let store: Saved[];

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const notificationCalls = () =>
  calls.filter((call) => call.method === 'PUT' && call.path.endsWith('/notification'));

function addSaved(name: string, notify = false) {
  const saved = { id: store.length + 1, name, q: 'dragon', period: null, sort: null, notify };
  store.push(saved);
  return saved;
}

// `/api/user/saved-searches` listesi ve bildirim ayarı.
function savedApi(call: ApiCall): Response | undefined {
  if (call.method === 'GET' && call.path === API) {
    return json(200, { savedSearches: store.map((item) => ({ ...item })) });
  }
  const match = /^\/api\/user\/saved-searches\/(\d+)\/notification$/.exec(call.path);
  if (!match || call.method !== 'PUT') return undefined;
  const saved = store.find((item) => String(item.id) === match[1]);
  if (!saved) return json(404, { errors: { savedSearch: ['not found'] } });
  const notify = call.body?.savedSearch?.notify;
  if (typeof notify !== 'boolean') return json(422, { errors: { notify: ['is invalid'] } });
  saved.notify = notify;
  return json(200, { savedSearch: { ...saved } });
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  if (handler) return handler(call);
  return savedApi(call) ?? json(404, { errors: { article: ['not found'] } });
}

function notifications(items: unknown[]) {
  on('GET /api/notifications', () =>
    json(200, { notifications: items, notificationsCount: items.length, unreadCount: 0 }),
  );
}

beforeEach(() => {
  calls = [];
  routes = {};
  store = [];
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [dragon], articlesCount: 1 }));
  on('POST /api/notifications/read', () => new Response(null, { status: 204 }));
  notifications([]);
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

// Uygulamanın o anki adresi.
let address: string;

async function openApp(path: string) {
  vi.resetModules();
  address = '';
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    address = useLocation().pathname;
    return null;
  }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

const section = () => document.querySelector<HTMLElement>('.saved-searches');
const link = (name: string) =>
  Array.from(section()?.querySelectorAll('a') ?? []).find(
    (item) => item.textContent?.trim() === name,
  ) ?? null;
const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const checkboxes = () => screen.queryAllByRole<HTMLInputElement>('checkbox', { name: CHECKBOX });
const pageText = () => document.body.textContent ?? '';

// Adı verilen aramanın satırındaki onay kutusu.
function rowCheckbox(searchName: string) {
  let node: HTMLElement | null = link(searchName);
  expect(node, `"${searchName}" linki`).not.toBeNull();
  while (node && !within(node).queryByRole('checkbox', { name: CHECKBOX })) {
    node = node.parentElement;
  }
  expect(node, `"${searchName}" satırındaki onay kutusu`).not.toBeNull();
  expect(node!.querySelectorAll('a'), 'kutu aramanın kendi satırında').toHaveLength(1);
  return within(node!).getByRole<HTMLInputElement>('checkbox', { name: CHECKBOX });
}

async function press(name: string) {
  await waitFor(() => expect(button(name)).not.toBeNull());
  fireEvent.click(button(name)!);
}

async function startEditing(searchName: string) {
  await waitFor(() => expect(link(searchName)).not.toBeNull());
  await press('Düzenle');
  await waitFor(() => expect(button('Bitti')).not.toBeNull());
}

// Kaydı süren kutu kilitli olabilir: açılmasını bekleyip tıklar.
async function toggle(searchName: string) {
  await waitFor(() => expect(rowCheckbox(searchName).disabled).toBe(false));
  fireEvent.click(rowCheckbox(searchName));
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

// 2.1: onay kutusu

test('[add-saved-search-alerts#2.1] edit mode shows a box with the saved value beside each search', async () => {
  addSaved('Go', true);
  addSaved('Rust');
  await openApp('/');
  await waitFor(() => expect(link('Rust')).not.toBeNull());
  expect(checkboxes()).toHaveLength(0);

  await press('Düzenle');

  await waitFor(() => expect(checkboxes()).toHaveLength(2));
  expect(rowCheckbox('Go').checked).toBe(true);
  expect(rowCheckbox('Rust').checked).toBe(false);
  for (const box of checkboxes()) expect(computedStyles().displayed(box)).toBe(true);
  expect(notificationCalls()).toHaveLength(0);

  await press('Bitti');

  await waitFor(() => expect(checkboxes()).toHaveLength(0));
});

test('[add-saved-search-alerts#2.1] changing a box saves only that search at once and keeps the value', async () => {
  const go = addSaved('Go');
  const rust = addSaved('Rust');
  await openApp('/');
  await startEditing('Rust');

  await toggle('Rust');

  await waitFor(() => expect(notificationCalls()).toHaveLength(1));
  expect(notificationCalls()[0].path).toBe(`${API}/${rust.id}/notification`);
  expect(notificationCalls()[0].body).toEqual({ savedSearch: { notify: true } });
  await waitFor(() => expect(rowCheckbox('Rust').checked).toBe(true));
  expect(rowCheckbox('Go').checked).toBe(false);
  expect(go.notify).toBe(false);

  // Liste ekranda güncel kalır: düzenleme kapanıp açılınca değer korunur.
  await settle();
  await press('Bitti');
  await press('Düzenle');
  await waitFor(() => expect(checkboxes()).toHaveLength(2));
  expect(rowCheckbox('Rust').checked).toBe(true);

  await toggle('Rust');

  await waitFor(() => expect(notificationCalls()).toHaveLength(2));
  expect(notificationCalls()[1].body).toEqual({ savedSearch: { notify: false } });
  await waitFor(() => expect(rowCheckbox('Rust').checked).toBe(false));
  expect(pageText()).not.toContain(FAILED);
});

test('[add-saved-search-alerts#2.1] a saved box is still checked after the page is reloaded', async () => {
  addSaved('Go');
  await openApp('/');
  await startEditing('Go');
  await toggle('Go');
  await waitFor(() => expect(store[0].notify).toBe(true));

  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  await openApp('/');
  await startEditing('Go');

  await waitFor(() => expect(rowCheckbox('Go').checked).toBe(true));
});

test.each([false, true])(
  '[add-saved-search-alerts#2.1] a failed save returns the box to %s and says so',
  async (before) => {
    const go = addSaved('Go', before);
    on(`PUT ${API}/${go.id}/notification`, serverError);
    await openApp('/');
    await startEditing('Go');
    expect(rowCheckbox('Go').checked).toBe(before);

    await toggle('Go');

    await waitFor(() => expect(pageText()).toContain(FAILED));
    expect(notificationCalls()).toHaveLength(1);
    await waitFor(() => expect(rowCheckbox('Go').checked).toBe(before));
    expect(computedStyles().displayed(screen.getByText(FAILED))).toBe(true);
  },
);

// 2.2: bildirimler sayfası

const searchNotification = (article: { slug: string; title: string }, username = 'bob') => ({
  id: 1,
  type: 'search',
  actor: { username, image: null },
  article,
  createdAt: '2026-12-31T10:00:00.000Z',
  read: true,
});

const itemLink = () => document.querySelector<HTMLAnchorElement>('.notification-item a');

test('[add-saved-search-alerts#2.2] a search notification reads as a match and opens the article', async () => {
  notifications([searchNotification({ slug: dragon.slug, title: dragon.title })]);
  await openApp('/notifications');

  await waitFor(() => expect(itemLink()).not.toBeNull());
  expect(itemLink()!.textContent?.trim()).toBe(
    `bob, ${dragon.title} makalesi kayıtlı aramanıza uyuyor`,
  );
  expect(itemLink()!.getAttribute('href')).toBe(`/article/${dragon.slug}`);

  fireEvent.click(itemLink()!);

  await waitFor(() => expect(address).toBe(`/article/${dragon.slug}`));
});

// 2.3: görünüm

test.each(['light', 'dark'])(
  '[add-saved-search-alerts#2.3] the boxes fit a 360px screen and are readable in the %s theme',
  async (theme) => {
    for (let number = 0; number < 10; number++) addSaved(`${number}`.padEnd(50, 'W'));
    localStorage.setItem('theme', theme);
    await openApp('/');
    await startEditing(store[0].name);
    await waitFor(() => expect(checkboxes()).toHaveLength(10));
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe(theme));

    const styles = computedStyles(360);
    const root = section()!;

    // Dar ekrandan geniş sabit ölçü, sayfayı yana kaydırır (360 px - iki yanda 15 px).
    for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
      expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(330);
      expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(330);
    }

    for (const text of within(root).queryAllByText(CHECKBOX)) {
      expect(
        contrast(styles.color(text), styles.visibleBackground(text)),
        'kutu metninin karşıtlığı',
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test.each(['light', 'dark'])(
  '[add-saved-search-alerts#2.3] the notification text wraps at 360px and is readable in the %s theme',
  async (theme) => {
    const title = 'W'.repeat(150);
    notifications([searchNotification({ slug: 'long', title }, 'u'.repeat(40))]);
    localStorage.setItem('theme', theme);
    await openApp('/notifications');
    await waitFor(() => expect(itemLink()?.textContent).toContain('kayıtlı aramanıza uyuyor'));
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe(theme));

    const styles = computedStyles(360);
    const item = itemLink()!.closest('.notification-item')!;
    const text = Array.from(item.querySelectorAll('*')).find(
      (element) =>
        element.textContent?.includes(title) &&
        Array.from(element.children).every((child) => !child.textContent?.includes(title)),
    )!;
    const inherited = (property: string) => {
      for (let node: Element | null = text; node; node = node.parentElement) {
        const value = styles.value(node, property);
        if (value) return value;
      }
      return 'normal';
    };

    expect(
      /^(anywhere|break-word)$/.test(inherited('overflow-wrap')) ||
        /^(break-all|break-word)$/.test(inherited('word-break')),
      'uzun başlık satır kırar',
    ).toBe(true);
    expect(inherited('white-space')).not.toMatch(/^(pre|nowrap)$/);
    for (const element of [item, ...Array.from(item.querySelectorAll('*'))]) {
      expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(330);
      expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(330);
    }
    expect(contrast(styles.color(text), styles.visibleBackground(text))).toBeGreaterThanOrEqual(4.5);
  },
);
