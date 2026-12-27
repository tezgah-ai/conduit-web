// translate-ui-to-turkish unit test'leri. Uygulamaya <App /> (router içinde), src/api, src/format,
// fetch, localStorage ve navigator.clipboard üzerinden erişir.
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { formatDate, formatSchedule } from '../src/format';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir. Başlık ve etiket bilerek İngilizce arayüz metinleridir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'Sign in',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['Settings'],
  createdAt: '2026-01-15T12:00:00Z',
  updatedAt: '2026-01-15T12:00:00Z',
  favorited: false,
  favoritesCount: 3,
  draft: false,
  publishAt: null as string | null,
  commentsClosed: false,
  pinned: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = {
  id: 1,
  body: 'Harika yazı',
  createdAt: '2026-01-15T12:00:00Z',
  updatedAt: '2026-01-15T12:00:00Z',
  editedAt: null,
  hidden: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const articlePath = `/api/articles/${dragon.slug}`;
const preview = ({ body: _body, ...rest }: typeof dragon) => rest;

let routes: Record<string, () => Response>;

function on(route: string, handler: () => Response) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

function withArticle(changes: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...changes };
  on(`GET ${articlePath}`, () => json(200, { article }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [comment] }));
}

function withList(articles: (typeof dragon)[]) {
  on('GET /api/articles', () =>
    json(200, { articles: articles.map(preview), articlesCount: articles.length }),
  );
}

