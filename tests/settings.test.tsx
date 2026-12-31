// add-profile-settings unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve window.__conduit_debug__ üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';
import { shownText } from './shown-text';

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

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: 'https://example.com/jake.png',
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
  return handler ? handler(call) : new Response('not found', { status: 404 });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/user/deleted-articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/tags/muted', () => json(200, { tags: [] }));
  on('GET /api/user/muted-authors', () => json(200, { authors: [] }));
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

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const debug = () => (window as unknown as { __conduit_debug__: ConduitDebug }).__conduit_debug__;

const address = () => screen.getByTestId('location').textContent;

const navLinks = () =>
  Array.from(document.querySelectorAll('nav.navbar a')).map((link) => ({
    text: shownText(link),
    href: link.getAttribute('href'),
  }));

const navTexts = () => navLinks().map((link) => link.text);

const avatar = () => document.querySelector('nav.navbar img.user-pic')?.getAttribute('src');

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

const selectors = {
  image: 'input[name="image"]',
  username: 'input[name="username"]',
  bio: 'textarea[name="bio"]',
  email: 'input[name="email"]',
  password: 'input[name="password"]',
};

type Field = keyof typeof selectors;

function field(name: Field) {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selectors[name]);
  expect(element, selectors[name]).not.toBeNull();
  return element!;
}

const fill = (name: Field, value: string) => fireEvent.change(field(name), { target: { value } });

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));

const logout = () =>
  fireEvent.click(screen.getByRole('button', { name: /Çıkış Yap/ }));

// Sahte API: PUT /api/user gönderilen alanları saklar, GET /api/user güncel kullanıcıyı döner.
function signedIn(user: User = jake) {
  let current = { ...user };
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user: current }));
  on('PUT /api/user', (call) => {
    const { password: _password, ...changes } = JSON.parse(call.body).user;
    current = { ...current, ...changes };
    current.bio = current.bio || null;
    current.image = current.image || null;
    return json(200, { user: current });
  });
}

const sentUser = () => {
  const puts = callsTo('PUT /api/user');
  return JSON.parse(puts[puts.length - 1].body).user;
};

async function openSettings(user: User = jake) {
  signedIn(user);
  await openApp('/settings');
  await waitFor(() => expect(field('username').value).toBe(user.username));
}

// 2.1: API client ve oturum state'i

test('[add-profile-settings#2.1] saving sends PUT /api/user with the token and a JSON body', async () => {
  await openSettings();

  fill('username', 'jacob');
  fill('email', 'jacob@jake.jake');
  fill('bio', 'I like to skateboard');
  fill('image', 'https://example.com/jacob.png');
  save();

  await waitFor(() => expect(callsTo('PUT /api/user')).toHaveLength(1));
  const [call] = callsTo('PUT /api/user');
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(sentUser()).toMatchObject({
    username: 'jacob',
    email: 'jacob@jake.jake',
    bio: 'I like to skateboard',
    image: 'https://example.com/jacob.png',
  });
});

test('[add-profile-settings#2.1] the session holds the updated user after saving', async () => {
  await openSettings();

  fill('username', 'jacob');
  fill('bio', 'I like to skateboard');
  save();

  await waitFor(() =>
    expect(debug().getCurrentUser()).toMatchObject({
      username: 'jacob',
      bio: 'I like to skateboard',
    }),
  );
  expect(debug().getAuthState()).toBe('authenticated');
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
});

// 2.2: /settings sayfası

test('[add-profile-settings#2.2] the form opens filled with the current user and an empty password', async () => {
  await openSettings();

  expect(field('username').value).toBe(jake.username);
  expect(field('email').value).toBe(jake.email);
  expect(field('bio').value).toBe(jake.bio);
  expect(field('image').value).toBe(jake.image);
  expect(field('password').value).toBe('');
  expect(field('password').getAttribute('type')).toBe('password');
  expect(screen.getByRole('button', { name: 'Ayarları Kaydet' })).toBeTruthy();
});

test('[add-profile-settings#2.2] null bio and image are shown as empty fields', async () => {
  await openSettings({ ...jake, bio: null, image: null });

  expect(field('bio').value).toBe('');
  expect(field('image').value).toBe('');
});

test('[add-profile-settings#2.2] saving stays on /settings and updates the form and navbar', async () => {
  await openSettings();

  fill('username', 'jacob');
  fill('bio', 'I like to skateboard');
  fill('image', 'https://example.com/jacob.png');
  save();

  await waitFor(() =>
    expect(navLinks()).toContainEqual({ text: 'jacob', href: '/profile/jacob' }),
  );
  expect(avatar()).toBe('https://example.com/jacob.png');
  expect(address()).toBe('/settings');
  expect(field('username').value).toBe('jacob');
  expect(field('bio').value).toBe('I like to skateboard');
  expect(field('image').value).toBe('https://example.com/jacob.png');
});

