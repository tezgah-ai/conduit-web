// add-notification-preferences unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Yerleşim, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

const LABELS = {
  follow: 'Yeni takipçi',
  comment: 'Makalelerime yorum',
  reply: 'Yorumlarıma cevap',
  mention: 'Yorumda benden bahsedilmesi',
  favorite: 'Makalelerimin favorilenmesi',
  article: 'Takip ettiklerimden yeni makale',
  announcement: 'Takip ettiklerimden duyuru',
  recommendation: 'Takip ettiklerimden yazı önerisi',
  goal: 'Haftalık okuma hedefine ulaşınca',
} as const;

type Type = keyof typeof LABELS;

const TYPES = Object.keys(LABELS) as Type[];

const ALL_ON: Record<Type, boolean> = {
  follow: true,
  comment: true,
  reply: true,
  mention: true,
  favorite: true,
  article: true,
  announcement: true,
  recommendation: true,
  goal: true,
};

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm' as string | null,
  image: null as string | null,
  token: 'jake.payload.signature',
  hideCovers: false,
  notificationPreferences: ALL_ON,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// Sunucudaki hesap.
let account: typeof jake;
// `PUT /api/user` isteklerinin `user` nesneleri ve `Authorization` başlıkları.
let puts: Record<string, any>[];
let authorizations: (string | null)[];
// Verilirse `PUT /api/user` cevabını bu belirler; sunucudaki hesap değişmez.
let failure: (() => Response | Promise<Response>) | null;
// true ise `PUT /api/user` cevapları testin çağıracağı ana kadar bekler.
let holding: boolean;
let held: (() => void)[];

// API gibi yalnızca gönderilen alanları ve türleri değiştirir.
function save(changes: Record<string, any>) {
  const { password: _password, notificationPreferences, ...fields } = changes;
  account = {
    ...account,
    ...fields,
    notificationPreferences: { ...account.notificationPreferences, ...notificationPreferences },
  };
  account.bio = account.bio || null;
  account.image = account.image || null;
  return json(200, { user: account });
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const path = url.pathname;

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/tags/muted') return json(200, { tags: [] });
  if (path === '/api/user/muted-authors') return json(200, { authors: [] });
  if (path === '/api/user' && method === 'PUT') {
    const changes = JSON.parse(String(init?.body)).user;
    puts.push(changes);
    authorizations.push(new Headers(init?.headers).get('Authorization'));
    const answer = failure ? failure() : save(changes);
    if (!holding) return answer;
    return new Promise<Response>((resolve) => held.push(() => resolve(answer)));
  }
  if (path === '/api/user') return json(200, { user: account });
  if (path === '/api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (path === '/api/user/deleted-articles') {
    return json(200, { articles: [], articlesCount: 0 });
  }
  if (path === '/api/articles' || path === '/api/articles/feed') {
    return json(200, { articles: [], articlesCount: 0 });
  }
  return json(404, { errors: { resource: ['not found'] } });
}

