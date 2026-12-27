// add-notifications ve add-comment-mentions unit test'leri. Uygulamaya yalnızca <App /> (router
// içinde), fetch ve localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Notification as ApiNotification } from '../src/api';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type Notification = {
  id: number;
  type: 'follow' | 'comment' | 'favorite' | 'mention' | 'reply' | 'article';
  actor: { username: string; image: string | null };
  article: { slug: string; title: string } | null;
  createdAt: string;
  read: boolean;
};

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const dragon = { slug: 'how-to-train-your-dragon', title: 'How to train your dragon' };

const notification = (
  id: number,
  type: Notification['type'],
  username: string,
  read = false,
): Notification => ({
  id,
  type,
  actor: { username, image: null },
  article: type === 'follow' ? null : dragon,
  createdAt: new Date(Date.UTC(2026, 11, 25, 10, 0, id)).toISOString(),
  read,
});

// En yeniden eskiye: "user<count>" ilk, "user1" son sıradadır.
const follows = (count: number): Notification[] =>
  Array.from({ length: count }, (_, index) =>
    notification(count - index, 'follow', `user${count - index}`),
  );

const followTexts = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, index) => `user${from - index} sizi takip etmeye başladı`);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { resource: ['not found'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

// Sahte API: limit ve offset'i gerçek API gibi uygular; POST .../read hepsini okunmuş yapar.
function withNotifications(initial: Notification[]) {
  let current = [...initial];
  on('GET /api/notifications', ({ query }) => {
    const limit = Number(query.get('limit') ?? 20);
    const offset = Number(query.get('offset') ?? 0);
    return json(200, {
      notifications: current.slice(offset, offset + limit),
      notificationsCount: current.length,
      unreadCount: current.filter((item) => !item.read).length,
    });
  });
  on('POST /api/notifications/read', () => {
    current = current.map((item) => ({ ...item, read: true }));
    return json(200, { unreadCount: 0 });
  });
}

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  withNotifications([]);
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

// Bekleyen sahte cevapların ekrana yansıması için; "öğe yok" kontrollerinden önce kullanılır.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const notificationsLink = () =>
  document.querySelector<HTMLAnchorElement>('nav.navbar a[href="/notifications"]');

const homeLink = () =>
  Array.from(document.querySelectorAll('nav.navbar a')).find(
    (link) => link.textContent?.trim() === 'Ana Sayfa',
  )!;

const badge = () => document.querySelector('.notification-count');

const badgeText = () => badge()?.textContent?.trim();

const items = () => Array.from(document.querySelectorAll('.notification-item'));

const itemTexts = () => items().map((item) => item.textContent?.replace(/\s+/g, ' ').trim());

const emptyMessage = () => document.querySelector('.empty-notifications-message');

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

// 2.1: navbar linki ve okunmamış sayısı

test('[add-notifications#2.1] the navbar shows the Notifications link and the unread count', async () => {
  signedIn();
  withNotifications([
    notification(3, 'follow', 'anna'),
    notification(2, 'follow', 'ali'),
    notification(1, 'follow', 'ayse', true),
  ]);
  await openApp('/');

  await waitFor(() => expect(badgeText()).toBe('2'));
  expect(notificationsLink()?.textContent).toContain('Bildirimler');
  const reads = callsTo('GET /api/notifications');
  expect(reads.at(-1)!.headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-notifications#2.1] the count is absent when nothing is unread', async () => {
  signedIn();
  withNotifications([notification(1, 'follow', 'anna', true)]);
  await openApp('/');

  await waitFor(() => expect(notificationsLink()).not.toBeNull());
  await waitFor(() => expect(callsTo('GET /api/notifications').length).toBeGreaterThan(0));
  await settle();
  expect(badge()).toBeNull();
});

test('[add-notifications#2.1] only a signed in user gets the Notifications link', async () => {
  await openApp('/');
  await screen.findByText('API 0.1.0');
  expect(notificationsLink()).toBeNull();
  expect(badge()).toBeNull();

  cleanup();
  signedIn();
  await openApp('/');

  await waitFor(() => expect(notificationsLink()).not.toBeNull());
});

test('[add-notifications#2.1] the count is refreshed when the route changes', async () => {
  signedIn();
  await openApp('/settings');
  await waitFor(() => expect(notificationsLink()).not.toBeNull());
  await waitFor(() => expect(callsTo('GET /api/notifications').length).toBeGreaterThan(0));
  await settle();
  expect(badge()).toBeNull();

  withNotifications([notification(1, 'follow', 'anna')]);
  fireEvent.click(homeLink());

  await waitFor(() => expect(badgeText()).toBe('1'));
});

// 2.2: /notifications sayfası

test('[add-notifications#2.2] the page lists the notifications in API order with their texts', async () => {
  signedIn();
  withNotifications([
    notification(3, 'favorite', 'ali'),
    notification(2, 'comment', 'ayse'),
    notification(1, 'follow', 'anna', true),
  ]);
  await openApp('/notifications');

  await waitFor(() =>
    expect(itemTexts()).toEqual([
      `ali, ${dragon.title} makalesini favorilerine ekledi`,
      `ayse, ${dragon.title} makalesine yorum yaptı`,
      'anna sizi takip etmeye başladı',
    ]),
  );
  expect(emptyMessage()).toBeNull();
  const reads = callsTo('GET /api/notifications');
  expect(reads.at(-1)!.headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test.each([
  ['follow', '/profile/anna'],
  ['comment', `/article/${dragon.slug}`],
  ['favorite', `/article/${dragon.slug}`],
] as const)('[add-notifications#2.2] the link of a %s notification opens %s', async (type, path) => {
  signedIn();
  withNotifications([notification(1, type, 'anna')]);
  await openApp('/notifications');
  await waitFor(() => expect(items()).toHaveLength(1));

  const link = items()[0].querySelector('a');
  expect(link?.getAttribute('href')).toBe(path);
  fireEvent.click(link!);

  await waitFor(() => expect(address()).toBe(path));
});

test('[add-notifications#2.2] the second page shows the rest of 21 notifications', async () => {
  signedIn();
  withNotifications(follows(21));
  await openApp('/notifications');
  await waitFor(() => expect(itemTexts()).toEqual(followTexts(21, 2)));
  expect(pageNumbers()).toEqual(['1', '2']);
  expect(activePages()).toEqual(['1']);

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/notifications?page=2'));
  await waitFor(() => expect(itemTexts()).toEqual(followTexts(1, 1)));
  await waitFor(() => expect(activePages()).toEqual(['2']));
});

test('[add-notifications#2.2] /notifications?page=2 opens the second page directly', async () => {
  signedIn();
  withNotifications(follows(21));
  await openApp('/notifications?page=2');

  await waitFor(() => expect(itemTexts()).toEqual(followTexts(1, 1)));
  expect(activePages()).toEqual(['2']);
});

test('[add-notifications#2.2] 20 notifications fit on one page without page items', async () => {
  signedIn();
  withNotifications(follows(20));
  await openApp('/notifications');

  await waitFor(() => expect(items()).toHaveLength(20));
  expect(pageItems()).toHaveLength(0);
});

test('[add-notifications#2.2] an empty list shows the empty message', async () => {
  signedIn();
  await openApp('/notifications');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(items()).toHaveLength(0);
});

test('[add-notifications#2.2] an error status shows "İstek tamamlanamadı"', async () => {
  signedIn();
  on('GET /api/notifications', () => json(500, { errors: { server: ['error'] } }));
  await openApp('/notifications');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(emptyMessage()).toBeNull();
});

test('[add-notifications#2.2] a network failure shows "İstek tamamlanamadı"', async () => {
  signedIn();
  on('GET /api/notifications', () => {
    throw new TypeError('network');
  });
  await openApp('/notifications');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(emptyMessage()).toBeNull();
});

test('[add-notifications#2.2] a visitor is sent to /login', async () => {
  await openApp('/notifications');

  await waitFor(() => expect(address()).toBe('/login'));
  expect(callsTo('POST /api/notifications/read')).toHaveLength(0);
});

test('[add-notifications#2.2] restoring the session keeps the /notifications address', async () => {
  signedIn();
  let restore!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (restore = resolve)));
  withNotifications([notification(1, 'follow', 'anna')]);
  await openApp('/notifications');

  await waitFor(() => expect(callsTo('GET /api/user')).toHaveLength(1));
  await settle();
  expect(address()).toBe('/notifications');

  restore(json(200, { user: jake }));

  await waitFor(() => expect(itemTexts()).toEqual(['anna sizi takip etmeye başladı']));
  expect(address()).toBe('/notifications');
});

// 2.3: sayfa açılınca okunmuş yapma

test('[add-notifications#2.3] opening the page marks all notifications as read', async () => {
  signedIn();
  withNotifications(follows(21));
  await openApp('/notifications');

  await waitFor(() =>
    expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0),
  );
  expect(callsTo('POST /api/notifications/read')[0].headers.get('Authorization')).toBe(
    `Token ${jake.token}`,
  );
  await waitFor(() => expect(items()).toHaveLength(20));
  await settle();
  expect(badge()).toBeNull();
});

test('[add-notifications#2.3] following the navbar link removes the count', async () => {
  signedIn();
  withNotifications([notification(2, 'follow', 'anna'), notification(1, 'follow', 'ali')]);
  await openApp('/');
  await waitFor(() => expect(badgeText()).toBe('2'));
  // Başka bir sayfadayken bildirimler okunmuş yapılmaz.
  expect(callsTo('POST /api/notifications/read')).toHaveLength(0);

  fireEvent.click(notificationsLink()!);

  await waitFor(() => expect(items()).toHaveLength(2));
  await waitFor(() => expect(badge()).toBeNull());
  expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0);

  fireEvent.click(homeLink());
  await waitFor(() => expect(address()).toBe('/'));
  await settle();
  expect(badge()).toBeNull();
});

// add-comment-mentions: `mention` bildirimi

test('[add-comment-mentions#2.1] a mention notification is listed among the other types', async () => {
  // Uygulamanın `Notification` tipi `mention` türünü kabul etmelidir (typecheck).
  const mention: ApiNotification = {
    id: 2,
    type: 'mention',
    actor: { username: 'ali', image: null },
    article: dragon,
    createdAt: new Date(Date.UTC(2026, 11, 25, 10, 0, 2)).toISOString(),
    read: false,
  };
  signedIn();
  withNotifications([notification(3, 'comment', 'ayse'), mention, notification(1, 'follow', 'anna')]);
  await openApp('/notifications');

  await waitFor(() =>
    expect(itemTexts()).toEqual([
      `ayse, ${dragon.title} makalesine yorum yaptı`,
      `ali, ${dragon.title} makalesindeki bir yorumda sizden bahsetti`,
      'anna sizi takip etmeye başladı',
    ]),
  );
});

test('[add-comment-mentions#2.2] each mention names its own actor and article', async () => {
  signedIn();
  withNotifications([
    {
      ...notification(2, 'mention', 'ayse'),
      article: { slug: 'second-article', title: 'İkinci makale' },
    },
    notification(1, 'mention', 'ali', true),
  ]);
  await openApp('/notifications');

  await waitFor(() =>
    expect(itemTexts()).toEqual([
      'ayse, İkinci makale makalesindeki bir yorumda sizden bahsetti',
      `ali, ${dragon.title} makalesindeki bir yorumda sizden bahsetti`,
    ]),
  );
  expect(items().map((item) => item.querySelector('a')?.getAttribute('href'))).toEqual([
    '/article/second-article',
    `/article/${dragon.slug}`,
  ]);
});

test('[add-comment-mentions#2.3] the link of a mention notification has its text and opens the article', async () => {
  signedIn();
  withNotifications([notification(1, 'mention', 'anna')]);
  await openApp('/notifications');
  await waitFor(() => expect(items()).toHaveLength(1));

  const link = items()[0].querySelector('a');
  expect(link?.textContent?.trim()).toBe(
    `anna, ${dragon.title} makalesindeki bir yorumda sizden bahsetti`,
  );
  expect(link?.getAttribute('href')).toBe(`/article/${dragon.slug}`);
  fireEvent.click(link!);

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
});

// add-new-article-notification: `article` bildirimi

test('[add-new-article-notification#2.1] an article notification is listed among the other types with its text', async () => {
  // Uygulamanın `Notification` tipi `article` türünü kabul etmelidir (typecheck).
  const published: ApiNotification = {
    id: 2,
    type: 'article',
    actor: { username: 'ali', image: null },
    article: dragon,
    createdAt: new Date(Date.UTC(2026, 11, 25, 10, 0, 2)).toISOString(),
    read: false,
  };
  signedIn();
  withNotifications([notification(3, 'comment', 'ayse'), published, notification(1, 'follow', 'anna')]);
  await openApp('/notifications');

  await waitFor(() =>
    expect(itemTexts()).toEqual([
      `ayse, ${dragon.title} makalesine yorum yaptı`,
      `ali, ${dragon.title} makalesini yayımladı`,
      'anna sizi takip etmeye başladı',
    ]),
  );
});

test('[add-new-article-notification#2.2] the link of an article notification has its text and opens the article', async () => {
  signedIn();
  withNotifications([notification(1, 'article', 'anna')]);
  await openApp('/notifications');
  await waitFor(() => expect(items()).toHaveLength(1));

  const link = items()[0].querySelector('a');
  expect(link?.textContent?.trim()).toBe(`anna, ${dragon.title} makalesini yayımladı`);
  expect(link?.getAttribute('href')).toBe(`/article/${dragon.slug}`);
  fireEvent.click(link!);

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
});

test('[add-new-article-notification#2.2] each article notification names its own actor and article', async () => {
  signedIn();
  withNotifications([
    {
      ...notification(2, 'article', 'ayse'),
      article: { slug: 'second-article', title: 'İkinci makale' },
    },
    notification(1, 'article', 'ali', true),
  ]);
  await openApp('/notifications');

  await waitFor(() =>
    expect(itemTexts()).toEqual([
      'ayse, İkinci makale makalesini yayımladı',
      `ali, ${dragon.title} makalesini yayımladı`,
    ]),
  );
  expect(items().map((item) => item.querySelector('a')?.getAttribute('href'))).toEqual([
    '/article/second-article',
    `/article/${dragon.slug}`,
  ]);
});

// fix-notification-count-after-reading

const twoUnread = () => [notification(2, 'follow', 'anna'), notification(1, 'follow', 'ali')];

// `POST /api/notifications/read` cevabını dönen fonksiyon çağrılana kadar bekletir. Sahte API
// bildirimleri ancak cevap verilirken okunmuş yapar; `answer` verilirse cevap o olur.
function holdMarkRead() {
  const markRead = routes['POST /api/notifications/read'];
  const pending: ((answer: Handler) => void)[] = [];
  on(
    'POST /api/notifications/read',
    (call) => new Promise<Response>((resolve) => pending.push((answer) => resolve(answer(call)))),
  );
  return async (answer: Handler = markRead) => {
    pending.splice(0).forEach((release) => release(answer));
    await settle();
  };
}

test.each(['/notifications/', '/Notifications', '/NOTIFICATIONS/'])(
  '[fix-notification-count-after-reading#1.1] opening %s marks all notifications as read',
  async (path) => {
    signedIn();
    withNotifications(twoUnread());
    await openApp(path);

    await waitFor(() => expect(items()).toHaveLength(2));
    await waitFor(() =>
      expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0),
    );
    expect(callsTo('POST /api/notifications/read')[0].headers.get('Authorization')).toBe(
      `Token ${jake.token}`,
    );
    await settle();
    expect(badge()).toBeNull();
  },
);

test('[fix-notification-count-after-reading#1.2] the count disappears when the response arrives after leaving the page', async () => {
  signedIn();
  withNotifications(twoUnread());
  const respond = holdMarkRead();
  await openApp('/');
  await waitFor(() => expect(badgeText()).toBe('2'));

  fireEvent.click(notificationsLink()!);
  await waitFor(() => expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0));
  fireEvent.click(homeLink());
  await waitFor(() => expect(address()).toBe('/'));
  await settle();

  await respond();

  await waitFor(() => expect(badge()).toBeNull());
  expect(address()).toBe('/');
});

