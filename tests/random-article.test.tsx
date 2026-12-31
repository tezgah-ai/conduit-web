// add-random-article unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css (`styles-cascade.ts`) üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { pageReady } from './page-ready';
import { styleOf } from './styles-cascade';

const BUTTON = 'Şansıma';
const NOTHING_LEFT = 'Açacak yazı kalmadı.';
const FAILED = 'İstek tamamlanamadı';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const preview = (slug: string, title: string) => ({
  slug,
  title,
  description: 'Kısa açıklama',
  tagList: ['dragons'],
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  author: { username: 'anna', bio: null, image: null, following: false },
});

const lucky = preview('sansli-yazi', 'Şanslı yazı');
const listed = preview('listedeki-yazi', 'Listedeki yazı');

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const found = () => json({ article: lucky });
const none = () => json({ article: null });
const serverError = () => json({ errors: { body: ['server error'] } }, 500);

type Reply = () => Response | Promise<Response>;

let reply: Reply;
let randomRequests: { method: string; authorization: string | null }[];
let path: string;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const { pathname } = new URL(request ? request.url : String(input), 'http://localhost');
  if (pathname === '/api/random-article') {
    const headers = new Headers(init?.headers ?? request?.headers);
    randomRequests.push({
      method: init?.method ?? request?.method ?? 'GET',
      authorization: headers.get('Authorization'),
    });
    // Gerçek fetch gibi: istek iptal edilirse promise reddedilir.
    const signal = init?.signal ?? request?.signal;
    return Promise.race([
      Promise.resolve(reply()),
      new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }),
    ]);
  }
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user: jake });
  // add-saved-searches: oturumlu `/` sayfası kayıtlı aramaları da ister.
  if (pathname === '/api/user/saved-searches') return json({ savedSearches: [] });
  if (pathname === '/api/tags') return json({ tags: ['dragons'] });
  if (pathname === '/api/articles' || pathname === '/api/articles/feed') {
    return json({ articles: [listed], articlesCount: 1 });
  }
  for (const article of [lucky, listed]) {
    if (pathname === `/api/articles/${article.slug}`) {
      return json({ article: { ...article, body: 'Metin' } });
    }
    if (pathname === `/api/articles/${article.slug}/comments`) return json({ comments: [] });
  }
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

