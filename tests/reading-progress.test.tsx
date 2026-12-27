// add-reading-progress unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// DOM olayları ve tarayıcının ölçüm/kaydırma API'leri üzerinden erişir. jsdom yerleşim hesaplamadığı
// için ekran, gövdenin konumu ve kaydırma burada taklit edilir.
import { cleanup, fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir; okuyan anna'dır.
const longBody = Array.from({ length: 10 }, (_, index) => `Paragraf ${index + 1}`).join('\n\n');

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: longBody,
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// --- Yerleşim taklidi ---------------------------------------------------------------------------
// Ekran 720 px; gövde (`.article-content`) sayfa başından 320 px aşağıda başlar ve uzun makalede
// 4000 px'tir. Ekranın alt kenarı gövdenin %p'sine `scrollFor(p)` konumunda gelir.
// Testler aksini söylemedikçe ekran geniştir (1280 px): `İşlemler` çubuğu yandadır, alt kenarı
// örtmez. Dar ekranda (390 px) çubuk alta sabittir ve alt sınır çubuğun üst kenarıdır; bu sınır
// gövdenin %p'sine `narrowScrollFor(p)` konumunda gelir.
const WIDE = 1280;
const NARROW = 390;
// Stil dosyasındaki 57 px'ten bilerek farklı: ölçüm çubuğun gerçek yüksekliğini kullanmalı.
const BAR = 100;
const VIEWPORT = 720;
const BODY_TOP = 320;
const LONG = 4000;
const SHORT = 200;
const PAGE_HEIGHT = 8000; // etiketler ve yorumlar gövdeden sonra gelir
const scrollFor = (percent: number) => BODY_TOP + (LONG * percent) / 100 - VIEWPORT;
const narrowScrollFor = (percent: number) => scrollFor(percent) + BAR;

let screenWidth = WIDE;
let scrollTop = 0;
let bodyHeight = LONG;
let imagesLoaded = true;
let imageWaiters: (() => void)[] = [];
let restores: (() => void)[] = [];

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

const inToolbar = (element: Element) =>
  element.closest('[role="toolbar"][aria-label="İşlemler"]') !== null;

// `İşlemler` çubuğunun ekrandaki yeri; kaydırmayla değişmez.
function toolbarBox(): { top: number; height: number } {
  return screenWidth < 1100 ? { top: VIEWPORT - BAR, height: BAR } : { top: 24, height: 300 };
}

// Gövdedeki bir öğenin sayfa başına göre konumu; paragraflar gövdeyi eşit böler.
function box(element: Element): { top: number; height: number } {
  if (inToolbar(element)) return toolbarBox();
  const content = element.closest('.article-content');
  if (!content) return { top: 0, height: 0 };
  const paragraph = element.closest('p');
  if (!paragraph) return { top: BODY_TOP, height: bodyHeight };
  const all = Array.from(content.querySelectorAll('p'));
  const height = bodyHeight / all.length;
  return { top: BODY_TOP + all.indexOf(paragraph as HTMLParagraphElement) * height, height };
}

function moveTo(top: number) {
  const next = Math.max(0, Math.min(top, PAGE_HEIGHT - VIEWPORT));
  if (next === scrollTop) return;
  scrollTop = next;
  // Tarayıcıdaki gibi olay kaydırmadan sonra gelir.
  setTimeout(() => document.dispatchEvent(new Event('scroll', { bubbles: true })), 0);
}

function targetTop(first: unknown, second: unknown): number | undefined {
  if (typeof first === 'object' && first !== null) return (first as ScrollToOptions).top;
  return second as number | undefined;
}

function installLayout() {
  const scrollTo = (first?: unknown, second?: unknown) =>
    moveTo(targetTop(first, second) ?? scrollTop);
  const scrollBy = (first?: unknown, second?: unknown) =>
    moveTo(scrollTop + (targetTop(first, second) ?? 0));

  override(window, 'innerWidth', { get: () => screenWidth });
  override(document.documentElement, 'clientWidth', { get: () => screenWidth });
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*([\d.]+)/.exec(query);
    const max = /max-width:\s*([\d.]+)/.exec(query);
    return {
      media: query,
      get matches() {
        return (
          Boolean(min || max) &&
          (!min || screenWidth >= Number(min[1])) &&
          (!max || screenWidth <= Number(max[1]))
        );
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
  override(window, 'innerHeight', { get: () => VIEWPORT });
  override(window, 'scrollY', { get: () => scrollTop });
  override(window, 'pageYOffset', { get: () => scrollTop });
  for (const name of ['scrollTo', 'scroll']) override(window, name, { value: scrollTo, writable: true });
  override(window, 'scrollBy', { value: scrollBy, writable: true });

  for (const root of [document.documentElement, document.body]) {
    override(root, 'scrollTop', { get: () => scrollTop, set: (top: number) => moveTo(top) });
    override(root, 'clientHeight', { get: () => VIEWPORT });
    override(root, 'scrollHeight', { get: () => PAGE_HEIGHT });
    override(root, 'scrollTo', { value: scrollTo, writable: true });
    override(root, 'scrollBy', { value: scrollBy, writable: true });
  }

  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      const { top, height } = box(this);
      const y = inToolbar(this) ? top : top - scrollTop;
      return { x: 0, y, top: y, bottom: y + height, left: 0, right: 600, width: 600, height };
    },
  });
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value(this: Element, options?: boolean | ScrollIntoViewOptions) {
      const { top, height } = box(this);
      const block =
        options === false ? 'end' : typeof options === 'object' ? (options.block ?? 'start') : 'start';
      if (block === 'end') moveTo(top + height - VIEWPORT);
      else if (block === 'center') moveTo(top + height / 2 - VIEWPORT / 2);
      else moveTo(top);
    },
  });
  for (const name of ['clientHeight', 'scrollHeight']) {
    override(Element.prototype, name, {
      get(this: Element) {
        return box(this).height;
      },
    });
  }
  override(HTMLElement.prototype, 'offsetHeight', {
    get(this: HTMLElement) {
      return box(this).height;
    },
  });
  override(HTMLElement.prototype, 'offsetTop', {
    get(this: HTMLElement) {
      return box(this).top;
    },
  });

  const pending = (image: Element) => !imagesLoaded && image.closest('.article-content') !== null;
  override(HTMLImageElement.prototype, 'complete', {
    get(this: HTMLImageElement) {
      return !pending(this);
    },
  });
  override(HTMLImageElement.prototype, 'decode', {
    writable: true,
    value(this: HTMLImageElement) {
      return pending(this)
        ? new Promise<void>((resolve) => imageWaiters.push(resolve))
        : Promise.resolve();
    },
  });
}