test('[fix-notification-count-after-reading#1.2] a late count response does not bring the old count back', async () => {
  signedIn();
  withNotifications(twoUnread());
  const respond = holdMarkRead();
  await openApp('/');
  await waitFor(() => expect(badgeText()).toBe('2'));

  fireEvent.click(notificationsLink()!);
  await waitFor(() => expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0));
  await waitFor(() => expect(items()).toHaveLength(2));

  // Sayfadan ayrıldıktan sonra başlayan sorgular o anki (eski) sayıyla cevaplanır, ama
  // cevapları okunmuş yapma tamamlandıktan sonra ulaşır.
  const list = routes['GET /api/notifications'];
  const stale: (() => void)[] = [];
  on('GET /api/notifications', async (call) => {
    const response = await list(call);
    return new Promise<Response>((resolve) => stale.push(() => resolve(response)));
  });
  fireEvent.click(homeLink());
  await waitFor(() => expect(address()).toBe('/'));
  await settle();
  on('GET /api/notifications', list);

  await respond();
  stale.splice(0).forEach((release) => release());
  await settle();

  await waitFor(() => expect(badge()).toBeNull());
});

test('[fix-notification-count-after-reading#1.2] the response of an old session does not change the count of the new one', async () => {
  const anna: User = {
    username: 'anna',
    email: 'anna@anna.anna',
    bio: null,
    image: null,
    token: 'anna.payload.signature',
  };
  signedIn();
  withNotifications(twoUnread());
  const respond = holdMarkRead();
  on('POST /api/users/login', () => json(200, { user: anna }));
  await openApp('/notifications');
  await waitFor(() => expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0));

  fireEvent.click(document.querySelector('nav.navbar a[href="/settings"]')!);
  fireEvent.click(await screen.findByRole('button', { name: 'Çıkış Yap' }));
  await waitFor(() => expect(address()).toBe('/'));
  // Yeni oturumun tek okunmamış bildirimi vardır.
  withNotifications([notification(3, 'follow', 'ayse')]);
  fireEvent.click(document.querySelector('nav.navbar a[href="/login"]')!);
  await waitFor(() => expect(document.querySelector('input[name="email"]')).not.toBeNull());
  fireEvent.change(document.querySelector('input[name="email"]')!, {
    target: { value: anna.email },
  });
  fireEvent.change(document.querySelector('input[name="password"]')!, {
    target: { value: 'password123' },
  });
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(badgeText()).toBe('1'));

  // Eski oturumun isteği başarıyla cevaplanır; yeni oturumun bildirimleri değişmez.
  await respond(() => json(200, { unreadCount: 0 }));

  expect(badgeText()).toBe('1');
});

