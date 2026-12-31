// show-settings-save-errors unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. jsdom kaydırma yapmadığı için hata listesinin görünüm alanına
// getirilmesi `scrollIntoView` çağrısından sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const links = [1, 2, 3, 4, 5].map((n) => ({ name: `Site ${n}`, url: `https://example.com/${n}` }));

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: null,
  token: 'header.payload.signature',
  links,
};

const FAILED = 'İstek tamamlanamadı';

type Handler = (body: string) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const invalidUrl = () => json(422, { errors: { linkUrl: ['is invalid'] } });
const takenName = () => json(409, { errors: { username: ['has already been taken'] } });
const serverError = () => json(500, {});
const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));
// Sunucunun cevabı forma yansıdığında kaydın bittiği anlaşılsın diye `bio` değiştirilerek döner.
const saved: Handler = (body) =>
  json(200, { user: { ...jake, bio: `${JSON.parse(body).user.bio} (kaydedildi)` } });

let routes: Record<string, Handler>;
let puts: number;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if (method === 'PUT' && url.pathname === '/api/user') puts += 1;
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler(String(init?.body ?? '')) : new Response('not found', { status: 404 });
}

beforeEach(() => {
  routes = {};
  puts = 0;
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/user', () => json(200, { user: jake }));
  on('GET /api/user/deleted-articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/tags/muted', () => json(200, { tags: [] }));
  on('GET /api/user/muted-authors', () => json(200, { authors: [] }));
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function watchScrolling() {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

  return {
    reset() {
      scrolled.length = 0;
      scrollTo.mockClear();
      scrollBy.mockClear();
    },
    // Listenin kendisi, bir satırı ya da formu içermeyen dar bir sarmalayıcısı kaydırılmış olmalı.
    revealed(list: Element) {
      return scrolled.some(
        (element) =>
          list.contains(element) || (element.contains(list) && !element.querySelector('form')),
      );
    },
    untouched() {
      return (
        scrolled.length === 0 &&
        scrollTo.mock.calls.length === 0 &&
        scrollBy.mock.calls.length === 0
      );
    },
  };
}

type Scrolling = ReturnType<typeof watchScrolling>;

const input = (selector: string) => {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};
const username = () => input('input[name="username"]');
const bio = () => input('textarea[name="bio"]');
const lastUrl = () => screen.getAllByLabelText<HTMLInputElement>('Web adresi')[4];

const fill = (element: Element, value: string) => fireEvent.change(element, { target: { value } });

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));

const errorList = () => document.querySelector<HTMLElement>('ul.error-messages');

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

async function openSettings() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(username().value).toBe(jake.username));
  await settle();
}

async function expectRevealed(scrolling: Scrolling, message: string) {
  await waitFor(() => {
    const list = errorList();
    expect(list?.textContent).toContain(message);
    expect(scrolling.revealed(list!)).toBe(true);
  });
}

// --- 1.1: reddedilen kayıtta hata listesi görünüm alanına gelir ---

test('[show-settings-save-errors#1.1] a rejected save brings the profile error list into view', async () => {
  on('PUT /api/user', invalidUrl);
  const scrolling = watchScrolling();
  await openSettings();
  fill(lastUrl(), 'example.com');
  scrolling.reset();

  save();

  await expectRevealed(scrolling, 'Web adresi geçersiz');
});

test('[show-settings-save-errors#1.1] the same error a second time brings the list into view again', async () => {
  on('PUT /api/user', takenName);
  const scrolling = watchScrolling();
  await openSettings();
  fill(username(), 'anna');
  save();
  await expectRevealed(scrolling, 'Kullanıcı adı zaten kullanılıyor');
  await settle();
  scrolling.reset();

  save();

  await waitFor(() => expect(puts).toBe(2));
  await expectRevealed(scrolling, 'Kullanıcı adı zaten kullanılıyor');
});

// --- 1.2: başarılı kayıt ve ilk açılış kaydırmaz; reddedilen kayıtta yazılanlar kalır ---

test('[show-settings-save-errors#1.2] opening the settings page does not scroll', async () => {
  const scrolling = watchScrolling();

  await openSettings();

  expect(scrolling.untouched()).toBe(true);
});

test('[show-settings-save-errors#1.2] a successful save does not scroll', async () => {
  on('PUT /api/user', saved);
  const scrolling = watchScrolling();
  await openSettings();
  fill(bio(), 'I like to skateboard');
  scrolling.reset();

  save();

  await waitFor(() => expect(bio().value).toBe('I like to skateboard (kaydedildi)'));
  await settle();
  expect(scrolling.untouched()).toBe(true);
});

test('[show-settings-save-errors#1.2] a rejected save keeps everything typed in the form', async () => {
  on('PUT /api/user', takenName);
  watchScrolling();
  await openSettings();
  fill(username(), 'anna');
  fill(bio(), 'I like to skateboard');
  fill(lastUrl(), 'example.com');

  save();

  await waitFor(() =>
    expect(errorList()?.textContent).toContain('Kullanıcı adı zaten kullanılıyor'),
  );
  await settle();
  expect(username().value).toBe('anna');
  expect(bio().value).toBe('I like to skateboard');
  expect(lastUrl().value).toBe('example.com');
});

// --- 1.3: sunucu hatası ve hatadan sonraki başarılı kayıt ---

test.each([
  { failure: 'a 500 response', handler: serverError },
  { failure: 'an unreachable server', handler: unreachable },
])(
  '[show-settings-save-errors#1.3] $failure brings the error list into view and keeps the bio',
  async ({ handler }) => {
    on('PUT /api/user', handler);
    const scrolling = watchScrolling();
    await openSettings();
    fill(bio(), 'I like to skateboard');
    scrolling.reset();

    save();

    await expectRevealed(scrolling, FAILED);
    expect(bio().value).toBe('I like to skateboard');
  },
);

test('[show-settings-save-errors#1.3] a successful save after a rejected one does not scroll', async () => {
  on('PUT /api/user', serverError);
  const scrolling = watchScrolling();
  await openSettings();
  fill(bio(), 'I like to skateboard');
  save();
  await expectRevealed(scrolling, FAILED);
  await settle();
  on('PUT /api/user', saved);
  scrolling.reset();

  save();

  await waitFor(() => expect(bio().value).toBe('I like to skateboard (kaydedildi)'));
  await settle();
  expect(errorList()).toBeNull();
  expect(scrolling.untouched()).toBe(true);
});
