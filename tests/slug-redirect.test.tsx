// update-slug-on-title-change unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

// Başlığı değiştirilmiş makale: API eski `slug` ile de güncel makaleyi döner.
const oldSlug = 'how-to-train-your-dragon';

const renamed = {
  slug: 'how-to-tame-your-dragon',
  title: 'How to tame your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;
let navigateTo: (to: string | number) => unknown;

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

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  for (const slug of [oldSlug, renamed.slug]) {
    on(`GET /api/articles/${slug}`, () => json(200, { article: renamed }));
    on(`GET /api/articles/${slug}/comments`, () => json(200, { comments: [] }));
  }
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
}

// Geçmiş: önce ana sayfa, sonra açılan adres.
async function openFromHome(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    navigateTo = useNavigate() as (to: string | number) => unknown;
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={['/', path]} initialIndex={1}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const heading = () => document.querySelector('.article-page h1')?.textContent;

const titleValue = () => document.querySelector<HTMLInputElement>('input[name="title"]')?.value;

async function goBack() {
  await act(async () => {
    await navigateTo(-1);
  });
}

test('[update-slug-on-title-change#2.1] an old article link shows the article at its current address', async () => {
  await openFromHome(`/article/${oldSlug}`);

  await waitFor(() => expect(address()).toBe(`/article/${renamed.slug}`));
  await waitFor(() => expect(heading()).toBe(renamed.title));
});

test('[update-slug-on-title-change#2.1] the article address is replaced without a new history entry', async () => {
  await openFromHome(`/article/${oldSlug}`);
  await waitFor(() => expect(address()).toBe(`/article/${renamed.slug}`));

  await goBack();

  await waitFor(() => expect(address()).toBe('/'));
});

test('[update-slug-on-title-change#2.2] an old editor link fills the form at its current address', async () => {
  signedIn();
  await openFromHome(`/editor/${oldSlug}`);

  await waitFor(() => expect(address()).toBe(`/editor/${renamed.slug}`));
  await waitFor(() => expect(titleValue()).toBe(renamed.title));
});

test('[update-slug-on-title-change#2.2] the editor address is replaced without a new history entry', async () => {
  signedIn();
  await openFromHome(`/editor/${oldSlug}`);
  await waitFor(() => expect(address()).toBe(`/editor/${renamed.slug}`));

  await goBack();

  await waitFor(() => expect(address()).toBe('/'));
});
