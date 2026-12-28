// add-not-found-page unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Handler = () => Response | Promise<Response>;

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : notFound();
}

beforeEach(() => {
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

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

const address = () => screen.getByTestId('location').textContent;

const screenElement = () => document.querySelector('.not-found-page');

const heading = () => screenElement()?.querySelector('h1')?.textContent?.trim();

const homeLink = () =>
  Array.from(screenElement()?.querySelectorAll('a') ?? []).find(
    (link) => link.textContent?.trim() === 'Ana sayfaya dön',
  );

async function expectNotFoundScreen() {
  await waitFor(() => expect(heading()).toBe('Sayfa bulunamadı'));
  expect(homeLink()).toBeTruthy();
}

test('[add-not-found-page#1.1] the screen has a heading and a primary button link to the home page', async () => {
  await openApp('/no-such-page');

  await expectNotFoundScreen();
  expect(homeLink()!.getAttribute('href')).toBe('/');
  expect(homeLink()!.classList.contains('btn')).toBe(true);
  expect(homeLink()!.classList.contains('btn-primary')).toBe(true);
});

test.each(['/no-such-page', '/profile/ada/no-such-tab', '/settings/no-such/deeper'])(
  '[add-not-found-page#1.2] the unknown address %s shows the screen under the navbar',
  async (path) => {
    await openApp(path);

    await expectNotFoundScreen();
    expect(document.querySelector('.navbar')).not.toBeNull();
    expect(address()).toBe(path);
  },
);

test('[add-not-found-page#1.2] a signed in user also sees the screen on an unknown address', async () => {
  signedIn();
  await openApp('/no-such-page');

  await expectNotFoundScreen();
  expect(address()).toBe('/no-such-page');
});

test('[add-not-found-page#1.3] a missing article shows the screen at its own address', async () => {
  await openApp('/article/no-such-article');

  await expectNotFoundScreen();
  expect(screen.queryByText('Makale bulunamadı')).toBeNull();
  expect(address()).toBe('/article/no-such-article');
});

test('[add-not-found-page#1.3] a signed in user sees the screen for a missing article', async () => {
  signedIn();
  await openApp('/article/no-such-article');

  await expectNotFoundScreen();
});

test('[add-not-found-page#1.3] the screen is not shown while the article is still loading', async () => {
  let respond!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  const request = vi.fn(() => pending);
  on('GET /api/articles/slow-article', request);
  await openApp('/article/slow-article');

  await waitFor(() => expect(request).toHaveBeenCalled());
  expect(screenElement()).toBeNull();

  respond(notFound());

  await expectNotFoundScreen();
});

test.each<[string, Handler]>([
  ['a server error', () => json(500, { errors: { server: ['error'] } })],
  [
    'a network error',
    () => {
      throw new TypeError('network');
    },
  ],
])(
  '[add-not-found-page#1.4] %s while loading an article keeps its message',
  async (_name, handler) => {
    on('GET /api/articles/broken-article', handler);
    await openApp('/article/broken-article');

    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
    expect(screenElement()).toBeNull();
    expect(screen.queryByText('Sayfa bulunamadı')).toBeNull();
  },
);
