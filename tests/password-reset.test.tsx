// add-password-reset unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pageReady } from './page-ready';

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = () => Response | Promise<Response>;

const SENT = 'Bu e-postaya ait bir hesap varsa yenileme bağlantısı gönderdik.';
const RESET_DONE = 'Şifreniz yenilendi. Yeni şifrenizle giriş yapın.';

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

const address = () => screen.getByTestId('location').textContent;

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

function fill(name: string, value: string) {
  const input = document.querySelector(`input[name="${name}"]`);
  expect(input, `input[name="${name}"]`).not.toBeNull();
  fireEvent.change(input!, { target: { value } });
}

const press = (name: 'Yenileme bağlantısı gönder' | 'Şifreyi yenile') =>
  fireEvent.click(screen.getByRole('button', { name }));

const forgotLink = () => screen.getByRole('link', { name: 'Şifremi unuttum' });

// 2.1: /login sayfasındaki link

test('[add-password-reset#2.1] /login has a "Şifremi unuttum" link to /forgot-password', async () => {
  await openApp('/login');

  expect(forgotLink().getAttribute('href')).toBe('/forgot-password');
});

test('[add-password-reset#2.1] the link opens the forgot password form', async () => {
  await openApp('/login');

  fireEvent.click(forgotLink());

  await waitFor(() => expect(address()).toBe('/forgot-password'));
  expect(await screen.findByRole('button', { name: 'Yenileme bağlantısı gönder' })).toBeTruthy();
  expect(document.querySelector('input[name="email"]')).not.toBeNull();
});

// 2.2: /forgot-password

test('[add-password-reset#2.2] submitting the email requests a link and shows the success text', async () => {
  on('POST /api/users/password-reset', noContent);
  await openApp('/forgot-password');

  expect(screen.queryByText(SENT)).toBeNull();
  fill('email', 'jake@jake.jake');
  press('Yenileme bağlantısı gönder');

  expect(await screen.findByText(SENT)).toBeTruthy();
  const requests = callsTo('POST /api/users/password-reset');
  expect(requests).toHaveLength(1);
  expect(requests[0].headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(requests[0].body)).toEqual({ user: { email: 'jake@jake.jake' } });
  expect(errorMessages()).toEqual([]);
});

test('[add-password-reset#2.2] an empty email is sent to the API and its error is listed', async () => {
  on('POST /api/users/password-reset', () =>
    json(422, { errors: { email: ["can't be blank"] } }),
  );
  await openApp('/forgot-password');

  press('Yenileme bağlantısı gönder');

  await waitFor(() => expect(errorMessages()).toEqual(['E-posta boş bırakılamaz']));
  expect(callsTo('POST /api/users/password-reset')).toHaveLength(1);
  expect(screen.queryByText(SENT)).toBeNull();
});

test('[add-password-reset#2.2] the browser does not block submitting a malformed email', async () => {
  on('POST /api/users/password-reset', () => json(422, { errors: { email: ['is invalid'] } }));
  await openApp('/forgot-password');

  fill('email', 'not-an-email');
  press('Yenileme bağlantısı gönder');

  await waitFor(() => expect(errorMessages()).toEqual(['E-posta geçersiz']));
  expect(callsTo('POST /api/users/password-reset')).toHaveLength(1);
});

// 2.3: /reset-password

test('[add-password-reset#2.3] a new password is sent with the token and /login shows the success text', async () => {
  on('PUT /api/users/password-reset', noContent);
  await openApp('/reset-password?token=abc-DEF_123');

  fill('password', 'newpassword');
  press('Şifreyi yenile');

  await waitFor(() => expect(address()).toBe('/login'));
  expect(await screen.findByText(RESET_DONE)).toBeTruthy();
  const requests = callsTo('PUT /api/users/password-reset');
  expect(requests).toHaveLength(1);
  expect(requests[0].headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(requests[0].body)).toEqual({
    user: { token: 'abc-DEF_123', password: 'newpassword' },
  });
});

test('[add-password-reset#2.3] an invalid token is listed and the visitor stays on /reset-password', async () => {
  on('PUT /api/users/password-reset', () => json(422, { errors: { token: ['is invalid'] } }));
  await openApp('/reset-password?token=not-a-real-token');

  fill('password', 'newpassword');
  press('Şifreyi yenile');

  await waitFor(() => expect(errorMessages()).toEqual(['Şifre yenileme bağlantısı geçersiz ya da süresi dolmuş']));
  expect(address()).toBe('/reset-password');
  expect(screen.queryByText(RESET_DONE)).toBeNull();
});

test('[add-password-reset#2.3] an empty password is sent to the API and its error is listed', async () => {
  on('PUT /api/users/password-reset', () =>
    json(422, { errors: { password: ["can't be blank"] } }),
  );
  await openApp('/reset-password?token=abc-DEF_123');

  press('Şifreyi yenile');

  await waitFor(() => expect(errorMessages()).toEqual(['Şifre boş bırakılamaz']));
  expect(callsTo('PUT /api/users/password-reset')).toHaveLength(1);
  expect(address()).toBe('/reset-password');
});

// 2.4: unit test görevi; link ve iki sayfayı birlikte çalıştıran akış

test('[add-password-reset#2.4] a visitor goes from /login to requesting a reset link', async () => {
  on('POST /api/users/password-reset', noContent);
  await openApp('/login');

  fireEvent.click(forgotLink());
  await waitFor(() => expect(address()).toBe('/forgot-password'));
  await screen.findByRole('button', { name: 'Yenileme bağlantısı gönder' });
  fill('email', 'jake@jake.jake');
  press('Yenileme bağlantısı gönder');

  expect(await screen.findByText(SENT)).toBeTruthy();
  expect(callsTo('POST /api/users/password-reset')).toHaveLength(1);
});
