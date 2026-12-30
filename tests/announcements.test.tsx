// add-follower-announcements unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünürlük ve yerleşim, public/styles.css'in DOM'a uygulanmasıyla
// (./css-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const DESCRIPTION = '24 saatte bir duyuru yazabilirsiniz; silmek bu hakkı geri vermez.';
const DAILY_LIMIT = '24 saatte en fazla bir duyuru yazabilirsiniz';
const BLANK = 'Metin boş bırakılamaz';
const TOO_LONG = 'Metin en fazla 280 karakter olabilir';
const GENERIC = 'İstek tamamlanamadı';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null as string | null,
  image: null as string | null,
  token: 'jake.payload.signature',
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    reply: true,
    mention: true,
    favorite: true,
    article: true,
    announcement: true,
  },
};

type Announcement = { id: number; body: string; createdAt: string };

const announcement = (body: string, id = 7): Announcement => ({
  id,
  body,
  createdAt: '2026-12-25T12:00:00.000Z',
});

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: any;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const failure = (status: number, field: string, message: string) =>
  json(status, { errors: { [field]: [message] } });

let calls: ApiCall[];
// Kullanıcı adı başına sunucudaki son duyuru.
let latest: Map<string, Announcement>;
// Oturum sahibi son 24 saatte duyuru yayımladıysa true.
let limitReached: boolean;
// Verilirse `DELETE` cevabını bu belirler.
let deleteAnswer: (() => Response) | null;
// Verilirse duyuru yazma ve silme cevapları testin çağıracağı ana kadar bekler.
let holding: boolean;
let held: (() => void)[];
let notifications: unknown[];

function answer(call: ApiCall): Response {
  const { method, path, query, body } = call;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/tags/muted') return json(200, { tags: [] });
  if (path === '/api/user') return json(200, { user: jake });
  if (path === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (path === '/api/notifications') {
    return json(200, {
      notifications,
      notificationsCount: notifications.length,
      unreadCount: notifications.length,
    });
  }
  if (path === '/api/notifications/read') return json(200, { unreadCount: 0 });

  const profile = /^\/api\/profiles\/([^/]+)(\/article-years)?$/.exec(path);
  if (profile) {
    if (profile[2]) return json(200, { years: [] });
    return json(200, {
      profile: {
        username: decodeURIComponent(profile[1]),
        bio: null,
        image: null,
        following: false,
        followersCount: 1,
        blocking: false,
      },
    });
  }

  if (method === 'GET' && path === '/api/announcements/latest') {
    return json(200, { announcement: latest.get(query.get('author') ?? '') ?? null });
  }
  // API gibi: kenar boşluklarını atar, doğrular ve günlük sınırı uygular.
  if (method === 'POST' && path === '/api/announcements') {
    const text = String(body?.announcement?.body ?? '').trim();
    if (!text) return failure(422, 'body', "can't be blank");
    if (text.length > 280) {
      return failure(422, 'body', 'is too long (maximum is 280 characters)');
    }
    if (limitReached) return failure(422, 'announcement', 'daily limit reached');
    limitReached = true;
    const created = announcement(text, 8);
    latest.set(jake.username, created);
    return json(201, { announcement: created });
  }
  const single = /^\/api\/announcements\/(\d+)$/.exec(path);
  if (method === 'DELETE' && single) {
    if (deleteAnswer) return deleteAnswer();
    if (latest.get(jake.username)?.id !== Number(single[1])) {
      return failure(404, 'announcement', 'not found');
    }
    latest.delete(jake.username);
    return new Response(null, { status: 204 });
  }
  return failure(404, 'resource', 'not found');
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const writes = call.method !== 'GET' && call.path.startsWith('/api/announcements');
  if (writes && holding) {
    return new Promise<Response>((resolve) => held.push(() => resolve(answer(call))));
  }
  return answer(call);
}

beforeEach(() => {
  calls = [];
  latest = new Map();
  limitReached = false;
  deleteAnswer = null;
  holding = false;
  held = [];
  notifications = [];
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

const signIn = () => localStorage.setItem('jwtToken', jake.token);

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const latestCalls = () => calls.filter((call) => call.path === '/api/announcements/latest');
const posts = () =>
  calls.filter((call) => call.method === 'POST' && call.path === '/api/announcements');
const deletes = () =>
  calls.filter((call) => call.method === 'DELETE' && call.path.startsWith('/api/announcements/'));

const section = () => document.querySelector<HTMLElement>('.profile-page .announcement');
const textarea = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[name="announcement"]');
const publishButton = () =>
  screen.getByRole('button', { name: 'Duyuru Yayımla' }) as HTMLButtonElement;
const deleteButton = () =>
  screen.getByRole('button', { name: 'Duyuruyu Sil' }) as HTMLButtonElement;
const queryDeleteButton = () => screen.queryByRole('button', { name: 'Duyuruyu Sil' });

const errorTexts = () =>
  Array.from(document.querySelectorAll('.profile-page .error-messages li'), (item) =>
    item.textContent?.trim(),
  );

async function shownSection() {
  await waitFor(() => expect(section()).not.toBeNull());
  return section()!;
}

async function openOwnProfile() {
  signIn();
  await openApp('/profile/jake');
  await waitFor(() => expect(textarea()).not.toBeNull());
  await waitFor(() => expect(latestCalls().length).toBeGreaterThan(0));
  await settle();
}

function publish(text: string) {
  fireEvent.change(textarea()!, { target: { value: text } });
  fireEvent.click(publishButton());
}

// `.announcement` içinde metni doğrudan taşıyan öğe.
function holder(text: string) {
  const root = section()!;
  const found = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))].find((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(text),
    ),
  );
  expect(found, `"${text}" metnini taşıyan öğe`).toBeDefined();
  return found!;
}

