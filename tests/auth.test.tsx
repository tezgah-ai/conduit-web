// add-auth unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage
// ve window.__conduit_debug__ üzerinden erişir. Oturum state'i ve debug interface'i
// <App /> render edildiğinde hazır olmalıdır.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
<<<<<<< HEAD
import { shownText } from './shown-text';
=======
import { pageReady } from './page-ready';
>>>>>>> origin/main

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type ConduitDebug = {
  getToken(): string | null;
  getAuthState(): 'authenticated' | 'unauthenticated' | 'unavailable' | 'loading';
  getCurrentUser(): User | null;
};

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = () => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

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

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler() : new Response('not found', { status: 404 });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await pageReady();
  return view;
}

const debug = () => (window as unknown as { __conduit_debug__: ConduitDebug }).__conduit_debug__;

const address = () => screen.getByTestId('location').textContent;

const navLinks = () =>
  Array.from(document.querySelectorAll('nav.navbar a')).map((link) => ({
    text: shownText(link),
    href: link.getAttribute('href'),
  }));

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

function fill(name: string, value: string) {
  const input = document.querySelector(`input[name="${name}"]`);
  expect(input, `input[name="${name}"]`).not.toBeNull();
  fireEvent.change(input!, { target: { value } });
}

const press = (name: 'Giriş Yap' | 'Kayıt Ol') =>
  fireEvent.click(screen.getByRole('button', { name }));

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// 2.1: API client ve oturum state'i

test('[add-auth#2.1] restores the session from the stored token with GET /api/user', async () => {
  signedIn();
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));
  const [call] = callsTo('GET /api/user');
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
});

test('[add-auth#2.1] does not query the current user when there is no token', async () => {
  await openApp('/');

  await screen.findByText('API 0.1.0');
  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  expect(callsTo('GET /api/user')).toHaveLength(0);
});

test('[add-auth#2.1] reports loading while the current user request is pending', async () => {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => new Promise<Response>(() => {}));
  await openApp('/');

  await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
  expect(debug().getAuthState()).toBe('loading');
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
});

test('[add-auth#2.1] removes the token when GET /api/user returns 401', async () => {
  localStorage.setItem('jwtToken', 'abc.def.ghi');
  on('GET /api/user', () => json(401, { errors: { token: ['is invalid'] } }));
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  expect(localStorage.getItem('jwtToken')).toBeNull();
});

test.each([500, 503])(
  '[add-auth#2.1] keeps the token when GET /api/user returns %i',
  async (status) => {
    localStorage.setItem('jwtToken', jake.token);
    on('GET /api/user', () => new Response('boom', { status }));
    await openApp('/');

    await waitFor(() => expect(debug().getAuthState()).toBe('unavailable'));
    expect(localStorage.getItem('jwtToken')).toBe(jake.token);
  },
);

test('[add-auth#2.1] keeps the token when GET /api/user fails with a network error', async () => {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => {
    throw new TypeError('network');
  });
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('unavailable'));
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
});

// 2.2: /register ve /login

test('[add-auth#2.2] /register shows the sign up form', async () => {
  await openApp('/register');

  expect(screen.getByRole('heading', { level: 1, name: 'Kayıt Ol' })).toBeTruthy();
  expect(document.querySelector('input[name="username"]')).not.toBeNull();
  expect(document.querySelector('input[name="email"]')).not.toBeNull();
  expect(document.querySelector('input[name="password"]')?.getAttribute('type')).toBe('password');
  expect(screen.getByRole('button', { name: 'Kayıt Ol' })).toBeTruthy();
});

test('[add-auth#2.2] /login shows the sign in form', async () => {
  await openApp('/login');

  expect(screen.getByRole('heading', { level: 1, name: 'Giriş Yap' })).toBeTruthy();
  expect(document.querySelector('input[name="username"]')).toBeNull();
  expect(document.querySelector('input[name="email"]')).not.toBeNull();
  expect(document.querySelector('input[name="password"]')?.getAttribute('type')).toBe('password');
  expect(screen.getByRole('button', { name: 'Giriş Yap' })).toBeTruthy();
});

test('[add-auth#2.2] registering sends the form, stores the token and opens the home page', async () => {
  on('POST /api/users', () => json(201, { user: jake }));
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/register');

  fill('username', 'jake');
  fill('email', 'jake@jake.jake');
  fill('password', 'jakejake');
  press('Kayıt Ol');

  await waitFor(() => expect(address()).toBe('/'));
  const [call] = callsTo('POST /api/users');
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(call.body)).toEqual({
    user: { username: 'jake', email: 'jake@jake.jake', password: 'jakejake' },
  });
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'jake', href: '/profile/jake' }));
});