beforeEach(() => {
  reply = found;
  randomRequests = [];
  path = '';
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function LocationProbe() {
  const { pathname, search } = useLocation();
  path = pathname + search;
  return null;
}

const signIn = () => localStorage.setItem('jwtToken', jake.token);

async function openApp(address = '/') {
  render(
    <MemoryRouter initialEntries={[address]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await screen.findByText('API 0.1.0');
  if (localStorage.getItem('jwtToken')) await screen.findByRole('link', { name: 'Akışım' });
  await pageReady();
  await screen.findAllByText(listed.title);
  await screen.findAllByRole('link', { name: /^dragons/ });
}

const button = () => screen.getByRole<HTMLButtonElement>('button', { name: BUTTON });
const queryButton = () => screen.queryByRole('button', { name: BUTTON });
const press = () => fireEvent.click(button());

// Cevabı testin istediği anda veren istek.
function held() {
  let release!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => {
    release = resolve;
  });
  reply = () => promise;
  return async (response: Response) => {
    await act(async () => {
      release(response);
      // Cevap gövdesinin okunması ve ardından gelen güncellemeler beklenir.
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  };
}

async function expectArticleOpened() {
  await waitFor(() => expect(path).toBe(`/article/${lucky.slug}`));
  await pageReady();
  expect(await screen.findByRole('heading', { name: lucky.title })).toBeTruthy();
}

// 2.1: istek ve token

test('[add-random-article#2.1] a visitor sends GET /api/random-article without an Authorization header', async () => {
  await openApp();
  press();

  await waitFor(() => expect(randomRequests).toHaveLength(1));
  expect(randomRequests[0]).toEqual({ method: 'GET', authorization: null });
});

test('[add-random-article#2.1] a signed-in reader sends the stored token with the request', async () => {
  signIn();
  await openApp();
  press();

  await waitFor(() => expect(randomRequests).toHaveLength(1));
  expect(randomRequests[0]).toEqual({ method: 'GET', authorization: `Token ${jake.token}` });
});

// 2.2: düğmenin yeri

test('[add-random-article#2.2] a visitor sees the button on every home address, above the feed tabs', async () => {
  for (const address of ['/', '/?feed=popular', '/?q=yazi']) {
    await openApp(address);

    const tab = screen.getByRole('link', { name: 'Genel Akış' });
    expect(
      button().compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING,
      address,
    ).toBeTruthy();
    cleanup();
  }
});

test('[add-random-article#2.2] a signed-in reader sees the button on all three tabs', async () => {
  signIn();
  for (const address of ['/', '/?feed=following', '/?feed=popular']) {
    await openApp(address);

    expect(button().disabled, address).toBe(false);
    cleanup();
  }
});

test('[add-random-article#2.2] the tag page has no button, also when reached from the home page', async () => {
  await openApp();
  expect(queryButton()).not.toBeNull();

  fireEvent.click(screen.getByRole('link', { name: /^dragons/ }));

  await waitFor(() => expect(path).toBe('/tag/dragons'));
  expect(queryButton()).toBeNull();
  cleanup();

  await openApp('/tag/dragons');
  expect(queryButton()).toBeNull();
});

test('[add-random-article#2.2] the button uses the existing button style and has no width that overflows 360 px', async () => {
  await openApp();
  const width = 360;

  expect(styleOf(button(), 'min-height', { width })).toBe('44px');
  expect(styleOf(button(), 'display', { width })).not.toBe('none');
  for (let element: Element | null = button(); element; element = element.parentElement) {
    for (const property of ['width', 'min-width']) {
      const pixels = /^([\d.]+)px$/.exec(styleOf(element, property, { width }) ?? '')?.[1];
      expect(Number(pixels ?? 0), `${element.tagName} ${property}`).toBeLessThanOrEqual(width);
    }
  }
});

// 2.3: yönlendirme ve mesajlar

test('[add-random-article#2.3] pressing the button opens the page of the returned article', async () => {
  await openApp();
  press();

  await expectArticleOpened();
});

test('[add-random-article#2.3] a null article shows the message and keeps the address', async () => {
  signIn();
  reply = none;
  await openApp('/?feed=popular');
  expect(screen.queryByText(NOTHING_LEFT)).toBeNull();
  press();

  expect(await screen.findByText(NOTHING_LEFT)).toBeTruthy();
  expect(path).toBe('/?feed=popular');
  expect(screen.queryByText(FAILED)).toBeNull();
});

test('[add-random-article#2.3] a server error or a network failure shows the error and the button can be pressed again', async () => {
  const failures: Reply[] = [serverError, () => Promise.reject(new TypeError('network'))];
  for (const failure of failures) {
    reply = failure;
    await openApp();
    press();

    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(path).toBe('/');
    expect(screen.queryByText(NOTHING_LEFT)).toBeNull();
    expect(button().disabled).toBe(false);
    cleanup();
  }
});

test('[add-random-article#2.3] a new press clears the previous message before the answer arrives', async () => {
  reply = none;
  await openApp();
  press();
  await screen.findByText(NOTHING_LEFT);

  let answer = held();
  press();
  expect(screen.queryByText(NOTHING_LEFT)).toBeNull();
  await answer(serverError());
  expect(await screen.findByText(FAILED)).toBeTruthy();

  answer = held();
  press();
  expect(screen.queryByText(FAILED)).toBeNull();
  await answer(none());
  expect(await screen.findByText(NOTHING_LEFT)).toBeTruthy();
  expect(screen.queryByText(FAILED)).toBeNull();
});

// 2.4: süren istek ve sayfadan ayrılma

test('[add-random-article#2.4] the button is disabled while the request is in progress and enabled after it', async () => {
  const answer = held();
  await openApp();
  press();

  expect(button().disabled).toBe(true);
  press();
  expect(randomRequests).toHaveLength(1);

  await answer(none());
  expect(button().disabled).toBe(false);
});

const departures: [string, () => HTMLElement, string][] = [
  ['the login page', () => screen.getByRole('link', { name: 'Giriş Yap' }), '/login'],
  ['a tag page', () => screen.getByRole('link', { name: /^dragons/ }), '/tag/dragons'],
  [
    'another article',
    () => screen.getByRole('link', { name: new RegExp(listed.title) }),
    `/article/${listed.slug}`,
  ],
];

for (const [name, link, target] of departures) {
  test(`[add-random-article#2.4] no redirect when the reader leaves for ${name} before the answer`, async () => {
    const answer = held();
    await openApp();
    press();
    expect(randomRequests).toHaveLength(1);

    fireEvent.click(link());
    await waitFor(() => expect(path).toBe(target));
    await pageReady();
    await answer(found());

    expect(path).toBe(target);
  });
}

// 2.5: çift basma ve yönlendirme birlikte

test('[add-random-article#2.5] pressing twice sends one request and then opens the article', async () => {
  const answer = held();
  await openApp();
  press();
  press();
  expect(randomRequests).toHaveLength(1);

  await answer(found());

  await expectArticleOpened();
  expect(randomRequests).toHaveLength(1);
});