// Öğenin ekranda görünen metni: gizli (display:none, visibility:hidden, hidden) öğelerdekiler sayılmaz.
function shownText(element: Element | null): string {
  if (!element) return '';
  const styles = computedStyles();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (styles.displayed(node.parentElement!)) text += node.textContent;
  }
  return text;
}

const shownErrorTexts = () =>
  Array.from(document.querySelectorAll('.profile-page .error-messages li'), (item) =>
    shownText(item).trim(),
  );

function inherited(
  styles: ReturnType<typeof computedStyles>,
  element: Element,
  ...properties: string[]
) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

// Ekranda görünen satırlar: korunmayan boşluklar tek boşluk olur, `<br>` ve bloklar satır açar.
function renderedLines(styles: ReturnType<typeof computedStyles>, element: Element): string {
  return Array.from(element.childNodes, (node) => {
    if (node instanceof Element) {
      if (node.tagName === 'BR') return '\n';
      const inner = renderedLines(styles, node);
      return node.matches('p, div, li') ? `\n${inner}\n` : inner;
    }
    const text = node.textContent ?? '';
    const space = inherited(styles, element, 'white-space') ?? 'normal';
    return /^(pre|pre-wrap|pre-line|break-spaces)\b/.test(space) ? text : text.replace(/\s+/g, ' ');
  }).join('');
}

// --- 2.1: profilde son duyuru ---

test('[add-follower-announcements#2.1] a visitor sees the latest announcement with its date', async () => {
  latest.set('anna', announcement('Bu hafta yazı yok'));

  await openApp('/profile/anna');
  const element = await shownSection();

  expect(shownText(element)).toContain('Bu hafta yazı yok');
  expect(shownText(element)).toMatch(/25 Aralık 2026|25\.12\.2026/);
  expect(textarea()).toBeNull();
  expect(screen.queryByRole('button', { name: 'Duyuru Yayımla' })).toBeNull();
  expect(queryDeleteButton()).toBeNull();
});

test('[add-follower-announcements#2.1] a signed-in reader asks with the token and cannot write', async () => {
  latest.set('anna k&b', announcement('Merhaba'));
  signIn();

  await openApp(`/profile/${encodeURIComponent('anna k&b')}`);
  const element = await shownSection();
  // Oturum yüklendikten sonraki okuma token taşır; engellenen okur duyuruyu böyle görmez.
  await waitFor(() =>
    expect(latestCalls().at(-1)?.headers.get('Authorization')).toBe(`Token ${jake.token}`),
  );
  await settle();

  expect(shownText(element)).toContain('Merhaba');
  expect(latestCalls().at(-1)!.query.get('author')).toBe('anna k&b');
  expect(textarea()).toBeNull();
  expect(queryDeleteButton()).toBeNull();
});

test('[add-follower-announcements#2.1] a profile without an announcement has no section', async () => {
  await openApp('/profile/anna');

  await waitFor(() => expect(latestCalls().length).toBeGreaterThan(0));
  await settle();

  expect(document.querySelector('.profile-page .user-info')).not.toBeNull();
  expect(section()).toBeNull();
});

