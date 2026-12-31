// add-article-reminders unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Gün hesabı için yalnızca `Date` sabitlenir ve saat dilimi TZ ile verilir.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
// Yüklü makinede `findBy` ve `waitFor` süresini uzatır.
import './page-ready';

vi.setConfig({ testTimeout: 20000 });

const account = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
});

// Makalenin yazarı jake'tir; anna okuyucudur.
const jake = account('jake');
const anna = account('anna');

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

type Reminder = { remindAt: string; article: { slug: string; title: string } };
type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers; body: any };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });
const notFound = () => json(404, { errors: { article: ['not found'] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

let calls: ApiCall[];
let routes: Record<string, Handler>;
// Oturum sahibinin bekleyen hatırlatmaları; anahtar slug.
let reminders: Map<string, Reminder>;
let address = '';

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const reminderPath = `/api/articles/${dragon.slug}/reminder`;
const GET = `GET ${reminderPath}`;
const PUT = `PUT ${reminderPath}`;
const DELETE = `DELETE ${reminderPath}`;
const LIST = 'GET /api/user/reminders';

function reminderApi(call: ApiCall): Response | undefined {
  if (call.method === 'GET' && call.path === '/api/user/reminders') {
    const all = [...reminders.values()].sort(
      (a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt),
    );
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    return json(200, {
      reminders: all.slice(offset, offset + limit),
      remindersCount: all.length,
    });
  }
  const slug = /^\/api\/articles\/([^/]+)\/reminder$/.exec(call.path)?.[1];
  if (slug === undefined) return undefined;
  if (call.method === 'GET') return json(200, { reminder: reminders.get(slug) ?? null });
  if (call.method === 'PUT') {
    const reminder = {
      remindAt: call.body?.reminder?.remindAt,
      article: { slug, title: dragon.title },
    };
    reminders.set(slug, reminder);
    return json(200, { reminder });
  }
  if (call.method === 'DELETE') {
    reminders.delete(slug);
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
  if (handler) return handler(call);
  return reminderApi(call) ?? notFound();
}

function withArticle(changes: { draft?: boolean } = {}) {
  const path = `/api/articles/${dragon.slug}`;
  on(`GET ${path}`, () => json(200, { article: { ...dragon, ...changes } }));
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
}

beforeEach(() => {
  calls = [];
  routes = {};
  reminders = new Map();
  address = '';
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));
  withArticle();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function signedIn(user = anna) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Tarayıcının saat dilimi `zone`, şimdiki an `now` olur; zamanlayıcılar gerçek kalır.
function clock(zone: string, now: string) {
  vi.stubEnv('TZ', zone);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
}

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    address = useLocation().pathname;
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

// Bekleyen cevapların ve ardından gelen çizimlerin bitmesini bekler.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

async function openArticle() {
  await renderApp(`/article/${dragon.slug}`);
  await waitFor(() =>
    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title),
  );
}

const toolbar = () => screen.getByRole('toolbar', { name: 'İşlemler' });
const remindToggle = () => screen.queryByRole('button', { name: 'Hatırlat' });
const dateField = () => document.querySelector<HTMLInputElement>('input[name="remindDate"]');
const deleteButton = () => screen.queryByRole('button', { name: 'Hatırlatmayı sil' });

async function openPanel() {
  fireEvent.click(await screen.findByRole('button', { name: 'Hatırlat' }));
  await waitFor(() => expect(dateField()).not.toBeNull());
  await settle();
}

async function openReminderPanel() {
  await openArticle();
  await openPanel();
}

async function press(name: string) {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name });
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
}

async function setDay(day: string) {
  fireEvent.change(dateField()!, { target: { value: day } });
  await press('Kur');
}

// `count` numaralı PUT gövdesindeki an; saat dilimli olmalıdır.
async function sentInstant(count = 1): Promise<string> {
  await waitFor(() => expect(callsTo(PUT)).toHaveLength(count));
  const value = callsTo(PUT)[count - 1].body.reminder.remindAt;
  expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/);
  return new Date(value).toISOString();
}

const iso = (value: string) => new Date(value).toISOString();

const INVALID_DAY = 'Yarın ya da sonrası için bir gün seçin';
const SAVED = 'Hatırlatma kuruldu';
const FAILED = 'İstek tamamlanamadı';