beforeEach(() => {
  account = { ...jake };
  puts = [];
  authorizations = [];
  failure = null;
  holding = false;
  held = [];
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

const find = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const field = (name: string) => find(`[name="${name}"]`) as HTMLInputElement;

const box = (type: Type) =>
  screen.getByRole('checkbox', { name: LABELS[type] }) as HTMLInputElement;

const checked = () => Object.fromEntries(TYPES.map((type) => [type, box(type).checked]));

async function openSettings(preferences: Partial<Record<Type, boolean>> = {}) {
  account = { ...account, notificationPreferences: { ...ALL_ON, ...preferences } };
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(field('username').value).toBe('jake'));
}

const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

// İstek gönderilmiş, cevabı işlenmiş ve kutu yeniden kullanılabilir olmuştur.
async function settled(type: Type, count = 1) {
  await waitFor(() => expect(puts).toHaveLength(count));
  await tick();
  await waitFor(() => expect(box(type).disabled).toBe(false));
}

const headings = () => Array.from(document.querySelectorAll('.settings-page h2'));

const follows = (before: Node, after: Node) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

// Öğe `Bildirimler` başlığından sonra ve `Verileriniz` başlığından önce gelir.
function expectInNotifications(element: Element | null | undefined) {
  expect(element, '"Bildirimler" bölümündeki öğe').toBeTruthy();
  const heading = (name: string) => {
    const found = headings().find((h2) => h2.textContent?.trim() === name);
    expect(found, `"${name}" başlığı`).toBeDefined();
    return found!;
  };
  expect(follows(heading('Bildirimler'), element!)).toBe(true);
  expect(follows(element!, heading('Verileriniz'))).toBe(true);
}

const errorLists = () => Array.from(document.querySelectorAll('.settings-page .error-messages'));

// --- 2.1: bölüm ve kutular ---

test('[add-notification-preferences#2.1] the Bildirimler section follows Profil with its description', async () => {
  await openSettings();

  expect(headings().map((heading) => heading.textContent?.trim())).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
  expectInNotifications(screen.getByText('Kapattığınız türden yeni bildirim gelmez.'));
  expect(follows(screen.getByRole('button', { name: 'Ayarları Kaydet' }), headings()[1])).toBe(true);
});

test('[add-notification-preferences#2.1] the section has nine named checkboxes in order', async () => {
  await openSettings();

  const boxes = TYPES.map((type) => box(type));
  expect(boxes.map((element) => element.getAttribute('name'))).toEqual(
    TYPES.map((type) => `notify-${type}`),
  );
  for (const element of boxes) {
    expect(element.type).toBe('checkbox');
    expectInNotifications(element);
  }
  boxes.slice(1).forEach((element, index) => {
    expect(follows(boxes[index], element)).toBe(true);
  });
});

test.each([
  { follow: false, reply: false, favorite: false },
  { comment: false, mention: false, article: false },
  { announcement: false },
  { goal: false },
])(
  '[add-notification-preferences#2.1] the checkboxes open with the account values %o',
  async (preferences) => {
    await openSettings(preferences);

    expect(checked()).toEqual({ ...ALL_ON, ...preferences });
  },
);

test('[add-article-recommendations#2.5] the recommendation checkbox follows the account and saves only its type', async () => {
  await openSettings({ recommendation: false });
  expectInNotifications(box('recommendation'));
  expect(box('recommendation').getAttribute('name')).toBe('notify-recommendation');
  expect(box('recommendation').checked).toBe(false);
  expect(follows(box('announcement'), box('recommendation'))).toBe(true);

  fireEvent.click(box('recommendation'));
  await settled('recommendation');

  expect(puts).toEqual([{ notificationPreferences: { recommendation: true } }]);
  expect(box('recommendation').checked).toBe(true);
});

test('[add-reading-goal-notification#2.3] the goal checkbox is the last one, follows the account and saves only its type', async () => {
  await openSettings({ goal: false });
  expectInNotifications(box('goal'));
  expect(box('goal').getAttribute('name')).toBe('notify-goal');
  expect(box('goal').checked).toBe(false);
  const boxes = Array.from(document.querySelectorAll('.settings-page input[name^="notify-"]'));
  expect(boxes).toHaveLength(9);
  expect(boxes[8]).toBe(box('goal'));

  fireEvent.click(box('goal'));
  await settled('goal');

  expect(puts).toEqual([{ notificationPreferences: { goal: true } }]);
  expect(box('goal').checked).toBe(true);
});

// --- 2.2: anında kayıt ---

test.each(TYPES)(
  '[add-notification-preferences#2.2] unchecking %s saves only that type at once',
  async (type) => {
    await openSettings();

    fireEvent.click(box(type));
    await settled(type);

    expect(puts).toEqual([{ notificationPreferences: { [type]: false } }]);
    expect(authorizations).toEqual([`Token ${jake.token}`]);
    expect(checked()).toEqual({ ...ALL_ON, [type]: false });
    expect(errorLists()).toHaveLength(0);
  },
);

test('[add-notification-preferences#2.2] checking a closed type saves true', async () => {
  await openSettings({ reply: false });

  fireEvent.click(box('reply'));
  await settled('reply');

  expect(puts).toEqual([{ notificationPreferences: { reply: true } }]);
  expect(box('reply').checked).toBe(true);
});

test('[add-notification-preferences#2.2] the checkbox is disabled while its request is pending', async () => {
  holding = true;
  await openSettings();

  fireEvent.click(box('follow'));

  await waitFor(() => expect(held).toHaveLength(1));
  expect(box('follow').disabled).toBe(true);

  await act(async () => held[0]());

  await waitFor(() => expect(box('follow').disabled).toBe(false));
  expect(box('follow').checked).toBe(false);
});

test('[add-notification-preferences#2.2] a late answer does not undo another saved type', async () => {
  holding = true;
  await openSettings();

  fireEvent.click(box('follow'));
  await waitFor(() => expect(held).toHaveLength(1));
  // İstek sürerken öteki kutular kapalıysa ikinci değişiklik ilk cevaptan sonra yapılır.
  if (box('comment').disabled) {
    await act(async () => held[0]());
    await waitFor(() => expect(box('comment').disabled).toBe(false));
    fireEvent.click(box('comment'));
    await waitFor(() => expect(held).toHaveLength(2));
    await act(async () => held[1]());
  } else {
    fireEvent.click(box('comment'));
    await waitFor(() => expect(held).toHaveLength(2));
    // İlk isteğin cevabı (`comment` henüz açık) en son gelir.
    await act(async () => held[1]());
    await act(async () => held[0]());
  }
  await tick();

  expect(checked()).toEqual({ ...ALL_ON, follow: false, comment: false });
});

test('[add-notification-preferences#2.2] the saved value is shown when the page is opened again', async () => {
  await openSettings();
  fireEvent.click(box('favorite'));
  await settled('favorite');

  fireEvent.click(find('nav.navbar a[href="/"]'));
  await waitFor(() => expect(document.querySelector('.settings-page')).toBeNull());
  fireEvent.click(find('nav.navbar a[href="/settings"]'));
  await waitFor(() => expect(field('username').value).toBe('jake'));

  expect(checked()).toEqual({ ...ALL_ON, favorite: false });
});

// --- 2.2: hata ---

test.each([
  ['a 500 answer', () => new Response('boom', { status: 500 })],
  ['a network error', () => Promise.reject(new TypeError('network error'))],
])(
  '[add-notification-preferences#2.2] after %s the checkbox returns and the section shows the error',
  async (_name, answer) => {
    failure = answer;
    await openSettings();

    fireEvent.click(box('follow'));

    await waitFor(() => expect(errorLists()).toHaveLength(1));
    expectInNotifications(errorLists()[0]);
    expect(errorLists()[0].textContent).toContain('İstek tamamlanamadı');
    await waitFor(() => expect(box('follow').disabled).toBe(false));
    expect(box('follow').checked).toBe(true);
  },
);

test('[add-notification-preferences#2.2] a failed save of a closed type leaves it unchecked', async () => {
  failure = () => new Response('boom', { status: 500 });
  await openSettings({ article: false });

  fireEvent.click(box('article'));

  await waitFor(() => expect(errorLists()).toHaveLength(1));
  await waitFor(() => expect(box('article').disabled).toBe(false));
  expect(box('article').checked).toBe(false);
});

// --- 2.3: Profil formu ---

test('[add-notification-preferences#2.3] saving a preference keeps the unsaved profile values', async () => {
  await openSettings();
  const typed = {
    image: 'https://example.com/jake.png',
    username: 'jacob',
    bio: 'Henüz kaydedilmedi',
    email: 'jacob@jake.jake',
    password: 'yeni-sifre-123',
  };
  for (const [name, value] of Object.entries(typed)) {
    fireEvent.change(field(name), { target: { value } });
  }
  fireEvent.click(field('hideCovers'));

  fireEvent.click(box('favorite'));
  await settled('favorite');

  expect(puts).toEqual([{ notificationPreferences: { favorite: false } }]);
  for (const [name, value] of Object.entries(typed)) expect(field(name).value).toBe(value);
  expect(field('hideCovers').checked).toBe(true);
  expect(account.bio).toBe(jake.bio);

  fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));
  await waitFor(() => expect(puts).toHaveLength(2));

  expect(puts[1]).toMatchObject({ ...typed, hideCovers: true });
  expect(puts[1]).not.toHaveProperty('notificationPreferences');
  await tick();
  expect(box('favorite').checked).toBe(false);
});