// --- API taklidi --------------------------------------------------------------------------------

type ProgressRequest = {
  method: string;
  path: string;
  authorization: string | null;
  body: string;
};

let article = dragon;
let listed: (typeof dragon)[] = [];
let user: User | null = null;
let requests: ProgressRequest[] = [];
let answerProgress: () => Response;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const authorization = new Headers(init?.headers ?? request?.headers).get('Authorization');

  if (url.pathname.endsWith('/progress')) {
    const body = init?.body ?? (request ? await request.clone().text() : '');
    requests.push({ method, path: url.pathname, authorization, body: String(body) });
    return answerProgress();
  }
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && user) return json(200, { user });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === '/api/profiles/jake') {
    return json(200, { profile: { ...dragon.author, followersCount: 0, blocking: false } });
  }
  if (url.pathname === '/api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (url.pathname === '/api/user/read-later' || url.pathname === '/api/articles') {
    return json(200, {
      articles: listed.map(({ body: _body, ...preview }) => preview),
      articlesCount: listed.length,
    });
  }
  if (url.pathname === `/api/articles/${article.slug}`) return json(200, { article });
  if (url.pathname === `/api/articles/${article.slug}/comments`) {
    return json(200, { comments: [] });
  }
  if (url.pathname === `/api/articles/${article.slug}/reads`) {
    return new Response(null, { status: 204 });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  listed = [];
  user = null;
  requests = [];
  answerProgress = () => new Response(null, { status: 204 });
  screenWidth = WIDE;
  scrollTop = 0;
  bodyHeight = LONG;
  imagesLoaded = true;
  imageWaiters = [];
  localStorage.clear();
  installLayout();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  for (const restore of restores.reverse()) restore();
  restores = [];
  vi.unstubAllGlobals();
});

function signedIn(account: User = anna) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

const sleep = (milliseconds: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

const settle = () => sleep(100);

// Kaydırma durduktan sonra bildirim en geç 2 saniyede gider.
const REPORT_DEADLINE = 2000;
const pastDeadline = () => sleep(REPORT_DEADLINE + 200);
const SLOW = 20000;

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  if (user) {
    const profile = `.navbar a[href="/profile/${user.username}"]`;
    await waitFor(() => expect(document.querySelector(profile)).not.toBeNull());
  }
}