const reminder = (slug: string, title: string, remindAt: string): Reminder => ({
  remindAt,
  article: { slug, title },
});

// --- 2.1: düğme ve panel ------------------------------------------------------------------------

test.each([
  ['a reader', anna],
  ['the author', jake],
])(
  '[add-article-reminders#2.1] %s has an icon button Hatırlat before Başa dön in the toolbar',
  async (_, user) => {
    signedIn(user);
    await openArticle();

    const button = await screen.findByRole('button', { name: 'Hatırlat' });
    expect(toolbar().contains(button)).toBe(true);
    expect(button.querySelector('svg')).not.toBeNull();
    const back = Array.from(toolbar().querySelectorAll('button')).find(
      (item) => item.textContent?.trim() === 'Başa dön',
    )!;
    expect(button.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(toolbar().lastElementChild!.contains(back)).toBe(true);
  },
);

test('[add-article-reminders#2.1] the panel offers the choices and no delete without a reminder', async () => {
  signedIn();
  await openArticle();
  expect(dateField()).toBeNull();

  await openPanel();

  for (const name of ['Yarın', 'Haftaya', 'Kur']) {
    expect(screen.getByRole('button', { name })).toBeTruthy();
  }
  expect(dateField()!.type).toBe('date');
  expect(dateField()!.value).toBe('');
  expect(deleteButton()).toBeNull();
  expect(screen.queryByText(SAVED)).toBeNull();
  expect(callsTo(GET)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-reminders#2.1] a visitor and a draft have no Hatırlat button', async () => {
  signedIn(jake);
  await openArticle();
  expect(await screen.findByRole('button', { name: 'Hatırlat' })).toBeTruthy();

  cleanup();
  withArticle({ draft: true });
  await openArticle();
  await screen.findByRole('button', { name: 'Diğer işlemler' });
  await settle();
  expect(remindToggle()).toBeNull();

  cleanup();
  localStorage.clear();
  withArticle();
  await openArticle();
  await settle();
  expect(remindToggle()).toBeNull();
});

test('[add-article-reminders#2.1] Hatırlatmayı sil removes the reminder', async () => {
  reminders.set(dragon.slug, reminder(dragon.slug, dragon.title, '2027-01-20T06:00:00.000Z'));
  signedIn();
  await openReminderPanel();

  await press('Hatırlatmayı sil');

  await waitFor(() => expect(deleteButton()).toBeNull());
  expect(callsTo(DELETE)).toHaveLength(1);
  expect(callsTo(DELETE)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(reminders.size).toBe(0);
});

test.each([
  ['a server error', serverError],
  ['a network error', networkError],
])('[add-article-reminders#2.1] %s on saving is shown', async (_, handler) => {
  on(PUT, handler);
  signedIn();
  await openReminderPanel();

  await press('Yarın');

  expect(await screen.findByText(FAILED)).toBeTruthy();
  expect(screen.queryByText(SAVED)).toBeNull();
  expect(deleteButton()).toBeNull();
});

// --- 2.2: günün yerel 09:00'a çevrilmesi --------------------------------------------------------

test('[add-article-reminders#2.2] Yarın and then Haftaya send local 09:00 and confirm', async () => {
  clock('Europe/Istanbul', '2027-01-10T15:00:00+03:00');
  signedIn();
  await openReminderPanel();

  await press('Yarın');
  expect(await sentInstant(1)).toBe(iso('2027-01-11T09:00:00+03:00'));
  expect(callsTo(PUT)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(await screen.findByText(SAVED)).toBeTruthy();

  await press('Haftaya');
  expect(await sentInstant(2)).toBe(iso('2027-01-17T09:00:00+03:00'));
  expect(await screen.findByText(SAVED)).toBeTruthy();
});

test('[add-article-reminders#2.2] the chosen day is sent and shown again after reopening', async () => {
  clock('Pacific/Kiritimati', '2027-01-10T15:00:00+14:00');
  signedIn();
  await openReminderPanel();

  await setDay('2027-01-20');

  expect(await sentInstant()).toBe(iso('2027-01-20T09:00:00+14:00'));
  expect(await screen.findByText(SAVED)).toBeTruthy();
  await waitFor(() => expect(deleteButton()).not.toBeNull());

  cleanup();
  await openReminderPanel();
  // UTC günü bir öncekidir; alan yerel günü gösterir.
  await waitFor(() => expect(dateField()!.value).toBe('2027-01-20'));
  expect(deleteButton()).not.toBeNull();
});

test.each([
  ['an empty field', ''],
  ['today, before 09:00', '2027-01-10'],
  ['a past day', '2027-01-09'],
])('[add-article-reminders#2.2] %s sends nothing and warns', async (_, day) => {
  clock('Europe/Istanbul', '2027-01-10T07:00:00+03:00');
  signedIn();
  await openReminderPanel();

  await setDay(day);

  expect(await screen.findByText(INVALID_DAY)).toBeTruthy();
  await settle();
  expect(callsTo(PUT)).toHaveLength(0);
  expect(screen.queryByText(SAVED)).toBeNull();
});

// --- 2.5: ay ve yıl sonu, yaz saati geçişi, üst sınır -------------------------------------------

test.each([
  {
    name: 'at the end of a month',
    zone: 'Europe/Istanbul',
    now: '2027-01-31T10:00:00+03:00',
    tomorrow: '2027-02-01T09:00:00+03:00',
    week: '2027-02-07T09:00:00+03:00',
  },
  {
    name: 'at the end of a year',
    zone: 'Europe/Istanbul',
    now: '2026-12-31T23:30:00+03:00',
    tomorrow: '2027-01-01T09:00:00+03:00',
    week: '2027-01-07T09:00:00+03:00',
  },
  {
    name: 'just after local midnight, while UTC is a day behind',
    zone: 'Europe/Istanbul',
    now: '2027-01-01T00:30:00+03:00',
    tomorrow: '2027-01-02T09:00:00+03:00',
    week: '2027-01-08T09:00:00+03:00',
  },
  {
    name: 'before a leap day',
    zone: 'Europe/Istanbul',
    now: '2028-02-28T10:00:00+03:00',
    tomorrow: '2028-02-29T09:00:00+03:00',
    week: '2028-03-06T09:00:00+03:00',
  },
  {
    name: 'before the 23 hour day',
    zone: 'America/New_York',
    now: '2027-03-13T23:30:00-05:00',
    tomorrow: '2027-03-14T09:00:00-04:00',
    week: '2027-03-20T09:00:00-04:00',
  },
  {
    name: 'on the 25 hour day',
    zone: 'America/New_York',
    now: '2027-11-07T00:30:00-04:00',
    tomorrow: '2027-11-08T09:00:00-05:00',
    week: '2027-11-14T09:00:00-05:00',
  },
])(
  '[add-article-reminders#2.5] Yarın and Haftaya count calendar days $name',
  async ({ zone, now, tomorrow, week }) => {
    clock(zone, now);
    signedIn();
    await openReminderPanel();

    await press('Yarın');
    expect(await sentInstant(1)).toBe(iso(tomorrow));

    await press('Haftaya');
    expect(await sentInstant(2)).toBe(iso(week));
  },
);

test.each([
  {
    now: '2027-01-10T12:00:00+03:00',
    last: '2028-01-10',
    beyond: '2028-01-11',
  },
  // Arada 29 Şubat vardır: sınır takvim yılı değil 365 gündür.
  {
    now: '2027-03-01T12:00:00+03:00',
    last: '2028-02-29',
    beyond: '2028-03-01',
  },
])(
  '[add-article-reminders#2.5] $last is accepted and $beyond is refused',
  async ({ now, last, beyond }) => {
    clock('Europe/Istanbul', now);
    signedIn();
    await openReminderPanel();

    await setDay(beyond);
    expect(await screen.findByText(INVALID_DAY)).toBeTruthy();
    await settle();
    expect(callsTo(PUT)).toHaveLength(0);

    await setDay(last);
    expect(await sentInstant()).toBe(iso(`${last}T09:00:00+03:00`));
  },
);

// --- 2.3: Hatırlatmalarım sayfası ---------------------------------------------------------------

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.reminder-item'));

function twoReminders() {
  // Harita sırası bilerek terstir: sıra API'nindir.
  reminders.set('far', reminder('far', 'Uzak yazı', '2027-01-20T06:00:00.000Z'));
  reminders.set('near', reminder('near', 'Yakın yazı', '2027-01-12T06:00:00.000Z'));
}

test('[add-article-reminders#2.3] Okuma Listesi links to Hatırlatmalarım', async () => {
  twoReminders();
  signedIn();
  await renderApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Hatırlatmalarım' });
  expect(link.getAttribute('href')).toBe('/reminders');
  expect(link.closest('.reading-list-page')).not.toBeNull();

  fireEvent.click(link);

  await waitFor(() => expect(items()).toHaveLength(2));
  expect(address).toBe('/reminders');
});

test('[add-article-reminders#2.3] each item has the article link, the day and Sil', async () => {
  vi.stubEnv('TZ', 'Europe/Istanbul');
  twoReminders();
  signedIn();
  await renderApp('/reminders');

  await waitFor(() => expect(items()).toHaveLength(2));
  const expected = [
    { slug: 'near', title: 'Yakın yazı', day: /12 Ocak 2027|12\.01\.2027/ },
    { slug: 'far', title: 'Uzak yazı', day: /20 Ocak 2027|20\.01\.2027/ },
  ];
  items().forEach((item, index) => {
    const { slug, title, day } = expected[index];
    const link = within(item).getByRole('link', { name: title });
    expect(link.getAttribute('href')).toBe(`/article/${slug}`);
    expect(item.textContent).toMatch(day);
    expect(within(item).getByRole('button', { name: 'Sil' })).toBeTruthy();
  });
  expect(callsTo(LIST).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-reminders#2.3] Sil removes only that reminder', async () => {
  twoReminders();
  signedIn();
  await renderApp('/reminders');
  await waitFor(() => expect(items()).toHaveLength(2));

  fireEvent.click(within(items()[0]).getByRole('button', { name: 'Sil' }));

  await waitFor(() => expect(items()).toHaveLength(1));
  expect(items()[0].textContent).toContain('Uzak yazı');
  expect(callsTo('DELETE /api/articles/near/reminder')).toHaveLength(1);
  expect([...reminders.keys()]).toEqual(['far']);
});

test('[add-article-reminders#2.3] 20 reminders are shown per page', async () => {
  for (let number = 1; number <= 21; number += 1) {
    const day = String(number).padStart(2, '0');
    reminders.set(
      `yazi-${day}`,
      reminder(`yazi-${day}`, `Yazı ${day}`, `2027-01-${day}T06:00:00.000Z`),
    );
  }
  signedIn();
  await renderApp('/reminders');
  await waitFor(() => expect(items()).toHaveLength(20));

  const second = within(document.querySelector<HTMLElement>('.pagination')!).getByRole('link', {
    name: '2',
  });
  fireEvent.click(second);

  await waitFor(() => expect(items()).toHaveLength(1));
  expect(items()[0].textContent).toContain('Yazı 21');
  const { query } = callsTo(LIST).at(-1)!;
  expect([query.get('limit'), query.get('offset')]).toEqual(['20', '20']);
});

test('[add-article-reminders#2.3] without reminders the empty message is shown', async () => {
  signedIn();
  await renderApp('/reminders');

  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());
  expect(items()).toHaveLength(0);
});

test('[add-article-reminders#2.3] a visitor is sent to the login page', async () => {
  await renderApp('/reminders');

  await waitFor(() => expect(address).toBe('/login'));
  expect(callsTo(LIST)).toHaveLength(0);
});

// --- 2.4: bildirim ------------------------------------------------------------------------------

test('[add-article-reminders#2.4] a reminder notification leads to the article', async () => {
  const notification = {
    id: 1,
    type: 'reminder',
    actor: { username: 'anna', image: null },
    article: { slug: dragon.slug, title: dragon.title },
    createdAt: '2026-12-30T06:00:00.000Z',
    read: false,
  };
  on('GET /api/notifications', () =>
    json(200, { notifications: [notification], notificationsCount: 1, unreadCount: 1 }),
  );
  on('POST /api/notifications/read', noContent);
  signedIn();
  await renderApp('/notifications');

  await waitFor(() => expect(document.querySelector('.notification-item a')).not.toBeNull());
  const link = document.querySelector<HTMLAnchorElement>('.notification-item a')!;
  expect(link.textContent?.trim()).toBe(`Hatırlatma: ${dragon.title}`);
  expect(link.getAttribute('href')).toBe(`/article/${dragon.slug}`);

  fireEvent.click(link);

  await waitFor(() => expect(address).toBe(`/article/${dragon.slug}`));
});
