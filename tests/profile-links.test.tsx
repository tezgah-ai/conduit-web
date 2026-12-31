// add-profile-links unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch,
// localStorage, window.__conduit_debug__ ve public/styles.css (`styles-cascade.ts`, `css-cascade.ts`)
// üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Article, Comment, Profile, User } from '../src/api';
import { computedStyles } from './css-cascade';
import { contrast, styleOf, textColor } from './styles-cascade';

type ProfileLink = { name: string; url: string };

type ApiCall = { method: string; path: string; body: string };

type Handler = (call: ApiCall) => Response;

const TOKEN = 'header.payload.signature';

const userWith = (links: ProfileLink[]) => ({
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: null,
  token: TOKEN,
  links,
});

const blog: ProfileLink = { name: 'Blogum', url: 'https://example.com/blog' };
const code: ProfileLink = { name: 'Kodlarım', url: 'http://code.example.org/jake?tab=repos' };
const photos: ProfileLink = { name: 'Fotoğraflar', url: 'https://photos.example.com/jake' };

const numbered = (count: number): ProfileLink[] =>
  Array.from({ length: count }, (_, index) => ({
    name: `Adres ${index + 1}`,
    url: `https://example.com/${index + 1}`,
  }));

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

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : new Response('not found', { status: 404 });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/tags/muted', () => json(200, { tags: [] }));
  on('GET /api/user/muted-authors', () => json(200, { authors: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/user/deleted-articles', () => json(200, { articles: [], articlesCount: 0 }));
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

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const profileBody = (links: ProfileLink[]) => ({
  profile: {
    username: 'jake',
    bio: 'I work at statefarm',
    image: null,
    following: false,
    blocking: false,
    followersCount: 3,
    links,
  },
});

// Sahte API: PUT /api/user gönderilen alanları saklar; kullanıcı ve profil güncel listeyi döner.
function signedIn(links: ProfileLink[]) {
  let current = userWith(links);
  localStorage.setItem('jwtToken', TOKEN);
  on('GET /api/user', () => json(200, { user: current }));
  on('GET /api/profiles/jake', () => json(200, profileBody(current.links)));
  on('PUT /api/user', (call) => {
    const { password: _password, ...changes } = JSON.parse(call.body).user;
    current = { ...current, ...changes };
    return json(200, { user: current });
  });
}

const puts = () => calls.filter((call) => call.method === 'PUT' && call.path === '/api/user');

const sentUser = () => JSON.parse(puts()[puts().length - 1].body).user;

// Alanlar adlarını placeholder ya da label ile alabilir.
const fields = (label: string): HTMLInputElement[] =>
  Array.from(
    new Set<HTMLElement>([
      ...screen.queryAllByPlaceholderText(label),
      ...screen.queryAllByLabelText(label),
    ]),
  )
    .filter((element): element is HTMLInputElement => element instanceof HTMLInputElement)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

const rows = (): ProfileLink[] => {
  const urls = fields('Web adresi');
  return fields('Adres adı').map((name, index) => ({
    name: name.value,
    url: urls[index]?.value,
  }));
};

const buttons = (name: string) => screen.queryAllByRole('button', { name });

const click = (name: string, index = 0) => fireEvent.click(buttons(name)[index]);

const addButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Adres ekle' });

function fillRow(index: number, { name, url }: Partial<ProfileLink>) {
  if (name !== undefined) {
    fireEvent.change(fields('Adres adı')[index], { target: { value: name } });
  }
  if (url !== undefined) {
    fireEvent.change(fields('Web adresi')[index], { target: { value: url } });
  }
}

const save = () => click('Ayarları Kaydet');

async function saveAndWait() {
  const before = puts().length;
  save();
  await waitFor(() => expect(puts()).toHaveLength(before + 1));
}

const usernameField = () => document.querySelector<HTMLInputElement>('input[name="username"]');

async function loadSettings() {
  await openApp('/settings');
  await waitFor(() => expect(usernameField()?.value).toBe('jake'));
}

async function openSettings(links: ProfileLink[] = []) {
  signedIn(links);
  await loadSettings();
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('.error-messages li'), (li) => li.textContent?.trim());

const linkList = () => document.querySelector<HTMLElement>('.profile-page .user-info .profile-links');

const anchors = () => Array.from(linkList()?.querySelectorAll('a') ?? []);

const shownLinks = () =>
  anchors().map((link) => ({ name: link.textContent?.trim(), url: link.getAttribute('href') }));

const profileLoaded = () => screen.findByRole('heading', { level: 4, name: 'jake' });

async function openProfile(links: ProfileLink[]) {
  on('GET /api/profiles/jake', () => json(200, profileBody(links)));
  await openApp('/profile/jake');
  await profileLoaded();
}

// 2.1: API tipleri ve hata cümleleri

test('[add-profile-links#2.1] the user and profile types carry links and author objects do not', async () => {
  // Tip satırları `npm run typecheck` ile denetlenir.
  type HasField<T> = 'links' extends keyof T ? true : false;
  const inUser: HasField<User> = true;
  const inProfile: HasField<Profile> = true;
  const inArticleAuthor: HasField<Article['author']> = false;
  const inCommentAuthor: HasField<Comment['author']> = false;
  expect([inUser, inProfile, inArticleAuthor, inCommentAuthor]).toEqual([true, true, false, false]);

  signedIn([]);
  const { putUser, fetchProfile } = await import('../src/api');

  const saved = await putUser(TOKEN, { links: [blog, code] });
  expect(sentUser()).toEqual({ links: [blog, code] });
  expect(saved.ok && saved.user.links).toEqual([blog, code]);
  const lookup = await fetchProfile('jake', null);
  expect(lookup.status === 'ok' && lookup.profile.links).toEqual([blog, code]);
});

test.each([
  ['links', "can't have more than 5 items", 'En fazla 5 adres eklenebilir'],
  ['linkName', "can't be blank", 'Adres adı boş bırakılamaz'],
  ['linkName', 'is too long (maximum is 50 characters)', 'Adres adı en fazla 50 karakter olabilir'],
  ['linkUrl', "can't be blank", 'Web adresi boş bırakılamaz'],
  ['linkUrl', 'is invalid', 'Web adresi geçersiz'],
  [
    'linkUrl',
    'is too long (maximum is 2000 characters)',
    'Web adresi en fazla 2000 karakter olabilir',
  ],
])('[add-profile-links#2.1] the %s error "%s" is shown in Turkish', async (field, message, text) => {
  on('PUT /api/user', () => json(422, { errors: { [field]: [message] } }));
  const { putUser } = await import('../src/api');

  expect(await putUser(TOKEN, { bio: 'yeni' })).toEqual({ ok: false, errors: [text] });
});

// 2.2: ayarlar formu

test('[add-profile-links#2.2] the link rows are in the Profil section before the save button', async () => {
  await openSettings([blog]);

  const section = addButton().closest('.settings-section');
  expect(section?.querySelector('h2')?.textContent).toBe('Profil');
  const saveButton = screen.getByRole('button', { name: 'Ayarları Kaydet' });
  for (const element of [...fields('Adres adı'), ...fields('Web adresi'), addButton()]) {
    expect(section?.contains(element)).toBe(true);
    expect(
      element.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
  const headings = Array.from(document.querySelectorAll('.settings-section h2'), (h) =>
    h.textContent?.trim(),
  );
  expect(headings).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
});

test('[add-profile-links#2.2] the saved links open as rows with their buttons', async () => {
  await openSettings([blog, code]);

  expect(rows()).toEqual([blog, code]);
  expect(buttons('Yukarı taşı')).toHaveLength(2);
  expect(buttons('Aşağı taşı')).toHaveLength(2);
  expect(buttons('Adresi sil')).toHaveLength(2);
});

test('[add-profile-links#2.2] added rows are saved in the entered order and shown after a reload', async () => {
  await openSettings();
  expect(rows()).toEqual([]);

  click('Adres ekle');
  fillRow(0, code);
  click('Adres ekle');
  fillRow(1, blog);
  expect(puts()).toHaveLength(0);
  await saveAndWait();

  expect(sentUser().links).toEqual([code, blog]);
  await loadSettings();
  expect(rows()).toEqual([code, blog]);
});

test.each([
  { button: 'Yukarı taşı', index: 1, expected: [code, blog, photos] },
  { button: 'Aşağı taşı', index: 1, expected: [blog, photos, code] },
])(
  '[add-profile-links#2.2] "$button" moves the row and the new order is saved',
  async ({ button, index, expected }) => {
    await openSettings([blog, code, photos]);

    click(button, index);

    expect(rows()).toEqual(expected);
    expect(puts()).toHaveLength(0);
    await saveAndWait();
    expect(sentUser().links).toEqual(expected);
  },
);

test('[add-profile-links#2.2] deleting a row removes that link and deleting all sends an empty list', async () => {
  await openSettings([blog, code]);

  click('Adresi sil', 0);
  expect(rows()).toEqual([code]);
  expect(puts()).toHaveLength(0);
  await saveAndWait();
  expect(sentUser().links).toEqual([code]);

  // Kayıt cevabının formu yenilemesiyle yarışmamak için sayfa yeniden açılır.
  await loadSettings();
  expect(rows()).toEqual([code]);
  click('Adresi sil', 0);
  await saveAndWait();
  expect(sentUser().links).toEqual([]);
});

test('[add-profile-links#2.2] links are not sent unless the list was changed', async () => {
  await openSettings([blog, code]);
  expect(rows()).toEqual([blog, code]);

  fireEvent.change(document.querySelector('textarea[name="bio"]')!, {
    target: { value: 'yeni' },
  });
  await saveAndWait();

  expect(sentUser().bio).toBe('yeni');
  expect(sentUser()).not.toHaveProperty('links');
});

test('[add-profile-links#2.2] a row with both fields empty is not sent', async () => {
  await openSettings([blog]);

  click('Adres ekle');
  click('Adres ekle');
  fillRow(2, code);
  await saveAndWait();

  expect(sentUser().links).toEqual([blog, code]);
});

test('[add-profile-links#2.2] saving only an empty row stores no link and shows no error', async () => {
  await openSettings();

  click('Adres ekle');
  await saveAndWait();

  expect([undefined, []]).toContainEqual(sentUser().links);
  expect(errorMessages()).toEqual([]);
});

test.each([
  { filled: { name: 'Blogum' }, sent: { name: 'Blogum', url: '' } },
  { filled: { url: 'https://example.com' }, sent: { name: '', url: 'https://example.com' } },
])(
  '[add-profile-links#2.2] a half filled row $sent is sent for the API to check',
  async ({ filled, sent }) => {
    await openSettings();

    click('Adres ekle');
    fillRow(0, filled);
    await saveAndWait();

    expect(sentUser().links).toEqual([sent]);
  },
);

test('[add-profile-links#2.2] the add button is disabled at five rows and enabled after a delete', async () => {
  await openSettings(numbered(4));
  expect(addButton().disabled).toBe(false);

  click('Adres ekle');

  expect(rows()).toHaveLength(5);
  expect(addButton().disabled).toBe(true);
  click('Adresi sil', 4);
  expect(addButton().disabled).toBe(false);
});

test('[add-profile-links#2.2] a rejected save shows the error and keeps what was typed', async () => {
  await openSettings();
  on('PUT /api/user', () => json(422, { errors: { linkUrl: ['is invalid'] } }));

  click('Adres ekle');
  fillRow(0, { name: 'Blogum', url: 'example.com' });
  save();

  await waitFor(() => expect(errorMessages()).toEqual(['Web adresi geçersiz']));
  expect(rows()).toEqual([{ name: 'Blogum', url: 'example.com' }]);
});

// 2.3: profil bandı

test('[add-profile-links#2.3] a visitor sees the links by name in the saved order under the bio', async () => {
  await openProfile([code, blog]);

  expect(shownLinks()).toEqual([code, blog]);
  const styles = computedStyles(1200);
  for (const link of anchors()) expect(styles.displayed(link)).toBe(true);
  const bio = screen.getByText('I work at statefarm');
  expect(bio.compareDocumentPosition(linkList()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-profile-links#2.3] the links open in the same tab with a safe rel', async () => {
  await openProfile([blog, code]);

  expect(anchors()).toHaveLength(2);
  for (const link of anchors()) {
    expect([null, '', '_self']).toContain(link.getAttribute('target'));
    expect(link.getAttribute('rel')?.split(/\s+/)).toEqual(
      expect.arrayContaining(['noopener', 'noreferrer', 'nofollow']),
    );
  }
});

test('[add-profile-links#2.3] a user with links has the list and a user without links has none', async () => {
  await openProfile([blog]);
  expect(linkList()).not.toBeNull();

  await openProfile([]);
  expect(document.querySelector('.profile-links')).toBeNull();
});

test.each(['light', 'dark'])(
  '[add-profile-links#2.3] in the %s theme the links are readable in the band text color',
  async (theme) => {
    await openProfile([blog, code]);
    document.documentElement.setAttribute('data-theme', theme);

    const band = document.querySelector('.profile-page .user-info')!;
    expect(anchors()).toHaveLength(2);
    for (const width of [360, 1200]) {
      for (const link of anchors()) {
        expect(textColor(link, width)).toBe(textColor(band, width));
        expect(contrast(link, width)).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);

// 2.4: dar ekran

test('[add-profile-links#2.4] a 50 character link name without spaces can wrap at 360 px', async () => {
  const name = 'a'.repeat(50);
  await openProfile([{ name, url: 'https://example.com' }]);

  expect(anchors()).toHaveLength(1);
  const style = (property: string) => styleOf(anchors()[0], property, { width: 360 });
  expect(style('white-space') ?? 'normal').not.toMatch(/nowrap|^pre$/);
  expect(
    style('overflow-wrap') === 'anywhere' ||
      /^(break-all|break-word)$/.test(style('word-break') ?? ''),
  ).toBe(true);
});

test('[add-profile-links#2.4] at 360 px the row buttons are 44 px high and nothing is wider than the screen', async () => {
  await openSettings(numbered(5));
  expect(rows()).toHaveLength(5);

  const styles = computedStyles(360);
  const controls = [
    addButton(),
    ...buttons('Yukarı taşı'),
    ...buttons('Aşağı taşı'),
    ...buttons('Adresi sil'),
  ];
  expect(controls).toHaveLength(16);
  for (const button of controls) {
    expect(
      Math.max(styles.length(button, 'min-height'), styles.length(button, 'height')),
    ).toBeGreaterThanOrEqual(44);
  }
  // 360 px ekranda iki yandaki 16 px boşluk dışında kalan genişlik.
  for (const element of [...controls, ...fields('Adres adı'), ...fields('Web adresi')]) {
    expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(328);
    expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(328);
  }
});

// 2.5: ayarlardan profil sayfasına

test('[add-profile-links#2.5] the profile page shows the links as they were saved in settings', async () => {
  await openSettings([blog]);

  click('Adres ekle');
  fillRow(1, code);
  click('Yukarı taşı', 1);
  await saveAndWait();
  await openApp('/profile/jake');
  await profileLoaded();

  expect(shownLinks()).toEqual([code, blog]);
});
