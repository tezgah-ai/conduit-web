// restyle-brand-buttons-auth unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir; stiller public/styles.css yüklü belgede getComputedStyle ile
// okunur. jsdom yerleşim hesaplamaz; ölçüler bildirilen değerlerden bulunur.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pageReady } from './page-ready';

type ApiCall = { method: string; path: string; body: string };

const SENT = 'Bu e-postaya ait bir hesap varsa yenileme bağlantısı gönderdik.';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const author = { username: 'jake', bio: null, image: null, following: false };

const article = {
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
  author,
};

const comment = {
  id: 1,
  body: 'ilk yorum',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  author,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let routes: Record<string, () => Response>;

function on(route: string, handler: () => Response) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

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
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await pageReady();
}

const address = () => screen.getByTestId('location').textContent;

// --- stil yardımcıları ---

function loadStylesheet() {
  const style = document.createElement('style');
  style.textContent = readFileSync('public/styles.css', 'utf8');
  document.head.append(style);
}

// Bildirilen değer; `var(--x)` kullanımları çözülür.
function css(element: Element, property: string): string {
  const custom = (name: string) =>
    getComputedStyle(element).getPropertyValue(name).trim() ||
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  let value = getComputedStyle(element).getPropertyValue(property).trim();
  for (let depth = 0; depth < 5 && value.includes('var('); depth += 1) {
    value = value.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,
      (_match, name: string, fallback?: string) => custom(name) || (fallback ?? '').trim(),
    );
  }
  return value;
}

// px, rem ve em uzunluğunu px'e çevirir; bildirilmemiş değer 0'dır.
function toPx(element: Element, value: string): number {
  const number = Number.parseFloat(value);
  if (Number.isNaN(number)) return 0;
  if (value.endsWith('rem')) return number * 16;
  if (value.endsWith('em')) {
    const size = css(element, 'font-size');
    const base = Number.parseFloat(size) || 1;
    return number * (size.endsWith('em') ? base * 16 : size.endsWith('px') ? base : 16);
  }
  return number;
}

const px = (element: Element, property: string) => toPx(element, css(element, property));

const height = (element: Element) => Math.max(px(element, 'min-height'), px(element, 'height'));

const radius = (element: Element) =>
  toPx(
    element,
    (css(element, 'border-top-left-radius') || css(element, 'border-radius')).split(/\s+/)[0],
  );

const weight = (element: Element) => css(element, 'font-weight').replace(/^bold$/, '700');

// Belge sırasında art arda gelen iki öğe arasındaki boşluk: margin'ler, aradaki sarmalayıcıların
// padding'leri ve ortak flex/grid kapsayıcının gap'i. Metin boşluğu sayılmaz.
function spaceBetween(first: Element, second: Element): number {
  let parent = first.parentElement!;
  while (!parent.contains(second)) parent = parent.parentElement!;
  const flexible = /flex|grid/.test(css(parent, 'display'));
  const stacked = flexible && css(parent, 'flex-direction').startsWith('column');
  const [end, start] = stacked ? ['bottom', 'top'] : ['right', 'left'];

  const side = (element: Element, edge: string) => {
    let total = 0;
    for (let node = element; node !== parent; node = node.parentElement!) {
      total += px(node, `margin-${edge}`);
      if (node !== element) total += px(node, `padding-${edge}`);
    }
    return total;
  };

  let gap = 0;
  if (flexible) {
    const [row, column = row] = css(parent, 'gap').split(/\s+/);
    const longhand = css(parent, stacked ? 'row-gap' : 'column-gap');
    gap = toPx(parent, longhand || (stacked ? row : column));
  }
  return side(first, end) + side(second, start) + gap;
}

// --- 1.1: marka işareti ---

const brand = () => document.querySelector<HTMLAnchorElement>('nav.navbar a.navbar-brand')!;