async function openArticle() {
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
  await settle();
}

async function scrollPage(top: number) {
  await act(async () => moveTo(top));
  await settle();
}

const sentValues = () => requests.map((request) => JSON.parse(request.body).progress as number);

const waitForValues = (values: number[], timeout = REPORT_DEADLINE + 100) =>
  waitFor(() => expect(sentValues()).toEqual(values), { timeout });

const resumeButton = () =>
  screen.queryByRole('button', { name: 'Kaldığın yerden devam et' });

async function findResumeButton() {
  await waitFor(() => expect(resumeButton()).not.toBeNull());
  return resumeButton()!;
}

// --- 2.1: ilerlemenin ölçülmesi ve bildirilmesi -------------------------------------------------

test(
  '[add-reading-progress#2.1] a signed in reader reports how far the bottom of the screen reached',
  async () => {
    signedIn();
    await openArticle();

    await scrollPage(scrollFor(40));
    await waitForValues([40]);

    expect(requests[0].method).toBe('PUT');
    expect(requests[0].path).toBe(`/api/articles/${dragon.slug}/progress`);
    expect(requests[0].authorization).toBe(`Token ${anna.token}`);
    expect(JSON.parse(requests[0].body)).toEqual({ progress: 40 });
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] reaching the end of the body reports 100 although tags and comments follow',
  async () => {
    signedIn();
    await openArticle();

    await scrollPage(scrollFor(100));

    await waitForValues([100]);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] opening a long article without scrolling reports nothing',
  async () => {
    signedIn();
    await openArticle();

    await pastDeadline();

    expect(requests).toEqual([]);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] only a value larger than the saved and the sent one is reported',
  async () => {
    signedIn();
    article = { ...dragon, readingProgress: 60 };
    await openArticle();

    await scrollPage(scrollFor(30));
    await pastDeadline();
    expect(requests).toEqual([]);

    await scrollPage(scrollFor(80));
    await waitForValues([80]);

    await scrollPage(scrollFor(70));
    await pastDeadline();
    expect(sentValues()).toEqual([80]);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] a body that fits on the screen reports 100 without scrolling',
  async () => {
    signedIn();
    article = { ...dragon, body: 'Kısa gövde' };
    bodyHeight = SHORT;
    await openArticle();

    await waitForValues([100]);
  },
  SLOW,
);

test.each([
  ['a visitor', false, false],
  ['a draft', true, true],
])(
  '[add-reading-progress#2.1] nothing is reported for %s',
  async (_case, isSignedIn, draft) => {
    if (isSignedIn) signedIn();
    article = { ...dragon, draft };
    await openArticle();

    await scrollPage(scrollFor(100));
    await pastDeadline();

    expect(requests).toEqual([]);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] the body is measured only after its images are loaded',
  async () => {
    signedIn();
    // Resim yüklenmeden gövde ekrana sığar görünür; yüklenince çok uzar.
    article = { ...dragon, body: '![resim](https://example.com/resim.png)' };
    bodyHeight = SHORT;
    imagesLoaded = false;
    await openArticle();

    await pastDeadline();
    expect(requests).toEqual([]);

    bodyHeight = LONG;
    imagesLoaded = true;
    await act(async () => {
      imageWaiters.forEach((resolve) => resolve());
      fireEvent.load(document.querySelector('.article-content img')!);
    });
    await pastDeadline();
    expect(requests).toEqual([]);
  },
  SLOW,
);

test.each([40, 100])(
  '[add-reading-progress#2.1] on a narrow screen %i is reported when that point reaches the top of the action bar',
  async (percent) => {
    screenWidth = NARROW;
    signedIn();
    await openArticle();

    await scrollPage(narrowScrollFor(percent));

    await waitForValues([percent]);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.1] a body whose end is behind the action bar is not read until scrolled above it',
  async () => {
    screenWidth = NARROW;
    signedIn();
    article = { ...dragon, body: 'Kısa gövde' };
    // Gövde 670 px'te biter: ekrana sığar, ama çubuğun üst kenarının (620 px) altında kalır.
    bodyHeight = 350;
    await openArticle();

    await pastDeadline();
    expect(sentValues()).not.toContain(100);

    await scrollPage(50);
    await waitFor(() => expect(sentValues()).toContain(100), { timeout: REPORT_DEADLINE + 100 });
  },
  SLOW,
);

