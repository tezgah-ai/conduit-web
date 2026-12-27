// add-read-count unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. `readerId` değerinin hangi anahtarla saklandığı sınanmaz.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// `/api/articles/<slug>/reads` adresine giden bir istek.
type ReadsRequest = {
  method: string;
  path: string;
  authorization: string | null;
  body: string;
};

let article = dragon;
let user: User | null = null;
// Başlığı değiştirilmiş makaleye API'nin hâlâ yanıt verdiği eski `slug` değerleri.
let oldSlugs: string[] = [];
let readCount = 0;
let reads: ReadsRequest[] = [];
// Testler okuma bildirimi ve sayı isteği cevaplarını bunlarla değiştirir.
let answerReport: () => Response;
let answerCount: (authorization: string | null) => Response;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const authorization = new Headers(init?.headers ?? request?.headers).get('Authorization');

  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && user) return json(200, { user });
  if (/^\/api\/articles\/[^/]+\/reads$/.test(url.pathname)) {
    const body = init?.body ?? (request ? await request.clone().text() : '');
    reads.push({ method, path: url.pathname, authorization, body: String(body) });
    if (method === 'POST') return answerReport();
    return answerCount(authorization);
  }
  for (const slug of [article.slug, ...oldSlugs]) {
    if (url.pathname === `/api/articles/${slug}`) return json(200, { article });
    if (url.pathname === `/api/articles/${slug}/comments`) return json(200, { comments: [] });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  user = null;
  oldSlugs = [];
  readCount = 0;
  reads = [];
  answerReport = () => new Response(null, { status: 204 });
  // API gibi: token yoksa 401, taslakta 404, yazar değilse 403.
  answerCount = (authorization) => {
    if (!user || authorization !== `Token ${user.token}`) {
      return json(401, { errors: { token: ['is missing'] } });
    }
    if (article.draft) return json(404, { errors: { article: ['not found'] } });
    if (user.username !== article.author.username) {
      return json(403, { errors: { article: ['forbidden'] } });
    }
    return json(200, { readCount });
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(account: User) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

// Her çağrı sayfayı baştan yükler; `localStorage` korunur.
async function openArticle(slug = article.slug) {
  cleanup();
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(article.title),
  );
  // Oturumlu kullanıcıda oturumun da yüklenmesini bekler.
  if (user) {
    const profile = `.navbar a[href="/profile/${user.username}"]`;
    await waitFor(() => expect(document.querySelector(profile)).not.toBeNull());
  }
}

// Bekleyen istekleri ve state güncellemelerini işler; bir şeyin olmadığını sınamadan önce.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const reports = () => reads.filter((request) => request.method === 'POST');
const countRequests = () => reads.filter((request) => request.method === 'GET');
const readCountElement = () => document.querySelector('.read-count');
const readCountText = () =>
  document.querySelector('.article-meta .read-count')?.textContent?.trim();

async function firstReport() {
  await waitFor(() => expect(reports().length).toBeGreaterThan(0));
  return reports()[0];
}

const readerIdOf = (request: ReadsRequest): string => JSON.parse(request.body).readerId;

// Sayfayı açar ve bu açılışta bildirilen `readerId` değerini döner.
async function reportedReaderId() {
  reads = [];
  await openArticle();
  return readerIdOf(await firstReport());
}

const storedValues = () =>
  Array.from({ length: localStorage.length }, (_, index) =>
    localStorage.getItem(localStorage.key(index)!),
  ).join('\n');

function expectValidReaderId(readerId: unknown) {
  expect(typeof readerId).toBe('string');
  expect((readerId as string).trim()).not.toBe('');
  expect((readerId as string).length).toBeLessThanOrEqual(64);
}

// 2.1: okuma bildirimi

test('[add-read-count#2.1] a visitor reports the read with a stored readerId and no token', async () => {
  await openArticle();

  const report = await firstReport();

  expect(report.path).toBe(`/api/articles/${dragon.slug}/reads`);
  expect(report.authorization).toBeNull();
  const readerId = readerIdOf(report);
  expectValidReaderId(readerId);
  expect(storedValues()).toContain(readerId);
});

test('[add-read-count#2.1] a signed in reader sends both the token and the readerId', async () => {
  signedIn(anna);
  await openArticle();

  const report = await firstReport();
  await settle();

  expect(report.path).toBe(`/api/articles/${dragon.slug}/reads`);
  for (const sent of reports()) {
    expect(sent.authorization).toBe(`Token ${anna.token}`);
    expectValidReaderId(readerIdOf(sent));
  }
});

test('[add-read-count#2.1] the same browser keeps its readerId and another browser gets a new one', async () => {
  const first = await reportedReaderId();
  const reloaded = await reportedReaderId();
  localStorage.clear();
  const otherBrowser = await reportedReaderId();

  expect(reloaded).toBe(first);
  expect(otherBrowser).not.toBe(first);
});

test('[add-read-count#2.1] a readerId is made without crypto.randomUUID (no HTTPS)', async () => {
  // Güvenli olmayan ortamda `crypto.randomUUID` ve `crypto.subtle` yoktur.
  const real = globalThis.crypto;
  vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });

  const first = await reportedReaderId();
  localStorage.clear();
  const second = await reportedReaderId();

  expectValidReaderId(first);
  expectValidReaderId(second);
  expect(second).not.toBe(first);
});