test('[add-follower-announcements#2.1] the body is shown as plain text', async () => {
  const body = '<b>ara</b> **kalın** https://example.com @jake';
  latest.set('anna', announcement(body));

  await openApp('/profile/anna');
  const element = await shownSection();

  expect(shownText(element)).toContain(body);
  expect(element.querySelector('b, strong, a[href^="http"], a[href="/profile/jake"]')).toBeNull();
});

test('[add-follower-announcements#2.1] line breaks are preserved', async () => {
  latest.set('anna', announcement('Bu hafta yazı yok\nHaftaya görüşürüz'));

  await openApp('/profile/anna');
  const element = await shownSection();

  expect(shownText(element)).toContain('Bu hafta yazı yok');
  expect(shownText(element)).toContain('Haftaya görüşürüz');
  expect(renderedLines(computedStyles(1024), element)).toMatch(
    /Bu hafta yazı yok[ \t]*\n\s*Haftaya görüşürüz/,
  );
});

test('[add-follower-announcements#2.1] a long word wraps on a 360 px screen', async () => {
  const long = 'x'.repeat(280);
  latest.set('anna', announcement(long));

  await openApp('/profile/anna');
  const element = await shownSection();

  const styles = computedStyles(360);
  const text = holder(long);
  expect(
    /anywhere|break-word/.test(inherited(styles, text, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(styles, text, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(styles, text, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  for (const part of [element, ...Array.from(element.querySelectorAll('*'))]) {
    expect(styles.fixedWidth(part, 'width'), part.outerHTML).toBeLessThanOrEqual(328);
    expect(styles.fixedWidth(part, 'min-width'), part.outerHTML).toBeLessThanOrEqual(328);
  }
});

test.each(['light', 'dark'])(
  '[add-follower-announcements#2.1] the announcement is readable in the %s theme',
  async (theme) => {
    latest.set('anna', announcement('Bu hafta yazı yok'));

    await openApp('/profile/anna');
    await shownSection();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(1024);
    const text = holder('Bu hafta yazı yok');
    expect(contrast(styles.color(text), styles.visibleBackground(text))).toBeGreaterThanOrEqual(4.5);
  },
);

// --- 2.2: kendi profilinde yayımlama ve silme ---

test('[add-follower-announcements#2.2] the own profile has the field, the button and the description', async () => {
  await openOwnProfile();

  expect(computedStyles().displayed(textarea()!)).toBe(true);
  expect(computedStyles().displayed(publishButton())).toBe(true);
  expect(computedStyles().displayed(screen.getByText(DESCRIPTION))).toBe(true);
  expect(section()).toBeNull();
});

test('[add-follower-announcements#2.2] publishing shows the announcement and empties the field', async () => {
  await openOwnProfile();

  publish('Bu hafta yazı yok');

  await waitFor(() => expect(shownText(section())).toContain('Bu hafta yazı yok'));
  expect(textarea()!.value).toBe('');
  expect(posts()).toHaveLength(1);
  expect(posts()[0].body.announcement.body.trim()).toBe('Bu hafta yazı yok');
  expect(posts()[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(posts()[0].headers.get('Content-Type')).toBe('application/json');
  expect(computedStyles().displayed(deleteButton())).toBe(true);
  expect(computedStyles().displayed(screen.getByText(DESCRIPTION))).toBe(true);
});

test('[add-follower-announcements#2.2] deleting removes the announcement', async () => {
  latest.set('jake', announcement('Eski haber', 41));
  await openOwnProfile();
  await shownSection();

  fireEvent.click(deleteButton());

  await waitFor(() => expect(section()).toBeNull());
  expect(deletes().map((call) => call.path)).toEqual(['/api/announcements/41']);
  expect(deletes()[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(textarea()).not.toBeNull();
});

test('[add-follower-announcements#2.2] a just published announcement can be deleted', async () => {
  await openOwnProfile();
  publish('Yeni haber');
  await shownSection();
  await waitFor(() => expect(deleteButton().disabled).toBe(false));

  fireEvent.click(deleteButton());

  await waitFor(() => expect(section()).toBeNull());
  expect(deletes().map((call) => call.path)).toEqual(['/api/announcements/8']);
});

test('[add-follower-announcements#2.2] the buttons are disabled while publishing', async () => {
  latest.set('jake', announcement('Eski haber'));
  await openOwnProfile();
  await shownSection();
  holding = true;

  publish('Yeni haber');

  await waitFor(() => expect(held).toHaveLength(1));
  expect(publishButton().disabled).toBe(true);
  expect(deleteButton().disabled).toBe(true);

  await act(async () => held[0]());

  await waitFor(() => expect(shownText(section())).toContain('Yeni haber'));
  await waitFor(() => expect(publishButton().disabled).toBe(false));
  expect(deleteButton().disabled).toBe(false);
});

test('[add-follower-announcements#2.2] the buttons are disabled while deleting', async () => {
  latest.set('jake', announcement('Eski haber'));
  await openOwnProfile();
  await shownSection();
  holding = true;

  fireEvent.click(deleteButton());

  await waitFor(() => expect(held).toHaveLength(1));
  expect(deleteButton().disabled).toBe(true);
  expect(publishButton().disabled).toBe(true);

  await act(async () => held[0]());

  await waitFor(() => expect(section()).toBeNull());
  await waitFor(() => expect(publishButton().disabled).toBe(false));
});

test('[add-follower-announcements#2.2] deleting an already deleted announcement removes the section', async () => {
  latest.set('jake', announcement('Eski haber'));
  await openOwnProfile();
  await shownSection();
  // Duyuru başka bir sekmede silinmiştir.
  latest.delete('jake');

  fireEvent.click(deleteButton());

  await waitFor(() => expect(section()).toBeNull());
  expect(deletes()).toHaveLength(1);
  expect(errorTexts()).not.toContain(GENERIC);
});

// --- 2.3: hata cümleleri ---

test('[add-follower-announcements#2.3] the daily limit and length errors are shown and the text is kept', async () => {
  limitReached = true;
  await openOwnProfile();

  publish('ikinci');

  await waitFor(() => expect(shownErrorTexts()).toContain(DAILY_LIMIT));
  expect(textarea()!.value).toBe('ikinci');
  await waitFor(() => expect(publishButton().disabled).toBe(false));

  const long = 'a'.repeat(281);
  publish(long);

  await waitFor(() => expect(shownErrorTexts()).toContain(TOO_LONG));
  expect(textarea()!.value).toBe(long);
  expect(section()).toBeNull();
});

test('[add-follower-announcements#2.3] a blank body shows its sentence and keeps the text', async () => {
  await openOwnProfile();

  publish('   ');

  await waitFor(() => expect(shownErrorTexts()).toContain(BLANK));
  expect(textarea()!.value).toBe('   ');
  expect(section()).toBeNull();
});

test('[add-follower-announcements#2.3] a forbidden delete shows a Turkish sentence and keeps the section', async () => {
  latest.set('jake', announcement('Eski haber'));
  deleteAnswer = () => failure(403, 'announcement', 'forbidden');
  await openOwnProfile();
  await shownSection();

  fireEvent.click(deleteButton());

  await waitFor(() => expect(errorTexts()).toHaveLength(1));
  expect(shownErrorTexts()[0]).not.toBe('');
  expect(errorTexts()[0]).not.toBe(GENERIC);
  expect(errorTexts()[0]).not.toMatch(/forbidden/i);
  expect(shownText(section())).toContain('Eski haber');
});

// --- 2.4: bildirimler sayfası (ayar kutusu notification-preferences.test.tsx içindedir) ---

test('[add-follower-announcements#2.4] an announcement notification shows the text and leads to the profile', async () => {
  notifications = [
    {
      id: 1,
      type: 'announcement',
      actor: { username: 'anna', image: null },
      article: null,
      announcement: { body: 'Bu hafta <b>yazı</b> yok' },
      createdAt: '2026-12-25T12:00:00.000Z',
      read: false,
    },
  ];
  signIn();
  await openApp('/notifications');
  await waitFor(() => expect(document.querySelector('.notification-item')).not.toBeNull());

  const link = document.querySelector('.notification-item a')!;
  expect(shownText(link).replace(/\s+/g, ' ').trim()).toBe(
    'anna bir duyuru yayımladı: Bu hafta <b>yazı</b> yok',
  );
  expect(link.querySelector('b')).toBeNull();
  expect(link.getAttribute('href')).toBe('/profile/anna');

  fireEvent.click(link);

  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/profile/anna'));
});