function signedIn(user = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: ['Settings'] }));
  withList([]);
  withArticle();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function openApp(path: string) {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const text = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();

const texts = (selector: string) => Array.from(document.querySelectorAll(selector), text);

const placeholder = (selector: string) =>
  document.querySelector(selector)?.getAttribute('placeholder');

const errorMessages = () => texts('ul.error-messages li');

const hasButton = (name: string) =>
  waitFor(() => expect(screen.queryByRole('button', { name })).not.toBeNull());

// Yazar işlemleri `Diğer işlemler` menüsündedir; sorgudan önce menü açılır.
const hasMenuButton = (name: string) =>
  waitFor(() => {
    const toggle = screen.queryByRole('button', { name: 'Diğer işlemler' });
    if (toggle && toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
    expect(screen.queryByRole('button', { name })).not.toBeNull();
  });

const hasLink = (name: string, href: string) =>
  waitFor(() =>
    expect(screen.queryAllByRole('link', { name }).map((a) => a.getAttribute('href'))).toContain(
      href,
    ),
  );

const pageContains = (value: string) =>
  waitFor(() => expect(text(document.body)).toContain(value));

// 1.1: sayfa dili ve tarih biçimleri

test('[translate-ui-to-turkish#1.1] index.html declares Turkish and keeps the title', () => {
  const html = readFileSync('index.html', 'utf8');

  expect(html).toMatch(/<html[^>]*\blang="tr"/);
  expect(html).toContain('<title>Conduit</title>');
});

test('[translate-ui-to-turkish#1.1] dates use the Turkish month name', () => {
  expect(formatDate('2026-01-15T12:00:00Z')).toBe('15 Ocak 2026');
});

test('[translate-ui-to-turkish#1.1] the schedule text is Turkish', () => {
  vi.stubEnv('TZ', 'Europe/Istanbul');

  expect(formatSchedule('2099-01-15T12:30:00Z')).toBe('Zamanlandı: 2099-01-15 15:30');
});

// 1.2: navbar ve ana sayfa

test('[translate-ui-to-turkish#1.2] a visitor sees the navbar and home page in Turkish', async () => {
  withList([dragon]);
  await openApp('/');

  await hasLink('Ana Sayfa', '/');
  await hasLink('Giriş Yap', '/login');
  await hasLink('Kayıt Ol', '/register');
  await pageContains('Devamını oku...');
  expect(text(document.querySelector('.banner'))).toContain(
    'Bilginizi paylaşabileceğiniz bir yer.',
  );
  expect(text(document.querySelector('.banner h1'))).toBe('conduit');
  expect(text(document.querySelector('.sidebar'))).toContain('Popüler Etiketler');
  expect(texts('.feed-toggle a')).toEqual(['Genel Akış', 'En Beğenilenler']);
});

test('[translate-ui-to-turkish#1.2] a signed in user sees the Turkish links and the empty list text', async () => {
  signedIn();
  await openApp('/');

  await hasLink('Yeni Makale', '/editor');
  await hasLink('Ayarlar', '/settings');
  expect(text(document.querySelector('nav.navbar a[href="/notifications"]'))).toBe('Bildirimler');
  expect(texts('.feed-toggle a')).toEqual(['Akışım', 'Genel Akış', 'En Beğenilenler']);
  await waitFor(() =>
    expect(text(document.querySelector('.empty-feed-message'))).toBe('Henüz makale yok.'),
  );
});

// 1.3: giriş ve kayıt

test.each([
  {
    path: '/login',
    title: 'Giriş Yap',
    link: 'Hesabınız yok mu?',
    href: '/register',
    fields: { email: 'E-posta', password: 'Şifre' },
  },
  {
    path: '/register',
    title: 'Kayıt Ol',
    link: 'Hesabınız var mı?',
    href: '/login',
    fields: { username: 'Kullanıcı adı', email: 'E-posta', password: 'Şifre' },
  },
])(
  '[translate-ui-to-turkish#1.3] $path is in Turkish',
  async ({ path, title, link, href, fields }) => {
    await openApp(path);

    await hasButton(title);
    expect(text(document.querySelector('.auth-page h1'))).toBe(title);
    await hasLink(link, href);
    for (const [name, value] of Object.entries(fields)) {
      expect(placeholder(`input[name="${name}"]`)).toBe(value);
    }
  },
);

// 1.4: editor

test('[translate-ui-to-turkish#1.4] the editor fields and buttons are in Turkish', async () => {
  signedIn();
  await openApp('/editor');

  await hasButton('Makaleyi Yayımla');
  await hasButton('Taslak Kaydet');
  await hasButton('Makaleyi Zamanla');
  expect(placeholder('input[name="title"]')).toBe('Makale başlığı');
  expect(placeholder('input[name="description"]')).toBe('Makale ne hakkında?');
  expect(placeholder('textarea[name="body"]')).toBe('Makalenizi yazın (Markdown)');
  expect(document.querySelector('input[placeholder="Etiket girin"]')).not.toBeNull();
  expect(document.querySelector('input[name="publishAt"]')?.getAttribute('aria-label')).toBe(
    'Yayın zamanı',
  );
});

// 1.5: makale sayfası ve arama kutusu

test('[translate-ui-to-turkish#1.5] the author sees the article actions, date and reading time in Turkish', async () => {
  signedIn();
  await openApp(`/article/${dragon.slug}`);

  await hasLink('Makaleyi Düzenle', `/editor/${dragon.slug}`);
  await hasMenuButton('Makaleyi Sil');
  await hasMenuButton('Yorumları Kapat');
  await hasMenuButton('Makaleyi Sabitle');
  await hasButton('Linki Kopyala');
  expect(text(document.querySelector('.article-meta .date'))).toBe('15 Ocak 2026');
  expect(text(document.querySelector('.article-meta .reading-time'))).toBe('1 dk okuma');
});

test('[translate-ui-to-turkish#1.5] pinned, closed and draft states are in Turkish', async () => {
  signedIn();
  withArticle({ pinned: true, commentsClosed: true });
  await openApp(`/article/${dragon.slug}`);

  await hasMenuButton('Sabitlemeyi Kaldır');
  await hasMenuButton('Yorumları Aç');

  withArticle({ draft: true });
  await openApp(`/article/${dragon.slug}`);

  await hasMenuButton('Makaleyi Sil');
  expect(texts('.article-page .tag-pill')).toContain('Taslak');
});

test.each([
  {
    state: 'not followed or favorited',
    following: false,
    favorited: false,
    follow: 'Takip et: jake',
    favorite: 'Favorilere Ekle (3)',
  },
  {
    state: 'followed and favorited',
    following: true,
    favorited: true,
    follow: 'Takibi bırak: jake',
    favorite: 'Favorilerden Çıkar (3)',
  },
])(
  '[translate-ui-to-turkish#1.5] a reader sees the buttons of a $state article',
  async ({ following, favorited, follow, favorite }) => {
    signedIn(anna);
    withArticle({ favorited, author: { ...dragon.author, following } });
    await openApp(`/article/${dragon.slug}`);

    await hasButton(follow);
    await hasButton(favorite);
  },
);

test('[translate-ui-to-turkish#1.5] the copy button reports the copy and names the manual field', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  });
  await openApp(`/article/${dragon.slug}`);
  await hasButton('Linki Kopyala');
  fireEvent.click(screen.getByRole('button', { name: 'Linki Kopyala' }));
  await hasButton('Link Kopyalandı');

  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  await openApp(`/article/${dragon.slug}`);
  await hasButton('Linki Kopyala');
  fireEvent.click(screen.getByRole('button', { name: 'Linki Kopyala' }));

  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: 'Makale linki' })).not.toBeNull(),
  );
});

