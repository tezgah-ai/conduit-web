// redesign-profile-and-lists unit test'leri. Uygulamaya <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. Ölçü, yerleşim ve kontrast acceptance
// test'lerindedir; jsdom yerleşim hesaplamaz.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';
import { referenceArt } from './channel-art-reference';

type Handler = (query: URLSearchParams) => Response | Promise<Response>;

type Call = { method: string; path: string; query: URLSearchParams };

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  readLater: true,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const notification = (id: number, username: string, read: boolean, image: string | null = null) => ({
  id,
  type: 'follow',
  actor: { username, image },
  article: null,
  createdAt: new Date(Date.UTC(2026, 11, 25, 10, 0, id)).toISOString(),
  read,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: Call[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  calls.push({ method, path: url.pathname, query: url.searchParams });
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler(url.searchParams) : json(404, { errors: { resource: ['not found'] } });
}

function withProfile(username: string) {
  on(`GET /api/profiles/${encodeURIComponent(username)}`, () =>
    json(200, {
      profile: {
        username,
        bio: 'Makale yazarım',
        image: null,
        following: false,
        followersCount: 3,
        blocking: false,
      },
    }),
  );
}

// Sahte API: POST .../read hepsini okunmuş yapar.
function withNotifications(initial: ReturnType<typeof notification>[]) {
  let current = [...initial];
  const unread = () => current.filter((item) => !item.read).length;
  on('GET /api/notifications', (query) =>
    json(200, {
      notifications: current.slice(0, Number(query.get('limit') ?? 20)),
      notificationsCount: current.length,
      unreadCount: unread(),
    }),
  );
  on('POST /api/notifications/read', () => {
    current = current.map((item) => ({ ...item, read: true }));
    return json(200, { unreadCount: 0 });
  });
}

// Liste isteğinin cevabını dönen fonksiyon çağrılana kadar bekletir; navbar'ın sayı sorgusu
// (`limit=0`) beklemez.
function holdList() {
  const list = routes['GET /api/notifications'];
  const pending: ((answer: Handler) => void)[] = [];
  on('GET /api/notifications', (query) =>
    query.get('limit') === '0'
      ? list(query)
      : new Promise<Response>((resolve, reject) =>
          pending.push((answer) => {
            try {
              resolve(answer(query));
            } catch (error) {
              reject(error);
            }
          }),
        ),
  );
  return {
    waiting: () => waitFor(() => expect(pending.length).toBeGreaterThan(0)),
    release: (answer: Handler = list) => pending.splice(0).forEach((done) => done(answer)),
  };
}

const markReads = () => callsTo('POST /api/notifications/read');

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [article], articlesCount: 1 }));
  on('GET /api/user/read-later', () => json(200, { articles: [article], articlesCount: 1 }));
  withProfile('jake');
  withNotifications([]);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

function loadStylesheet() {
  const style = document.createElement('style');
  style.textContent = readFileSync('public/styles.css', 'utf8');
  document.head.append(style);
}