// --- 2.2: sayfadan ayrılırken gönderme ----------------------------------------------------------

test(
  '[add-reading-progress#2.2] pending progress is sent at once on in-app navigation',
  async () => {
    signedIn();
    await openArticle();

    await scrollPage(scrollFor(40));
    fireEvent.click(document.querySelector('.navbar a[href="/"]')!);

    await waitForValues([40], 500);
    expect(requests[0].path).toBe(`/api/articles/${dragon.slug}/progress`);
    expect(requests[0].authorization).toBe(`Token ${anna.token}`);
  },
  SLOW,
);

test(
  '[add-reading-progress#2.2] pending progress is sent at once when the tab is hidden',
  async () => {
    signedIn();
    await openArticle();

    await scrollPage(scrollFor(40));
    override(document, 'visibilityState', { get: () => 'hidden' });
    override(document, 'hidden', { get: () => true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });

    await waitForValues([40], 500);
  },
  SLOW,
);

test.each([
  ['the network fails', (): Response => { throw new TypeError('Failed to fetch'); }],
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  ['the API answers 401', () => json(401, { errors: { token: ['is invalid'] } })],
])(
  '[add-reading-progress#2.2] the page shows no error when %s',
  async (_case, answer) => {
    signedIn();
    answerProgress = answer;
    await openArticle();

    await scrollPage(scrollFor(40));
    await waitFor(() => expect(requests.length).toBeGreaterThan(0), {
      timeout: REPORT_DEADLINE + 100,
    });
    await settle();

    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
    expect(document.querySelector('.error-messages')).toBeNull();
    expect(screen.queryByText('İstek tamamlanamadı')).toBeNull();
  },
  SLOW,
);

// --- 2.3: kaldığın yerden devam butonu ----------------------------------------------------------

