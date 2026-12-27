// add-dark-theme unit test'leri. Uygulamaya index.html'deki ilk çizim öncesi script'ler,
// <App /> (router içinde), fetch ve localStorage üzerinden erişir.
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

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

function signedIn() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
}

const theme = () => document.documentElement.getAttribute('data-theme');

// Tarayıcının sayfayı ilk çizmeden önce yaptığını yapar: index.html'deki <html data-theme>
// değerini alır ve #root'tan önce gelen, render'ı bekleten (module, defer, async olmayan)
// script'leri çalıştırır. `src` verilen script public/ klasöründen okunur.
function beforeFirstPaint() {
  const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
  const root = page.getElementById('root')!;
  document.documentElement.removeAttribute('data-theme');
  const initial = page.documentElement.getAttribute('data-theme');
  if (initial !== null) document.documentElement.setAttribute('data-theme', initial);

  for (const script of Array.from(page.querySelectorAll('script'))) {
    const type = script.getAttribute('type');
    const blocking =
      (type === null || type === '' || type === 'text/javascript') &&
      !(script.hasAttribute('src') && (script.hasAttribute('defer') || script.hasAttribute('async')));
    const beforeRoot = Boolean(
      script.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    if (!blocking || !beforeRoot) continue;
    const src = script.getAttribute('src');
    const code = src
      ? readFileSync(`public/${src.replace(/^\//, '')}`, 'utf8')
      : (script.textContent ?? '');
    new Function(code)();
  }
}

// Sayfayı yükler; yeniden çağrılması sayfayı yenilemek gibidir (localStorage korunur).
async function openApp(path: string) {
  cleanup();
  vi.resetModules();
  beforeFirstPaint();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const toggle = () => screen.getByRole('button', { name: 'Koyu tema' });

const showsTheme = (value: 'light' | 'dark') =>
  waitFor(() => {
    expect(theme()).toBe(value);
    expect(toggle().getAttribute('aria-pressed')).toBe(String(value === 'dark'));
  });

const navLink = (href: string) =>
  waitFor(() => {
    const link = document.querySelector(`nav.navbar a[href="${href}"]`);
    expect(link).not.toBeNull();
    return link!;
  });

function preferDark() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: /prefers-color-scheme:\s*dark/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
}

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

// 1.1: navbar'daki buton

test('[add-dark-theme#1.1] a visitor sees the theme button in the navbar', async () => {
  await openApp('/');
  await navLink('/login');

  expect(toggle().closest('nav.navbar')).not.toBeNull();
  expect(toggle().classList.contains('theme-toggle')).toBe(true);
  expect(toggle().getAttribute('type')).toBe('button');
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
});

test('[add-dark-theme#1.1] a signed in user sees the theme button in the navbar', async () => {
  signedIn();
  await openApp('/');
  await navLink('/settings');

  expect(toggle().closest('nav.navbar')).not.toBeNull();
  expect(toggle().classList.contains('theme-toggle')).toBe(true);
  expect(toggle().getAttribute('type')).toBe('button');
});

// 1.2: geçiş, saklama ve uygulama

test('[add-dark-theme#1.6] the default theme is light, even if the browser prefers dark', async () => {
  preferDark();
  await openApp('/');

  await showsTheme('light');
});

test('[add-dark-theme#1.2] the button switches to dark and back and stores the choice', async () => {
  await openApp('/');
  await showsTheme('light');

  fireEvent.click(toggle());
  await showsTheme('dark');
  expect(localStorage.getItem('theme')).toBe('dark');

  fireEvent.click(toggle());
  await showsTheme('light');
  expect(localStorage.getItem('theme')).toBe('light');
});

test('[add-dark-theme#1.6] an unknown stored value means light and the button then turns dark on', async () => {
  localStorage.setItem('theme', 'mavi');
  await openApp('/');
  await showsTheme('light');

  fireEvent.click(toggle());

  await showsTheme('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
});

test('[add-dark-theme#1.2] the choice survives a reload and a page change', async () => {
  await openApp('/');
  fireEvent.click(toggle());
  await showsTheme('dark');

  await openApp('/');
  await showsTheme('dark');
  fireEvent.click(await navLink('/login'));

  await screen.findByRole('button', { name: 'Giriş Yap' });
  await showsTheme('dark');
});

test('[add-dark-theme#1.2] signing out keeps the dark theme', async () => {
  signedIn();
  localStorage.setItem('theme', 'dark');
  await openApp('/settings');
  await showsTheme('dark');

  fireEvent.click(await screen.findByRole('button', { name: 'Çıkış Yap' }));

  await navLink('/login');
  await showsTheme('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
});

// 1.3: ilk çizimden önce uygulama

test('[add-dark-theme#1.3] index.html applies a stored dark theme before the app loads', () => {
  localStorage.setItem('theme', 'dark');

  beforeFirstPaint();

  expect(theme()).toBe('dark');
});

test.each([
  ['nothing', null],
  ['"light"', 'light'],
  ['an unknown value', 'mavi'],
])(
  '[add-dark-theme#1.3] index.html does not apply dark before the app loads when %s is stored',
  (_case, stored) => {
    preferDark();
    if (stored !== null) localStorage.setItem('theme', stored);

    beforeFirstPaint();

    expect(theme()).not.toBe('dark');
  },
);

// 1.4: koyu tema stilleri

// Her bildirimi, içinde bulunduğu selector zinciriyle birlikte döner (iç içe CSS dahil).
function declarations(css: string) {
  const found: { selectors: string; declaration: string }[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === ';' || char === '}') {
      found.push({ selectors: stack.join(' '), declaration: buffer.trim() });
      buffer = '';
      if (char === '}') stack.pop();
    } else {
      buffer += char;
    }
  }
  return found;
}

test('[add-dark-theme#1.4] the stylesheet sets color-scheme dark only for the dark theme', () => {
  const dark = declarations(readFileSync('public/styles.css', 'utf8')).filter(({ declaration }) =>
    /^color-scheme\s*:\s*(only\s+)?dark\b/.test(declaration),
  );

  expect(dark.length).toBeGreaterThan(0);
  for (const { selectors } of dark) {
    expect(selectors).toMatch(/\[\s*data-theme\s*=\s*(["']?)dark\1\s*\]/);
  }
});

// 1.5: diğer sayfalar. Renkler jsdom'da hesaplanamaz; burada sayfaların koyu temada açıldığı
// doğrulanır.

test.each(['/login', '/register', '/forgot-password', '/reset-password?token=abc'])(
  '[add-dark-theme#1.5] %s opens in the stored dark theme',
  async (path) => {
    localStorage.setItem('theme', 'dark');

    await openApp(path);

    await showsTheme('dark');
  },
);

test.each(['/editor', '/settings', '/profile/jake', '/notifications'])(
  '[add-dark-theme#1.5] %s opens in the stored dark theme for a signed in user',
  async (path) => {
    signedIn();
    on('GET /api/profiles/jake', () =>
      json(200, {
        profile: {
          username: 'jake',
          bio: null,
          image: null,
          following: false,
          followersCount: 0,
        },
      }),
    );
    on('GET /api/notifications', () =>
      json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
    );
    localStorage.setItem('theme', 'dark');

    await openApp(path);
    await navLink('/settings');

    await showsTheme('dark');
  },
);
