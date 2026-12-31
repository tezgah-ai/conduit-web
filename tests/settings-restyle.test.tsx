// restyle-editor-and-settings unit test'leri (ayarlar). Uygulamaya yalnızca <App /> (router
// içinde), fetch ve localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: null,
  token: 'header.payload.signature',
};

const SECTIONS = [
  'Profil',
  'Bildirimler',
  'Susturulan etiketler',
  'Sessize alınan yazarlar',
  'Verileriniz',
  'Silinen yazılar',
  'Oturum',
  'Hesabı sil',
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;
let sent: unknown[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  if (route === 'PUT /api/user') sent.push(JSON.parse(String(init?.body)).user);
  return routes[route]?.() ?? new Response('not found', { status: 404 });
}

beforeEach(() => {
  sent = [];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user': () => json(200, { user: jake }),
    'PUT /api/user': () => json(200, { user: jake }),
    'GET /api/user/deleted-articles': () => json(200, { articles: [], articlesCount: 0 }),
    'GET /api/tags/muted': () => json(200, { tags: [] }),
    'GET /api/user/muted-authors': () => json(200, { authors: [] }),
  };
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

async function openSettings() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe('jake'),
  );
}

const headings = () => Array.from(document.querySelectorAll('.settings-page h2'));

const follows = (before: Node, after: Node) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

// Öğe, bölümün başlığından sonra ve bir sonraki başlıktan önce gelir.
function expectInSection(element: Element | null | undefined, section: string) {
  expect(element, `"${section}" bölümündeki öğe`).toBeTruthy();
  const all = headings();
  expect(all.map((heading) => heading.textContent?.trim())).toEqual(SECTIONS);
  const index = SECTIONS.indexOf(section);
  expect(follows(all[index], element!), `"${section}" başlığından sonra`).toBe(true);
  const next = all[index + 1];
  if (next) expect(follows(element!, next), `"${section}" bölümünün içinde`).toBe(true);
}

const button = (name: string) => screen.getByRole('button', { name });

const elementWithText = (text: string) =>
  Array.from(document.querySelectorAll('.settings-page *')).find(
    (element) => element.textContent?.replace(/\s+/g, ' ').trim() === text,
  );

const errorList = () => document.querySelector('.settings-page ul.error-messages');

// 1.4: bölümler (add-article-trash ile beş, add-notification-preferences ile altı,
// add-tag-muting ile yedi, add-author-muting ile sekiz)

test('[restyle-editor-and-settings#1.4] the page has eight sections with their descriptions', async () => {
  await openSettings();

  expect(headings().map((heading) => heading.textContent?.trim())).toEqual(SECTIONS);
  expectInSection(elementWithText('Makalelerinizde ve yorumlarınızda görünür.'), 'Profil');
  expectInSection(
    elementWithText('Makale, yorum ve profil bilgileriniz tek dosyada.'),
    'Verileriniz',
  );
  expectInSection(elementWithText('Bu cihazdaki oturumu kapatır.'), 'Oturum');
  expectInSection(
    elementWithText(
      'Hesabınızı silmek kalıcıdır ve geri alınamaz. Makaleleriniz (taslaklar dahil) ve yorumlarınız da silinir.',
    ),
    'Hesabı sil',
  );
});

test('[restyle-editor-and-settings#1.4] every button and field stays in its own section', async () => {
  await openSettings();

  for (const name of ['image', 'username', 'email', 'password']) {
    expectInSection(document.querySelector(`input[name="${name}"]`), 'Profil');
  }
  expectInSection(document.querySelector('textarea[name="bio"]'), 'Profil');
  expectInSection(button('Ayarları Kaydet'), 'Profil');
  expectInSection(button('Verilerimi İndir'), 'Verileriniz');
  expectInSection(button('Çıkış Yap'), 'Oturum');
  expectInSection(document.querySelector('input[name="currentPassword"]'), 'Hesabı sil');
  expectInSection(button('Hesabı Sil'), 'Hesabı sil');
});

test('[restyle-editor-and-settings#1.4] the save button is no longer floated', async () => {
  await openSettings();

  expect(button('Ayarları Kaydet').classList.contains('pull-xs-right')).toBe(false);
});

test.each([
  { route: 'PUT /api/user', name: 'Ayarları Kaydet', section: 'Profil' },
  { route: 'GET /api/user/export', name: 'Verilerimi İndir', section: 'Verileriniz' },
  { route: 'DELETE /api/user', name: 'Hesabı Sil', section: 'Hesabı sil' },
])(
  '[restyle-editor-and-settings#1.4] errors of $name are listed in the $section section',
  async ({ route, name, section }) => {
    routes[route] = () => json(422, { errors: { password: ['is invalid'] } });
    await openSettings();

    fireEvent.click(button(name));

    await waitFor(() => expect(errorList()).not.toBeNull());
    expectInSection(errorList(), section);
  },
);

// 1.5: yeni yerleşimde formun davranışı

test('[restyle-editor-and-settings#1.5] saving from the Profil section sends the same fields', async () => {
  await openSettings();

  expectInSection(button('Ayarları Kaydet'), 'Profil');
  fireEvent.change(document.querySelector('textarea[name="bio"]')!, {
    target: { value: 'Yeni tanıtım' },
  });
  fireEvent.click(button('Ayarları Kaydet'));

  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({
    image: '',
    username: 'jake',
    bio: 'Yeni tanıtım',
    email: 'jake@jake.jake',
  });
});
