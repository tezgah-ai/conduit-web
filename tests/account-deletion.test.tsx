// add-account-deletion unit test'leri. Uygulamaya <App /> (router içinde), src/api, fetch,
// localStorage ve window.__conduit_debug__ üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { shownText } from './shown-text';

type ConduitDebug = {
  getAuthState(): 'authenticated' | 'unauthenticated' | 'unavailable' | 'loading';
  getCurrentUser(): unknown;
};

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: 'https://example.com/jake.png',
  token: 'header.payload.signature',
};

const PASSWORD = 'jakejake';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });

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
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/tags', () => json(200, { tags: [] }));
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

const navTexts = () =>
  Array.from(document.querySelectorAll('nav.navbar a'), (link) => shownText(link));

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  expect(element, `input[name="${name}"]`).not.toBeNull();
  return element!;
}

const fill = (name: string, value: string) =>
  fireEvent.change(input(name), { target: { value } });

const deleteButton = () =>
  screen.getByRole('button', { name: 'Hesabı Sil' }) as HTMLButtonElement;

// Sahte API: yalnızca doğru şifreyle hesabı siler.
const deleteHandler: Handler = (call) => {
  const password = call.body ? JSON.parse(call.body).user?.password : undefined;
  if (!password) return json(422, { errors: { password: ["can't be blank"] } });
  if (password !== PASSWORD) return json(422, { errors: { password: ['is invalid'] } });
  return noContent();
};

async function openSettings() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
  on('DELETE /api/user', deleteHandler);
  await openApp('/settings');
  await waitFor(() => expect(input('username').value).toBe(jake.username));
}

async function expectSignedOutAtHome() {
  await waitFor(() => expect(debug().getAuthState()).toBe('unauthenticated'));
  await waitFor(() => expect(address()).toBe('/'));
  expect(localStorage.getItem('jwtToken')).toBeNull();
  expect(debug().getCurrentUser()).toBeNull();
  expect(navTexts()).toContain('Giriş Yap');
  expect(navTexts()).not.toContain('Ayarlar');
  expect(navTexts()).not.toContain('jake');
}

// 2.1: API client

test('[add-account-deletion#2.1] deleteUser sends DELETE /api/user with the token and password', async () => {
  on('DELETE /api/user', noContent);
  const { deleteUser } = await import('../src/api');

  const result = await deleteUser(jake.token, PASSWORD);

  expect(result).toEqual({ ok: true });
  expect(callsTo('DELETE /api/user')).toHaveLength(1);
  const [call] = callsTo('DELETE /api/user');
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(call.body)).toEqual({ user: { password: PASSWORD } });
});

test('[add-account-deletion#2.1] deleteUser turns API errors into Turkish sentences', async () => {
  on('DELETE /api/user', () => json(422, { errors: { password: ['is invalid'] } }));
  const { deleteUser } = await import('../src/api');

  expect(await deleteUser(jake.token, 'wrong')).toEqual({
    ok: false,
    errors: ['Şifre geçersiz'],
  });
});

test('[add-account-deletion#2.1] deleteUser reports a failed request', async () => {
  on('DELETE /api/user', () => Promise.reject(new TypeError('network error')));
  const { deleteUser } = await import('../src/api');

  expect(await deleteUser(jake.token, PASSWORD)).toEqual({
    ok: false,
    errors: ['İstek tamamlanamadı'],
  });
});

// 2.2: /settings sayfasındaki silme formu

test('[add-account-deletion#2.2] the delete form is separate from the settings form', async () => {
  await openSettings();

  const password = input('currentPassword');
  expect(password.getAttribute('type')).toBe('password');
  expect(password.value).toBe('');
  const form = password.closest('form');
  expect(form).not.toBeNull();
  expect(form!.contains(deleteButton())).toBe(true);
  expect(form!.querySelector('input[name="username"]')).toBeNull();
});

test('[add-account-deletion#2.2] the page warns that deletion is permanent and removes content', async () => {
  await openSettings();

  const text = document.querySelector('.settings-page')!.textContent ?? '';
  expect(text).toMatch(/undone|permanent|irreversibl|cannot be|can['’]t be|geri alınamaz|kalıcı/i);
  expect(text).toMatch(/article|makale/i);
  expect(text).toMatch(/comment|yorum/i);
});

// 2.3: gönderim

test('[add-account-deletion#2.3] a successful deletion signs out and opens the home page', async () => {
  await openSettings();

  fill('currentPassword', PASSWORD);
  fireEvent.click(deleteButton());

  await expectSignedOutAtHome();
  expect(callsTo('DELETE /api/user')).toHaveLength(1);
  const [call] = callsTo('DELETE /api/user');
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(JSON.parse(call.body)).toEqual({ user: { password: PASSWORD } });
  expect(callsTo('PUT /api/user')).toHaveLength(0);
});

test('[add-account-deletion#2.3] a wrong password is listed and the session stays', async () => {
  await openSettings();

  fill('currentPassword', 'wrong');
  fireEvent.click(deleteButton());

  await waitFor(() => expect(errorMessages()).toContain('Şifre geçersiz'));
  expect(address()).toBe('/settings');
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
  expect(debug().getAuthState()).toBe('authenticated');
  expect(navTexts()).toContain('jake');
});

test('[add-account-deletion#2.3] an empty password shows the blank error', async () => {
  await openSettings();

  fireEvent.click(deleteButton());

  await waitFor(() => expect(errorMessages()).toContain('Şifre boş bırakılamaz'));
  expect(address()).toBe('/settings');
  expect(localStorage.getItem('jwtToken')).toBe(jake.token);
});

test('[add-account-deletion#2.3] the button is disabled while the request is pending', async () => {
  await openSettings();
  let respond!: (response: Response) => void;
  on('DELETE /api/user', () => new Promise<Response>((resolve) => (respond = resolve)));

  fill('currentPassword', 'wrong');
  fireEvent.click(deleteButton());

  await waitFor(() => expect(deleteButton().disabled).toBe(true));
  fireEvent.click(deleteButton());
  expect(callsTo('DELETE /api/user')).toHaveLength(1);

  respond(json(422, { errors: { password: ['is invalid'] } }));

  await waitFor(() => expect(deleteButton().disabled).toBe(false));
});

// 2.4: silme formunun uçtan uca akışı

test('[add-account-deletion#2.4] after a wrong password the user can retry and delete the account', async () => {
  await openSettings();

  fill('currentPassword', 'wrong');
  fireEvent.click(deleteButton());
  await waitFor(() => expect(errorMessages()).toContain('Şifre geçersiz'));
  await waitFor(() => expect(deleteButton().disabled).toBe(false));

  fill('currentPassword', PASSWORD);
  fireEvent.click(deleteButton());

  await expectSignedOutAtHome();
  expect(callsTo('DELETE /api/user')).toHaveLength(2);
});