test('[add-reading-progress#2.3] the button is shown above the title and the page does not move', async () => {
  signedIn();
  article = { ...dragon, readingProgress: 50 };
  await openArticle();

  const button = await findResumeButton();
  await settle();

  const title = document.querySelector('.article-page h1')!;
  expect(button.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(scrollTop).toBe(0);
});

test('[add-reading-progress#2.3] the button has the common button style of the site', async () => {
  signedIn();
  article = { ...dragon, readingProgress: 50 };
  await openArticle();

  const button = await findResumeButton();

  expect(button.classList.contains('btn')).toBe(true);
});

test('[add-reading-progress#2.3] the button brings the saved point to the bottom of the screen and goes away', async () => {
  signedIn();
  article = { ...dragon, readingProgress: 50 };
  await openArticle();

  fireEvent.click(await findResumeButton());
  await settle();

  expect(scrollTop).toBeGreaterThanOrEqual(scrollFor(49));
  expect(scrollTop).toBeLessThanOrEqual(scrollFor(51));
  expect(resumeButton()).toBeNull();
});

test(
  '[add-reading-progress#2.3] scrolling down more than half a screen removes the button for the visit',
  async () => {
    signedIn();
    article = { ...dragon, readingProgress: 50 };
    await openArticle();
    await findResumeButton();

    await scrollPage(800);
    await scrollPage(0);
    await pastDeadline();

    expect(resumeButton()).toBeNull();
    expect(requests).toEqual([]);
  },
  SLOW,
);

test('[add-reading-progress#2.3] a small scroll keeps the button', async () => {
  signedIn();
  article = { ...dragon, readingProgress: 50 };
  await openArticle();
  await findResumeButton();

  await scrollPage(100);
  await scrollPage(0);

  expect(resumeButton()).not.toBeNull();
});

test.each([
  ['nothing was read', 0],
  ['the article is finished', 100],
  ['the saved point is already on the screen', 1],
])('[add-reading-progress#2.3] there is no button when %s', async (_case, readingProgress) => {
  signedIn();
  article = { ...dragon, readingProgress };
  await openArticle();
  await sleep(300);

  expect(resumeButton()).toBeNull();
  expect(scrollTop).toBe(0);
});

test(
  '[add-reading-progress#2.3] the button is decided after the body images are loaded',
  async () => {
    signedIn();
    article = {
      ...dragon,
      body: '![resim](https://example.com/resim.png)',
      readingProgress: 50,
    };
    bodyHeight = SHORT;
    imagesLoaded = false;
    await openArticle();

    bodyHeight = LONG;
    imagesLoaded = true;
    await act(async () => {
      imageWaiters.forEach((resolve) => resolve());
      fireEvent.load(document.querySelector('.article-content img')!);
    });

    await findResumeButton();
    expect(scrollTop).toBe(0);
  },
  SLOW,
);

test('[add-reading-progress#2.3] on a narrow screen the button brings the saved point above the action bar', async () => {
  screenWidth = NARROW;
  signedIn();
  article = { ...dragon, readingProgress: 50 };
  await openArticle();

  fireEvent.click(await findResumeButton());
  await settle();

  expect(scrollTop).toBeGreaterThanOrEqual(narrowScrollFor(49));
  expect(scrollTop).toBeLessThanOrEqual(narrowScrollFor(51));
  expect(resumeButton()).toBeNull();
});

test('[add-reading-progress#2.3] on a narrow screen there is a button when the saved point is behind the action bar', async () => {
  screenWidth = NARROW;
  signedIn();
  // %9 noktası 680 px'tedir: ekranın içinde, çubuğun üst kenarının (620 px) altında.
  article = { ...dragon, readingProgress: 9 };
  await openArticle();

  await findResumeButton();
  expect(scrollTop).toBe(0);
});

// --- 2.4: okuma listesinde ilerleme -------------------------------------------------------------

const card = (title: string) =>
  Array.from(document.querySelectorAll('.article-preview')).find(
    (element) => element.querySelector('h1')?.textContent === title,
  )!;

const listedArticles = () => [
  { ...dragon, slug: 'yarim', title: 'Yarım', readLater: true, readingProgress: 40 },
  { ...dragon, slug: 'bitmis', title: 'Bitmiş', readLater: true, readingProgress: 100 },
  { ...dragon, slug: 'yeni', title: 'Yeni', readLater: true, readingProgress: 0 },
];

test('[add-reading-progress#2.4] reading list cards show how much was read', async () => {
  signedIn();
  listed = listedArticles();
  await openApp('/reading-list');
  await waitFor(() => expect(document.querySelectorAll('.article-preview')).toHaveLength(3));

  const progress = (title: string) =>
    card(title).querySelector('.reading-progress')?.textContent?.trim();
  expect(progress('Yarım')).toBe('%40 okundu');
  expect(progress('Bitmiş')).toBe('Okundu');
  expect(card('Yeni').querySelector('.reading-progress')).toBeNull();
});

// `first` ekranda `second` öğesinden önce mi gelir: DOM sırası ya da CSS `order` değeri.
function comesBefore(first: Element, second: Element): boolean {
  let parent = first.parentElement!;
  while (!parent.contains(second)) parent = parent.parentElement!;
  const branch = (element: Element) =>
    Array.from(parent.children).find((child) => child.contains(element))!;
  const [a, b] = [branch(first), branch(second)];
  const order = (element: Element) =>
    Number(getComputedStyle(element).getPropertyValue('order')) || 0;
  if (order(a) !== order(b)) return order(a) < order(b);
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

function loadStylesheet() {
  const style = document.createElement('style');
  style.textContent = readFileSync('public/styles.css', 'utf8');
  document.head.append(style);
  restores.push(() => style.remove());
}

test('[add-reading-progress#2.4] the progress comes after the author line of the card', async () => {
  signedIn();
  listed = listedArticles();
  loadStylesheet();
  await openApp('/reading-list');
  await waitFor(() => expect(document.querySelectorAll('.article-preview')).toHaveLength(3));

  for (const title of ['Yarım', 'Bitmiş']) {
    const author = card(title).querySelector('.article-meta')!;
    const progress = card(title).querySelector('.reading-progress')!;
    expect(progress, title).not.toBeNull();
    expect(author.contains(progress), title).toBe(false);
    expect(comesBefore(author, progress), title).toBe(true);
  }
});

test.each([
  ['the home page', '/'],
  ['a tag page', '/tag/dragons'],
  ['a profile page', '/profile/jake'],
])('[add-reading-progress#2.4] cards on %s do not show progress', async (_case, path) => {
  signedIn();
  listed = listedArticles();
  await openApp(path);
  await waitFor(() => expect(document.querySelectorAll('.article-preview')).toHaveLength(3));

  expect(document.querySelector('.reading-progress')).toBeNull();
});
