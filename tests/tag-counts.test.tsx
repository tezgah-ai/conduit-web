// add-tag-counts unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type ApiCall = { method: string; path: string; query: URLSearchParams };

type Handler = (call: ApiCall) => Response | Promise<Response>;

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
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
  };
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

// `tagCounts` verilmezse cevapta alan hiç bulunmaz.
const withTags = (tags: string[], tagCounts?: Record<string, number>) =>
  on('GET /api/tags', () => json(200, { tags, tagCounts }));

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  withTags([]);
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
    const { pathname, search } = useLocation();
    return <output data-testid="location">{pathname + search}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const sidebarLinks = () =>
  Array.from(document.querySelectorAll('.sidebar .tag-list a.tag-pill'));

const linkTexts = () => sidebarLinks().map((link) => link.textContent?.trim());

const linkTargets = () => sidebarLinks().map((link) => link.getAttribute('href'));

const activeTabs = () =>
  Array.from(document.querySelectorAll('.feed-toggle a.active')).map((link) =>
    link.textContent?.trim(),
  );

// 2.1: etiket listesi `tagCounts` ile birlikte okunur

test('[add-tag-counts#2.1] each tag gets its own count from tagCounts, in the order of tags', async () => {
  withTags(['dragons', 'birds', 'training'], { training: 1, birds: 2, dragons: 12 });
  await openApp('/');

  await waitFor(() =>
    expect(linkTexts()).toEqual(['dragons (12)', 'birds (2)', 'training (1)']),
  );
});

// 2.2: kenar çubuğundaki linkler

test('[add-tag-counts#2.2] a sidebar tag link reads "dragons (3)" and points to the tag name only', async () => {
  withTags(['dragons'], { dragons: 3 });
  await openApp('/');

  await waitFor(() => expect(linkTexts()).toEqual(['dragons (3)']));
  expect(linkTargets()).toEqual(['/tag/dragons']);
});

test('[add-tag-counts#2.2] clicking a counted tag opens the tag page with the name as the tab', async () => {
  withTags(['dragons'], { dragons: 3 });
  await openApp('/');
  await waitFor(() => expect(linkTexts()).toEqual(['dragons (3)']));

  fireEvent.click(sidebarLinks()[0]);

  await waitFor(() => expect(address()).toBe('/tag/dragons'));
  await waitFor(() => expect(activeTabs()).toEqual(['dragons']));
});

// 2.3: gösterim, link adresi ve sayının gelmediği durum

test('[add-tag-counts#2.3] the link address encodes the tag name without the count', async () => {
  const tag = 'c# & d';
  withTags([tag], { [tag]: 4 });
  await openApp('/');

  await waitFor(() => expect(linkTexts()).toEqual([`${tag} (4)`]));
  expect(linkTargets()).toEqual([`/tag/${encodeURIComponent(tag)}`]);
});

test('[add-tag-counts#2.3] a tag missing from tagCounts shows only its name', async () => {
  withTags(['dragons', 'birds', 'constructor'], { dragons: 3 });
  await openApp('/');

  await waitFor(() => expect(linkTexts()).toEqual(['dragons (3)', 'birds', 'constructor']));
  expect(linkTargets()).toEqual(['/tag/dragons', '/tag/birds', '/tag/constructor']);
});

test('[add-tag-counts#2.3] a response without tagCounts shows only the tag names', async () => {
  withTags(['dragons', 'birds']);
  await openApp('/');

  await waitFor(() => expect(linkTexts()).toEqual(['dragons', 'birds']));
  expect(linkTargets()).toEqual(['/tag/dragons', '/tag/birds']);
});