async function openApp(path: string) {
  cleanup();
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

async function found<T extends Element = HTMLElement>(selector: string): Promise<T> {
  await waitFor(() => expect(document.querySelector(selector), selector).not.toBeNull());
  return document.querySelector<T>(selector)!;
}

const homeLink = () =>
  Array.from(document.querySelectorAll('nav.navbar a')).find(
    (link) => link.textContent?.trim() === 'Ana Sayfa',
  )!;

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.notification-item'));

const badge = () => document.querySelector('.notification-count');

// 1.2: profil bandı

test.each(['jake', 'ayşe_öz'])(
  '[redesign-profile-and-lists#1.2] the profile band of %s has the hidden channel art of that username',
  async (username) => {
    withProfile(username);
    await openApp(`/profile/${encodeURIComponent(username)}`);

    const cover = await found('.profile-page .user-info .cover');
    expect(cover.getAttribute('aria-hidden')).toBe('true');
    // Boşluk ve ayırıcı farkları önemsizdir; komutlar ve sayılar karşılaştırılır.
    const tokens = (d: string) => (d.match(/[MLA]|-?\d+(\.\d+)?/g) ?? []).join(' ');
    const drawn = Array.from(cover.querySelectorAll('svg path'), (path) =>
      tokens(path.getAttribute('d') ?? ''),
    );
    const { all, best } = referenceArt(username);
    expect(new Set(drawn)).toEqual(new Set([tokens(all), tokens(best)]));
  },
);

// 1.3: profil butonları

test('[redesign-profile-and-lists#1.3] the profile buttons do not float and can wrap a long username', async () => {
  signedIn();
  loadStylesheet();
  await openApp('/profile/jake');

  const buttons = [
    await screen.findByRole('button', { name: 'Takip et: jake' }),
    await screen.findByRole('button', { name: 'Engelle: jake' }),
  ];

  for (const button of buttons) {
    const style = getComputedStyle(button);
    expect(['left', 'right']).not.toContain(style.getPropertyValue('float'));
    expect(style.getPropertyValue('white-space')).not.toBe('nowrap');
  }
});

// 1.4: profil sekmeleri

const radius = (element: Element) => {
  const style = getComputedStyle(element);
  return parseFloat(
    style.getPropertyValue('border-radius') || style.getPropertyValue('border-top-left-radius'),
  );
};

test('[redesign-profile-and-lists#1.4] the profile tabs are rounded and the home tabs stay as they are', async () => {
  loadStylesheet();
  await openApp('/profile/jake');

  for (const name of ['Makaleler', 'Favori Makaleler']) {
    expect(radius(await screen.findByRole('link', { name })), name).toBeGreaterThan(0);
  }

  await openApp('/');

  for (const name of ['Genel Akış', 'En Beğenilenler']) {
    expect(radius(await screen.findByRole('link', { name })), name).toBe(0);
  }
});

// 1.5: profil ve okuma listesi satırları

// `first` ekranda `second` öğesinden önce mi gelir: DOM sırası ya da CSS `order` değeri.
function comesBefore(first: Element, second: Element): boolean {
  let parent = first.parentElement!;
  while (!parent.contains(second)) parent = parent.parentElement!;
  const branch = (element: Element) =>
    Array.from(parent.children).find((child) => child.contains(element))!;
  const [a, b] = [branch(first), branch(second)];
  const order = (element: Element) =>
    Number(getComputedStyle(element).getPropertyValue('order')) || 0;
  if (order(a) !== order(b)) return order(a) < order(b);
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

async function row() {
  const card = await found('.article-preview');
  return {
    title: card.querySelector('h1, h2, h3')!,
    description: Array.from(card.querySelectorAll('p')).find(
      (element) => element.textContent === article.description,
    )!,
    author: Array.from(card.querySelectorAll('a')).find(
      (element) => element.textContent?.trim() === 'jake',
    )!,
  };
}

test.each(['/profile/jake', '/reading-list'])(
  '[redesign-profile-and-lists#1.5] the row on %s shows title and description above the author',
  async (path) => {
    signedIn();
    loadStylesheet();
    await openApp(path);

    const { title, description, author } = await row();

    expect(title.textContent).toBe(article.title);
    expect(comesBefore(title, description)).toBe(true);
    expect(comesBefore(description, author)).toBe(true);
  },
);

test('[redesign-profile-and-lists#1.5] the home page card keeps the author above the title', async () => {
  loadStylesheet();
  await openApp('/');

  const { title, author } = await row();

  expect(comesBefore(author, title)).toBe(true);
});

// 1.6: sayfa başlıkları

// Stil dosyasında öğeye uyan kuralların yazı boyutu bildirimleri (`@media` içindekiler dahil).
// jsdom `clamp()` değerini hesaplamadığı için dosya metni okunur.
function declaredFontSizes(element: Element): string[] {
  const css = readFileSync('public/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const matches = (selector: string) => {
    try {
      return element.matches(selector.trim());
    } catch {
      return false;
    }
  };
  return Array.from(css.matchAll(/([^{};]+)\{([^{}]*)\}/g))
    .filter(([, selectors]) => selectors.split(',').some(matches))
    .flatMap(([, , body]) =>
      body
        .split(';')
        .filter((declaration) => /^\s*font(-size)?\s*:/.test(declaration))
        .map((declaration) => declaration.slice(declaration.indexOf(':') + 1).trim()),
    );
}

test.each([
  ['/reading-list', 'Okuma Listesi'],
  ['/notifications', 'Bildirimler'],
])(
  '[redesign-profile-and-lists#1.6] the heading of %s uses the 48 px title size of the design',
  async (path, name) => {
    signedIn();
    await openApp(path);

    const heading = await screen.findByRole('heading', { level: 1, name });

    expect(declaredFontSizes(heading).join(' | ')).toMatch(/(?<![\d.])(3rem|48px)/);
  },
);

// 1.7: bildirim satırı

test('[redesign-profile-and-lists#1.7] each notification row has the avatar and the bold username', async () => {
  signedIn();
  loadStylesheet();
  withNotifications([
    notification(2, 'ali', false, 'https://example.com/ali.png'),
    notification(1, 'veli', true),
  ]);
  await openApp('/notifications');
  await waitFor(() => expect(items()).toHaveLength(2));

  const sources = items().map((item) => item.querySelector('img')?.getAttribute('src'));
  expect(sources[0]).toBe('https://example.com/ali.png');
  expect(avatarLetter(sources[1])).toBe('V');
  for (const [index, username] of ['ali', 'veli'].entries()) {
    const item = items()[index];
    const name = Array.from(item.querySelectorAll('*')).find(
      (element) => element.textContent === username,
    );
    expect(name, username).toBeTruthy();
    const weight = getComputedStyle(name!).fontWeight;
    expect(
      name!.matches('strong, b') || weight === 'bold' || Number(weight) >= 700,
      `${username} kalın olmalı`,
    ).toBe(true);
    expect(item.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `${username} sizi takip etmeye başladı`,
    );
  }
});

test('[redesign-profile-and-lists#1.7] only rows unread at opening keep the mark after marking as read', async () => {
  signedIn();
  withNotifications([notification(2, 'ayse', false), notification(1, 'ali', true)]);
  await openApp('/notifications');
  await waitFor(() => expect(items()).toHaveLength(2));
  await waitFor(() => expect(markReads().length).toBeGreaterThan(0));
  await settle();
  expect(badge()).toBeNull();

  const marks = screen.getAllByRole('img', { name: 'Okunmadı' });
  expect(marks).toHaveLength(1);
  expect(marks[0].classList.contains('unread-mark')).toBe(true);
  expect(marks[0].textContent).toBe('');
  expect(items()[0].contains(marks[0])).toBe(true);
  expect(items()[1].querySelector('.unread-mark')).toBeNull();
});

// 1.8 ve 1.9: okunmuş yapma isteğinin zamanı

test('[redesign-profile-and-lists#1.9] marking as read is sent only after the list response', async () => {
  signedIn();
  withNotifications([notification(1, 'ali', false)]);
  const list = holdList();
  await openApp('/notifications');
  await list.waiting();
  await settle();
  expect(markReads()).toHaveLength(0);

  list.release();

  await waitFor(() => expect(markReads().length).toBeGreaterThan(0));
  await waitFor(() => expect(items()).toHaveLength(1));
});

test.each<[string, Handler]>([
  ['an error status', () => json(500, { errors: { server: ['error'] } })],
  [
    'a network failure',
    () => {
      throw new TypeError('network');
    },
  ],
])(
  '[redesign-profile-and-lists#1.9] the list ending with %s is still followed by marking as read',
  async (_name, failure) => {
    signedIn();
    withNotifications([notification(1, 'ali', false)]);
    const list = holdList();
    await openApp('/notifications');
    await list.waiting();
    await settle();
    expect(markReads()).toHaveLength(0);

    list.release(failure);

    await waitFor(() => expect(markReads().length).toBeGreaterThan(0));
    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  },
);

test('[redesign-profile-and-lists#1.8] leaving the page before the list response still marks as read', async () => {
  signedIn();
  withNotifications([notification(1, 'ali', false)]);
  const list = holdList();
  await openApp('/notifications');
  await list.waiting();

  fireEvent.click(homeLink());
  await settle();
  list.release();

  await waitFor(() => expect(markReads().length).toBeGreaterThan(0));
  await waitFor(() => expect(badge()).toBeNull());
});