test('[add-auth#2.2] logging in sends the form, stores the token and opens the home page', async () => {
  on('POST /api/users/login', () => json(200, { user: jake }));
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/login');

  fill('email', 'jake@jake.jake');
  fill('password', 'jakejake');
  press('Giriş Yap');

  await waitFor(() => expect(address()).toBe('/'));
  const [call] = callsTo('POST /api/users/login');
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(call.body)).toEqual({
    user: { email: 'jake@jake.jake', password: 'jakejake' },
  });
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'jake', href: '/profile/jake' }));
});

test('[add-auth#2.2] each API error is listed in Turkish in its own item', async () => {
  on('POST /api/users', () =>
    json(422, {
      errors: { username: ["can't be blank"], email: ['is invalid', 'has already been taken'] },
    }),
  );
  await openApp('/register');

  press('Kayıt Ol');

  await waitFor(() => expect(errorMessages()).toHaveLength(3));
  expect(errorMessages()).toEqual(
    expect.arrayContaining([
      'Kullanıcı adı boş bırakılamaz',
      'E-posta geçersiz',
      'E-posta zaten kullanılıyor',
    ]),
  );
  expect(address()).toBe('/register');
  expect(localStorage.getItem('jwtToken')).toBeNull();
});

test('[add-auth#2.2] the browser does not block submitting a malformed email', async () => {
  on('POST /api/users/login', () => json(422, { errors: { email: ['is invalid'] } }));
  await openApp('/login');

  fill('email', 'not-an-email');
  fill('password', 'jakejake');
  press('Giriş Yap');

  await waitFor(() => expect(errorMessages()).toEqual(['E-posta geçersiz']));
  expect(callsTo('POST /api/users/login')).toHaveLength(1);
});

test('[add-auth#2.2] wrong credentials keep the visitor on /login without a token', async () => {
  on('POST /api/users/login', () => json(401, { errors: { credentials: ['invalid'] } }));
  await openApp('/login');

  fill('email', 'jake@jake.jake');
  fill('password', 'wrong');
  press('Giriş Yap');

  await waitFor(() => expect(errorMessages()).toEqual(['E-posta ya da şifre hatalı']));
  expect(address()).toBe('/login');
  expect(localStorage.getItem('jwtToken')).toBeNull();
});

// 2.3: navbar

test('[add-auth#2.3] a visitor sees Ana Sayfa, Giriş Yap and Kayıt Ol in the navbar', async () => {
  await openApp('/');

  await waitFor(() =>
    expect(navLinks()).toEqual(
      expect.arrayContaining([
        { text: 'Ana Sayfa', href: '/' },
        { text: 'Giriş Yap', href: '/login' },
        { text: 'Kayıt Ol', href: '/register' },
      ]),
    ),
  );
});

test('[add-auth#2.3] a signed in user sees Ana Sayfa and the username link in the navbar', async () => {
  signedIn();
  await openApp('/');

  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'jake', href: '/profile/jake' }));
  expect(navLinks()).toContainEqual({ text: 'Ana Sayfa', href: '/' });
  expect(navLinks().map((link) => link.text)).not.toContain('Giriş Yap');
  expect(navLinks().map((link) => link.text)).not.toContain('Kayıt Ol');
});

test('[add-auth#2.3] the footer keeps showing the API version next to the new navbar', async () => {
  await openApp('/login');

  expect(await screen.findByText('API 0.1.0')).toBeTruthy();
  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'Kayıt Ol', href: '/register' }));
});

// 2.4: window.__conduit_debug__

test('[add-auth#2.4] the debug interface reports an anonymous visitor', async () => {
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  expect(debug().getToken()).toBeNull();
  expect(debug().getCurrentUser()).toBeNull();
});

test('[add-auth#2.4] the debug interface reports the signed in user', async () => {
  signedIn();
  await openApp('/');

  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));
  expect(debug().getToken()).toBe(jake.token);
  expect(debug().getCurrentUser()).toEqual(jake);
});

test('[add-auth#2.4] the debug interface follows a login made from the form', async () => {
  on('POST /api/users/login', () => json(200, { user: jake }));
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/login');

  fill('email', 'jake@jake.jake');
  fill('password', 'jakejake');
  press('Giriş Yap');

  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));
  expect(debug().getToken()).toBe(jake.token);
  expect(debug().getCurrentUser()).toEqual(jake);
});

// 2.5: unit test görevi; parçaları birlikte çalıştıran akış

test('[add-auth#2.5] a session created by registering survives a reload', async () => {
  on('POST /api/users', () => json(201, { user: jake }));
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/register');

  fill('username', 'jake');
  fill('email', 'jake@jake.jake');
  fill('password', 'jakejake');
  press('Kayıt Ol');
  await waitFor(() => expect(localStorage.getItem('jwtToken')).toBe(jake.token));

  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  calls = [];
  await openApp('/');

  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'jake', href: '/profile/jake' }));
  expect(debug().getAuthState()).toBe('authenticated');
  expect(callsTo('GET /api/user')[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});