test('[add-read-count#2.1] an old address reports the read with the current slug only', async () => {
  const oldSlug = 'how-to-train-your-old-dragon';
  oldSlugs = [oldSlug];
  await openArticle(oldSlug);

  await firstReport();
  await settle();

  for (const report of reports()) {
    expect(report.path).toBe(`/api/articles/${dragon.slug}/reads`);
  }
});

test('[add-read-count#2.1] a draft is not reported', async () => {
  signedIn(jake);
  // Önce yayımlanmış makalede bildirimin gittiğini doğrularız.
  await openArticle();
  await firstReport();

  article = { ...dragon, draft: true };
  reads = [];
  await openArticle();
  await settle();

  expect(reports()).toEqual([]);
});

test.each([
  ['the network fails', (): Response => { throw new TypeError('Failed to fetch'); }],
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  ['the API answers 404', () => json(404, { errors: { article: ['not found'] } })],
])('[add-read-count#2.1] the page is not affected when %s on report', async (_case, answer) => {
  answerReport = answer;
  await openArticle();

  await firstReport();
  await settle();

  expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
  expect(document.querySelector('.article-content')?.textContent).toContain(dragon.body);
  expect(document.querySelector('.error-messages')).toBeNull();
});

// 2.2: yazara okuyucu sayısı

test('[translate-reader-count#1.2] the author sees the reader count inside .article-meta', async () => {
  signedIn(jake);
  readCount = 12;
  await openArticle();

  await waitFor(() => expect(readCountText()).toBe('12 okuyucu'));
  for (const request of countRequests()) {
    expect(request.path).toBe(`/api/articles/${dragon.slug}/reads`);
  }
});

test.each([
  ['a visitor', null],
  ['another user', anna],
])('[add-read-count#2.2] %s does not see the reader count', async (_who, account) => {
  // Önce öğenin yazara göründüğünü doğrularız.
  signedIn(jake);
  readCount = 2;
  await openArticle();
  await waitFor(() => expect(readCountText()).toBe('2 okuyucu'));

  localStorage.clear();
  user = null;
  if (account) signedIn(account);
  await openArticle();
  await settle();

  expect(readCountElement()).toBeNull();
});

test('[add-read-count#2.2] a draft shows no reader count', async () => {
  signedIn(jake);
  await openArticle();
  await waitFor(() => expect(readCountText()).toBe('0 okuyucu'));

  article = { ...dragon, draft: true };
  await openArticle();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Diğer işlemler' })).not.toBeNull(),
  );
  await settle();

  expect(readCountElement()).toBeNull();
});

test.each([
  ['the network fails', (): Response => { throw new TypeError('Failed to fetch'); }],
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  ['the body has no readCount', () => json(200, {})],
])('[add-read-count#2.2] the author sees no reader count when %s', async (_case, answer) => {
  signedIn(jake);
  answerCount = answer;
  await openArticle();

  await waitFor(() => expect(countRequests().length).toBeGreaterThan(0));
  await settle();

  expect(readCountElement()).toBeNull();
  expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
  expect(document.querySelector('.error-messages')).toBeNull();
});

// translate-reader-count 1.1: her sayı için `<N> okuyucu`

test.each([
  [0, '0 okuyucu'],
  [1, '1 okuyucu'],
  [2, '2 okuyucu'],
  [11, '11 okuyucu'],
  [21, '21 okuyucu'],
])('[translate-reader-count#1.1] a count of %i reads "%s"', async (count, text) => {
  signedIn(jake);
  readCount = count;
  await openArticle();

  await waitFor(() => expect(readCountText()).toBe(text));
});