test('[translate-ui-to-turkish#1.5] a missing article, the search box and the pinned label are in Turkish', async () => {
  await openApp('/article/no-such-article');
  await pageContains('Makale bulunamadı');

  withList([{ ...dragon, pinned: true }]);
  on('GET /api/profiles/jake', () =>
    json(200, { profile: { ...dragon.author, followersCount: 0 } }),
  );
  await openApp('/profile/jake');
  await pageContains('Sabitlendi');

  await openApp('/');
  await waitFor(() => expect(placeholder('input[name="q"]')).toBe('Makale ara'));
  expect(document.querySelector('input[name="q"]')!.getAttribute('aria-label')).toBe('Makale ara');
});

// 1.6: yorumlar

test('[translate-ui-to-turkish#1.6] the comment form and card controls are in Turkish', async () => {
  signedIn();
  await openApp(`/article/${dragon.slug}`);

  await hasButton('Yorum Gönder');
  expect(document.querySelector('textarea[placeholder="Yorum yazın..."]')).not.toBeNull();
  await hasButton('Gizle');
  await hasButton('Düzenle');
  expect(document.querySelector('.ion-trash-a')?.getAttribute('aria-label')).toBe('Yorumu sil');
  expect(text(document.querySelector('.card:not(.comment-form) .date-posted'))).toBe(
    '15 Ocak 2026',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Düzenle' }));

  await hasButton('Kaydet');
  await hasButton('Vazgeç');
  expect(screen.queryByRole('textbox', { name: 'Yorumu düzenle' })).not.toBeNull();
});

test('[translate-ui-to-turkish#1.6] an edited hidden comment is marked in Turkish', async () => {
  signedIn();
  on(`GET ${articlePath}/comments`, () =>
    json(200, {
      comments: [{ ...comment, editedAt: '2026-01-16T12:00:00Z', hidden: true }],
    }),
  );
  await openApp(`/article/${dragon.slug}`);

  await hasButton('Göster');
  const card = text(document.querySelector('.card:not(.comment-form)'));
  expect(card).toContain('Düzenlendi');
  expect(card).toContain('Gizli');
});

test('[translate-ui-to-turkish#1.6] a visitor is asked in Turkish to sign in or register', async () => {
  await openApp(`/article/${dragon.slug}`);

  await pageContains('Yorum eklemek için giriş yapın ya da kayıt olun.');
  await hasLink('giriş yapın', '/login');
  await hasLink('kayıt olun', '/register');
});

test('[translate-ui-to-turkish#1.6] a closed article says so in Turkish', async () => {
  withArticle({ commentsClosed: true });
  await openApp(`/article/${dragon.slug}`);

  await pageContains('Yorumlar kapalı');
});

// 1.7: profil ve ayarlar

test('[translate-ui-to-turkish#1.7] the own profile is in Turkish', async () => {
  signedIn();
  on('GET /api/profiles/jake', () =>
    json(200, { profile: { ...dragon.author, followersCount: 2 } }),
  );
  await openApp('/profile/jake');

  await hasLink('Profil Ayarlarını Düzenle', '/settings');
  await hasLink('Makaleler', '/profile/jake');
  await hasLink('Favori Makaleler', '/profile/jake/favorites');
  await hasLink('Taslaklar', '/profile/jake/drafts');
  expect(text(document.querySelector('.followers-count'))).toBe('Takipçi: 2');
});

test('[translate-ui-to-turkish#1.7] a missing profile is reported in Turkish', async () => {
  on('GET /api/profiles/nobody', () => json(404, { errors: { profile: ['not found'] } }));
  await openApp('/profile/nobody');

  await pageContains('Profil bulunamadı');
});

test('[translate-ui-to-turkish#1.7] the settings page is in Turkish', async () => {
  signedIn();
  await openApp('/settings');

  await hasButton('Ayarları Kaydet');
  await hasButton('Çıkış Yap');
  await hasButton('Hesabı Sil');
  expect(text(document.querySelector('.settings-page h1'))).toBe('Ayarlarınız');
  expect(placeholder('input[name="image"]')).toBe('Profil resmi adresi (URL)');
  expect(placeholder('input[name="username"]')).toBe('Kullanıcı adı');
  expect(placeholder('textarea[name="bio"]')).toBe('Kısaca kendinizden bahsedin');
  expect(placeholder('input[name="email"]')).toBe('E-posta');
  expect(placeholder('input[name="password"]')).toBe('Yeni şifre');
  expect(placeholder('input[name="currentPassword"]')).toBe('Mevcut şifre');
  expect(text(document.querySelector('.settings-page'))).toContain(
    'Hesabınızı silmek kalıcıdır ve geri alınamaz. Makaleleriniz (taslaklar dahil) ve yorumlarınız da silinir.',
  );
});

// 1.8: bildirimler

test('[translate-ui-to-turkish#1.8] the notifications page has a Turkish title and empty text', async () => {
  signedIn();
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  await openApp('/notifications');

  await waitFor(() =>
    expect(text(document.querySelector('.empty-notifications-message'))).toBe(
      'Henüz bildirim yok.',
    ),
  );
  expect(text(document.querySelector('.notifications-page h1'))).toBe('Bildirimler');
});

test('[translate-ui-to-turkish#1.8] the notification sentences are in Turkish', async () => {
  signedIn();
  const item = (id: number, type: string) => ({
    id,
    type,
    actor: { username: 'ali', image: null },
    article: type === 'follow' ? null : { slug: 'baslik', title: 'Başlık' },
    createdAt: '2026-01-15T12:00:00Z',
    read: true,
  });
  on('GET /api/notifications', () =>
    json(200, {
      notifications: [item(3, 'favorite'), item(2, 'comment'), item(1, 'follow')],
      notificationsCount: 3,
      unreadCount: 0,
    }),
  );
  await openApp('/notifications');

  await waitFor(() =>
    expect(texts('.notification-item')).toEqual([
      'ali, Başlık makalesini favorilerine ekledi',
      'ali, Başlık makalesine yorum yaptı',
      'ali sizi takip etmeye başladı',
    ]),
  );
});

// 1.9 ve 1.10: hata çevirisi

// Bir yazma isteği API'den `status` ve `body` alır; kullanıcıya gösterilecek hatalar döner.
async function translated(body: unknown, status = 422) {
  on('POST /api/articles', () => json(status, body));
  const { createArticle } = await import('../src/api');
  const result = await createArticle(jake.token, {
    title: '',
    description: '',
    body: '',
    tagList: [],
    draft: false,
  });
  if (result.ok) throw new Error('istek başarılı olmamalıydı');
  return result.errors;
}

test.each([
  ['title', 'Başlık'],
  ['description', 'Açıklama'],
  ['body', 'Metin'],
  ['username', 'Kullanıcı adı'],
  ['email', 'E-posta'],
  ['password', 'Şifre'],
  ['publishAt', 'Yayın zamanı'],
  ['tagList', 'Etiketler'],
  ['image', 'Profil resmi'],
  ['bio', 'Biyografi'],
  ['draft', 'Taslak durumu'],
  ['q', 'Arama metni'],
])('[translate-ui-to-turkish#1.9] the %s field is named %s', async (field, name) => {
  expect(await translated({ errors: { [field]: ['is invalid'] } })).toEqual([`${name} geçersiz`]);
});

test.each([
  ["can't be blank", 'Başlık boş bırakılamaz'],
  ['is invalid', 'Başlık geçersiz'],
  ['has already been taken', 'Başlık zaten kullanılıyor'],
  ['is too long (maximum is 100 characters)', 'Başlık en fazla 100 karakter olabilir'],
  ['is too long (maximum is 5000 characters)', 'Başlık en fazla 5000 karakter olabilir'],
  ['contains profanity', 'Başlık küfür içeriyor'],
])('[translate-ui-to-turkish#1.9] "%s" becomes "%s"', async (message, sentence) => {
  expect(await translated({ errors: { title: [message] } })).toEqual([sentence]);
});

test.each([
  ['credentials', 'invalid', 'E-posta ya da şifre hatalı'],
  ['token', 'is missing', 'Oturum geçersiz, yeniden giriş yapın'],
  ['token', 'is invalid', 'Oturum geçersiz, yeniden giriş yapın'],
  ['article', 'not found', 'Makale bulunamadı'],
  ['comment', 'not found', 'Yorum bulunamadı'],
  ['profile', 'not found', 'Profil bulunamadı'],
  ['article', 'forbidden', 'Bu makale için yetkiniz yok'],
  ['comment', 'forbidden', 'Bu yorum için yetkiniz yok'],
  ['comments', 'closed', 'Yorumlar kapalı'],
])('[translate-ui-to-turkish#1.10] "%s %s" becomes "%s"', async (field, message, sentence) => {
  expect(await translated({ errors: { [field]: [message] } })).toEqual([sentence]);
});

test.each([
  ['an unknown message', { errors: { body: ['something unexpected'] } }],
  ['an unknown field', { errors: { server: ['is invalid'] } }],
  ['a field named like an object member', { errors: { constructor: ['is invalid'] } }],
  ['a body without errors', { detail: 'Internal Server Error' }],
])('[translate-ui-to-turkish#1.10] %s becomes "İstek tamamlanamadı"', async (_case, body) => {
  expect(await translated(body)).toEqual(['İstek tamamlanamadı']);
});

test('[translate-ui-to-turkish#1.10] the same sentence is listed only once', async () => {
  const errors = await translated({
    errors: { server: ['error'], body: ['something unexpected', 'something else'] },
  });

  expect(errors).toEqual(['İstek tamamlanamadı']);
});

// 1.11: şifre sayfaları

test.each([
  {
    path: '/forgot-password',
    title: 'Şifremi unuttum',
    field: 'email',
    hint: 'E-posta',
    button: 'Yenileme bağlantısı gönder',
  },
  {
    path: '/reset-password?token=abc',
    title: 'Şifre yenileme',
    field: 'password',
    hint: 'Yeni şifre',
    button: 'Şifreyi yenile',
  },
])(
  '[translate-ui-to-turkish#1.11] $path is in Turkish',
  async ({ path, title, field, hint, button }) => {
    await openApp(path);

    await hasButton(button);
    expect(text(document.querySelector('.auth-page h1'))).toBe(title);
    expect(placeholder(`input[name="${field}"]`)).toBe(hint);
  },
);

test.each(['is invalid', 'is missing', "can't be blank"])(
  '[translate-ui-to-turkish#1.11] a token error "%s" on the reset form is about the link',
  async (message) => {
    on('PUT /api/users/password-reset', () => json(422, { errors: { token: [message] } }));
    await openApp('/reset-password');
    await hasButton('Şifreyi yenile');

    fireEvent.click(screen.getByRole('button', { name: 'Şifreyi yenile' }));

    await waitFor(() =>
      expect(errorMessages()).toEqual([
        'Şifre yenileme bağlantısı geçersiz ya da süresi dolmuş',
      ]),
    );
  },
);

// 1.12: hata çevirisi sayfada görünür; kullanıcı içeriği çevrilmez

test('[translate-ui-to-turkish#1.12] a rejected comment shows the fallback instead of the API text', async () => {
  signedIn();
  on(`POST ${articlePath}/comments`, () =>
    json(422, { errors: { body: ['something unexpected'] } }),
  );
  await openApp(`/article/${dragon.slug}`);
  await hasButton('Yorum Gönder');

  fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));

  await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
  expect(text(document.body)).not.toContain('something unexpected');
});

test('[translate-ui-to-turkish#1.12] user content that looks like interface text is not translated', async () => {
  await openApp(`/article/${dragon.slug}`);

  await pageContains('15 Ocak 2026');
  expect(text(document.querySelector('.article-page h1'))).toBe('Sign in');
  expect(texts('.article-page .tag-list li')).toEqual(['Settings']);
});