test('[add-profile-settings#2.2] an empty password is not sent', async () => {
  await openSettings();

  fill('bio', 'I like to skateboard');
  save();

  await waitFor(() => expect(callsTo('PUT /api/user')).toHaveLength(1));
  expect(sentUser()).not.toHaveProperty('password');
});

test('[add-profile-settings#2.2] a new password is sent and the password field is cleared', async () => {
  await openSettings();

  fill('password', 'newpassword');
  save();

  await waitFor(() => expect(callsTo('PUT /api/user')).toHaveLength(1));
  expect(sentUser().password).toBe('newpassword');
  await waitFor(() => expect(field('password').value).toBe(''));
});

test('[add-profile-settings#2.2] clearing the image shows the initial avatar in the navbar', async () => {
  await openSettings();

  fill('image', '');
  save();

  await waitFor(() => expect(avatarLetter(avatar())).toBe('J'));
  expect(['', null]).toContain(sentUser().image);
});

test('[add-profile-settings#2.2] API errors are listed and the session keeps the old user', async () => {
  await openSettings();
  on('PUT /api/user', () =>
    json(409, {
      errors: { username: ['has already been taken'], email: ['has already been taken'] },
    }),
  );

  fill('username', 'anna');
  fill('email', 'anna@anna.anna');
  save();

  await waitFor(() => expect(errorMessages()).toHaveLength(2));
  expect(errorMessages()).toEqual(
    expect.arrayContaining([
      'Kullanıcı adı zaten kullanılıyor',
      'E-posta zaten kullanılıyor',
    ]),
  );
  expect(address()).toBe('/settings');
  expect(navLinks()).toContainEqual({ text: 'jake', href: '/profile/jake' });
  expect(debug().getCurrentUser()).toEqual(jake);
});

// 2.3: logout

test('[add-profile-settings#2.3] logout removes the token and opens the home page as a visitor', async () => {
  await openSettings();

  logout();

  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  await waitFor(() => expect(address()).toBe('/'));
  expect(localStorage.getItem('jwtToken')).toBeNull();
  expect(debug().getCurrentUser()).toBeNull();
  expect(navLinks()).toContainEqual({ text: 'Giriş Yap', href: '/login' });
  expect(navTexts()).not.toContain('Ayarlar');
  expect(navTexts()).not.toContain('jake');
});

// 2.4: /settings erişim kuralı

test('[add-profile-settings#2.4] a visitor opening /settings is sent to /login', async () => {
  await openApp('/settings');

  await waitFor(() => expect(address()).toBe('/login'));
  expect(await screen.findByRole('heading', { level: 1, name: 'Giriş Yap' })).toBeTruthy();
});

test('[add-profile-settings#2.4] an invalid stored token leads to /login', async () => {
  localStorage.setItem('jwtToken', 'abc.def.ghi');
  on('GET /api/user', () => json(401, { errors: { token: ['is invalid'] } }));
  await openApp('/settings');

  await waitFor(() => expect(address()).toBe('/login'));
  expect(localStorage.getItem('jwtToken')).toBeNull();
});

test('[add-profile-settings#2.4] there is no redirect or form while the session is loading', async () => {
  localStorage.setItem('jwtToken', jake.token);
  let respond!: (response: Response) => void;
  on('GET /api/user', () => new Promise<Response>((resolve) => (respond = resolve)));
  await openApp('/settings');

  await waitFor(() => expect(callsTo('GET /api/user').length).toBeGreaterThan(0));
  expect(address()).toBe('/settings');
  expect(document.querySelector(selectors.email)).toBeNull();

  respond(json(200, { user: jake }));

  await waitFor(() => expect(field('username').value).toBe('jake'));
  expect(address()).toBe('/settings');
});

test('[add-profile-settings#2.4] an unverifiable session keeps /settings without a form until a reload succeeds', async () => {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => new Response('boom', { status: 500 }));
  await openApp('/settings');

  await waitFor(() => expect(debug().getAuthState()).toBe('unavailable'));
  expect(address()).toBe('/settings');
  expect(document.querySelector(selectors.email)).toBeNull();
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);

  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  signedIn();
  await openApp('/settings');

  await waitFor(() => expect(field('email').value).toBe(jake.email));
});

// 2.5: navbar

test('[add-profile-settings#2.5] the Ayarlar link of a signed in user opens the settings page', async () => {
  signedIn();
  await openApp('/');

  await waitFor(() => expect(navLinks()).toContainEqual({ text: 'Ayarlar', href: '/settings' }));
  fireEvent.click(screen.getByRole('link', { name: 'Ayarlar' }));

  await waitFor(() => expect(address()).toBe('/settings'));
  await waitFor(() => expect(field('username').value).toBe('jake'));
});