test('[restyle-brand-buttons-auth#1.1] the brand link shows the channel mark left of "conduit" and keeps its name', async () => {
  await openApp('/');

  const mark = brand().querySelector('svg')!;
  expect(mark).not.toBeNull();
  expect(mark.getAttribute('aria-hidden')).toBe('true');
  expect(mark.querySelectorAll('path')).toHaveLength(2);
  expect(brand().textContent!.trim()).toBe('conduit');
  expect(screen.getByRole('link', { name: 'conduit' })).toBe(brand());

  const text = document.createTreeWalker(brand(), NodeFilter.SHOW_TEXT);
  let node = text.nextNode();
  while (node && node.textContent!.trim() !== 'conduit') node = text.nextNode();
  expect(mark.compareDocumentPosition(node!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[restyle-brand-buttons-auth#1.1] the mark is 30x30, the brand is weight 800 and at least 44px high', async () => {
  loadStylesheet();
  await openApp('/');

  const mark = brand().querySelector('svg')!;
  expect(mark).not.toBeNull();
  // Boyut CSS'ten ya da svg'nin kendi width/height değerinden gelebilir.
  for (const side of ['width', 'height']) {
    expect(toPx(mark, css(mark, side) || mark.getAttribute(side) || '')).toBe(30);
  }
  expect(weight(brand())).toBe('800');
  expect(height(brand())).toBeGreaterThanOrEqual(44);
});

test('[restyle-brand-buttons-auth#1.1] pressing the mark opens the home page', async () => {
  await openApp('/login');

  const mark = brand().querySelector('svg');
  expect(mark).not.toBeNull();
  fireEvent.click(mark!);

  await waitFor(() => expect(address()).toBe('/'));
});

// --- 1.2: buton biçimi ---

test.each([
  ['button', 'btn btn-primary'],
  ['button', 'btn btn-sm btn-outline-secondary'],
  ['button', 'btn btn-lg btn-primary'],
  ['button', 'btn btn-sm btn-outline-danger'],
  ['a', 'btn btn-sm btn-outline-secondary action-btn'],
  ['a', 'btn btn-lg btn-outline-primary'],
])(
  '[restyle-brand-buttons-auth#1.2] <%s class="%s"> is a bold pill at least 44px high',
  (tag, className) => {
    loadStylesheet();
    const element = document.createElement(tag);
    element.className = className;
    if (tag === 'a') element.setAttribute('href', '/settings');
    document.body.append(element);

    expect(height(element)).toBeGreaterThanOrEqual(44);
    expect(radius(element)).toBeGreaterThanOrEqual(22);
    expect(weight(element)).toBe('700');
  },
);

// --- 1.3: butonlar arasındaki boşluk ---

async function openOwnComment() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
  on(`GET /api/articles/${article.slug}`, () => json(200, { article }));
  on(`GET /api/articles/${article.slug}/comments`, () => json(200, { comments: [comment] }));
  loadStylesheet();
  await openApp(`/article/${article.slug}`);
  return waitFor(() => {
    const card = document.querySelector<HTMLElement>('.card:not(.comment-form)')!;
    expect(card).not.toBeNull();
    expect(within(card).getByRole('button', { name: 'Düzenle' })).toBeTruthy();
    return card;
  });
}

test('[restyle-brand-buttons-auth#1.3] the buttons of a comment are at least 8px apart', async () => {
  const card = await openOwnComment();

  const buttons = Array.from(card.querySelectorAll('.card-footer .btn'));
  expect(buttons.length).toBeGreaterThanOrEqual(3);
  for (let i = 1; i < buttons.length; i += 1) {
    expect(spaceBetween(buttons[i - 1], buttons[i])).toBeGreaterThanOrEqual(8);
  }
});

test.each([
  ['Düzenle', 'Kaydet'],
  ['Cevapla', 'Cevabı Gönder'],
])(
  '[restyle-brand-buttons-auth#1.3] after "%s" the "%s" and "Vazgeç" buttons are at least 8px apart',
  async (open, submit) => {
    const card = await openOwnComment();

    fireEvent.click(within(card).getByRole('button', { name: open }));

    const send = await screen.findByRole('button', { name: submit });
    const cancel = screen.getByRole('button', { name: 'Vazgeç' });
    expect(spaceBetween(send, cancel)).toBeGreaterThanOrEqual(8);
  },
);

// --- 1.4: form sayfalarının yerleşimi ---

const pages = [
  {
    path: '/login',
    title: 'Giriş Yap',
    button: 'Giriş Yap',
    fields: [
      { label: 'E-posta', name: 'email', placeholder: 'E-posta', type: 'text' },
      { label: 'Şifre', name: 'password', placeholder: 'Şifre', type: 'password' },
    ],
  },
  {
    path: '/register',
    title: 'Kayıt Ol',
    button: 'Kayıt Ol',
    fields: [
      { label: 'Kullanıcı adı', name: 'username', placeholder: 'Kullanıcı adı', type: 'text' },
      { label: 'E-posta', name: 'email', placeholder: 'E-posta', type: 'text' },
      { label: 'Şifre', name: 'password', placeholder: 'Şifre', type: 'password' },
    ],
  },
  {
    path: '/forgot-password',
    title: 'Şifremi unuttum',
    button: 'Yenileme bağlantısı gönder',
    fields: [{ label: 'E-posta', name: 'email', placeholder: 'E-posta', type: 'email' }],
  },
  {
    path: '/reset-password?token=abc',
    title: 'Şifre yenileme',
    button: 'Şifreyi yenile',
    fields: [{ label: 'Yeni şifre', name: 'password', placeholder: 'Yeni şifre', type: 'password' }],
  },
];

test.each(pages)(
  '[restyle-brand-buttons-auth#1.4] $path has a visible linked label above every field',
  async ({ path, fields }) => {
    loadStylesheet();
    await openApp(path);

    for (const { label, name, placeholder, type } of fields) {
      const input = document.querySelector<HTMLInputElement>(`.auth-page input[name="${name}"]`)!;
      expect(input.getAttribute('placeholder')).toBe(placeholder);
      expect(input.getAttribute('type')).toBe(type);
      expect(input.labels).toHaveLength(1);
      const element = input.labels![0];
      expect(element.textContent!.trim()).toBe(label);
      expect(screen.getByLabelText(label)).toBe(input);
      expect(element.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(css(element, 'display')).not.toBe('none');
      expect(css(element, 'visibility')).not.toBe('hidden');
    }
  },
);

test('[restyle-brand-buttons-auth#1.4] pressing a label focuses its field', async () => {
  await openApp('/register');

  const input = document.querySelector<HTMLInputElement>('input[name="email"]')!;
  const label = input.labels?.[0];
  expect(label).toBeTruthy();
  // jsdom etikete basınca odağı taşımaz; bağlantı `control` üzerinden doğrulanır.
  expect(label!.control).toBe(input);
});

test.each(pages)(
  '[restyle-brand-buttons-auth#1.4] $path has a left aligned bold title and an unfloated primary button',
  async ({ path, title, button }) => {
    loadStylesheet();
    await openApp(path);

    const heading = screen.getByRole('heading', { level: 1, name: title });
    let aligned: Element | null = heading;
    while (aligned && !css(aligned, 'text-align')) aligned = aligned.parentElement;
    expect(aligned ? css(aligned, 'text-align') : '').not.toBe('center');
    expect(weight(heading)).toBe('800');

    const submit = screen.getByRole('button', { name: button });
    expect(submit.classList.contains('btn-primary')).toBe(true);
    expect(css(submit, 'float')).not.toBe('right');
  },
);

// --- 1.5: bugünkü gönderme davranışı, etiketli alanlarla ---

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('[restyle-brand-buttons-auth#1.5] /login sends the labelled fields and keeps them next to the error', async () => {
  on('POST /api/users/login', () => json(401, { errors: { credentials: ['invalid'] } }));
  await openApp('/login');

  type('E-posta', 'jake@jake.jake');
  type('Şifre', 'wrong');
  press('Giriş Yap');

  const message = await screen.findByText('E-posta ya da şifre hatalı');
  const email = screen.getByLabelText<HTMLInputElement>('E-posta');
  expect(message.closest('ul.error-messages')).not.toBeNull();
  expect(message.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(email.value).toBe('jake@jake.jake');
  expect(JSON.parse(callsTo('POST /api/users/login')[0].body)).toEqual({
    user: { email: 'jake@jake.jake', password: 'wrong' },
  });
});

test('[restyle-brand-buttons-auth#1.5] /register sends the labelled fields and opens the home page', async () => {
  on('POST /api/users', () => json(201, { user: jake }));
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/register');

  type('Kullanıcı adı', 'jake');
  type('E-posta', 'jake@jake.jake');
  type('Şifre', 'jakejake');
  press('Kayıt Ol');

  await waitFor(() => expect(address()).toBe('/'));
  expect(JSON.parse(callsTo('POST /api/users')[0].body)).toEqual({
    user: { username: 'jake', email: 'jake@jake.jake', password: 'jakejake' },
  });
});

test('[restyle-brand-buttons-auth#1.5] /forgot-password sends the labelled email and shows the message above it', async () => {
  on('POST /api/users/password-reset', () => new Response(null, { status: 204 }));
  await openApp('/forgot-password');

  type('E-posta', 'jake@jake.jake');
  press('Yenileme bağlantısı gönder');

  const message = await screen.findByText(SENT);
  const email = screen.getByLabelText<HTMLInputElement>('E-posta');
  expect(message.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(email.value).toBe('jake@jake.jake');
  expect(JSON.parse(callsTo('POST /api/users/password-reset')[0].body)).toEqual({
    user: { email: 'jake@jake.jake' },
  });
});

test('[restyle-brand-buttons-auth#1.5] /reset-password sends the labelled password with the token and opens /login', async () => {
  on('PUT /api/users/password-reset', () => new Response(null, { status: 204 }));
  await openApp('/reset-password?token=abc');

  type('Yeni şifre', 'newpassword');
  press('Şifreyi yenile');

  await waitFor(() => expect(address()).toBe('/login'));
  expect(JSON.parse(callsTo('PUT /api/users/password-reset')[0].body)).toEqual({
    user: { token: 'abc', password: 'newpassword' },
  });
});