test.each([
  ['an error status', () => json(500, { errors: { server: ['error'] } })],
  [
    'a network failure',
    (): Response => {
      throw new TypeError('network');
    },
  ],
])(
  '[fix-notification-count-after-reading#1.3] the count stays when marking as read ends with %s',
  async (_name, failure) => {
    signedIn();
    withNotifications(twoUnread());
    on('POST /api/notifications/read', failure);
    await openApp('/');
    await waitFor(() => expect(badgeText()).toBe('2'));

    fireEvent.click(notificationsLink()!);

    await waitFor(() => expect(items()).toHaveLength(2));
    await waitFor(() =>
      expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0),
    );
    await settle();
    expect(badgeText()).toBe('2');
  },
);

test('[fix-notification-count-after-reading#1.3] the count stays when the request fails after leaving the page', async () => {
  signedIn();
  withNotifications(twoUnread());
  const respond = holdMarkRead();
  await openApp('/');
  await waitFor(() => expect(badgeText()).toBe('2'));

  fireEvent.click(notificationsLink()!);
  await waitFor(() => expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0));
  fireEvent.click(homeLink());
  await waitFor(() => expect(address()).toBe('/'));

  await respond(() => json(500, { errors: { server: ['error'] } }));

  expect(badgeText()).toBe('2');
});

test('[fix-notification-count-after-reading#1.4] leaving a directly opened page before the response still removes the count', async () => {
  signedIn();
  withNotifications(twoUnread());
  const respond = holdMarkRead();
  await openApp('/Notifications/');
  await waitFor(() => expect(callsTo('POST /api/notifications/read').length).toBeGreaterThan(0));

  fireEvent.click(homeLink());
  await waitFor(() => expect(address()).toBe('/'));
  await settle();

  await respond();

  await waitFor(() => expect(badge()).toBeNull());
});