test.each([false, true])(
  '[add-notification-preferences#2.3] after a preference save the profile form does not overwrite the cover choice of another device (%s)',
  async (hideCovers) => {
    account = { ...account, hideCovers };
    await openSettings();
    // Form açıkken tercih başka bir cihazda değiştirilir; kayıt cevabı yeni değeri taşır.
    account = { ...account, hideCovers: !hideCovers };

    fireEvent.click(box('mention'));
    await settled('mention');
    fireEvent.change(field('bio'), { target: { value: 'yeni' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));
    await waitFor(() => expect(puts).toHaveLength(2));

    expect(puts[1]).not.toHaveProperty('hideCovers');
    expect(puts[1].bio).toBe('yeni');
    expect(account.hideCovers).toBe(!hideCovers);
  },
);

// --- 2.4: 360 px ---

test('[add-notification-preferences#2.4] the section does not overflow a 360 px screen', async () => {
  await openSettings();
  const boxes = TYPES.map((type) => box(type));
  const section = boxes[0].closest('section') ?? find('.settings-page');
  const styles = computedStyles(360);
  // 360 px'ten sayfanın iki yanındaki 16 px'lik boşluk düşülür.
  const available = 328;

  for (const element of [section, ...Array.from(section.querySelectorAll('*'))]) {
    expect(styles.fixedWidth(element, 'width'), element.outerHTML).toBeLessThanOrEqual(available);
    expect(styles.fixedWidth(element, 'min-width'), element.outerHTML).toBeLessThanOrEqual(
      available,
    );
    // Birden çok kutuyu taşıyan öğe onları tek satıra zorlamaz.
    if (boxes.filter((item) => element.contains(item)).length < 2) continue;
    expect(styles.value(element, 'white-space') ?? 'normal').not.toBe('nowrap');
    const row =
      /flex/.test(styles.value(element, 'display') ?? '') &&
      !/column/.test(
        `${styles.value(element, 'flex-direction')} ${styles.value(element, 'flex-flow')}`,
      );
    if (row) {
      expect(
        `${styles.value(element, 'flex-wrap')} ${styles.value(element, 'flex-flow')}`,
      ).toMatch(/(^| )wrap/);
    }
  }
});
