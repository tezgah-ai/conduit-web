// add-reading-time unit test'leri. Hesap `../src/format` içindeki readingMinutes(body) ile,
// sayfa ise <App /> (router içinde) ve sahte fetch ile sınanır.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { readingMinutes } from '../src/format';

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
  author: { username: 'jake', bio: null, image: null, following: false },
};

// `count` adet sözcükten oluşan metin.
const words = (count: number, word = 'word', separator = ' ') =>
  Array.from({ length: count }, () => word).join(separator);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article = dragon;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === `/api/articles/${article.slug}`) return json(200, { article });
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openArticle(body: string) {
  article = { ...dragon, body };
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${article.slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(article.title),
  );
}

const readingTime = () =>
  document.querySelector('.article-meta .info .reading-time')?.textContent?.trim();

// 1.1: hesap

test.each([
  [1, 1],
  [199, 1],
  [400, 2],
  [401, 3],
])('[add-reading-time#1.1] %i words take %i minute(s)', (count, minutes) => {
  expect(readingMinutes(words(count))).toBe(minutes);
});

test('[add-reading-time#1.1] words are separated by any whitespace', () => {
  expect(readingMinutes(words(201, 'word', '\n'))).toBe(2);
  expect(readingMinutes(words(201, 'word', '\t'))).toBe(2);
  expect(readingMinutes(`\n  ${words(200, 'word', '  \n\n  ')}  \n`)).toBe(1);
});

test('[add-reading-time#1.1] non-ASCII letters and digits make a word', () => {
  expect(readingMinutes(words(201, 'şöğ'))).toBe(2);
  expect(readingMinutes(words(201, 'ω'))).toBe(2);
  expect(readingMinutes(words(201, '42'))).toBe(2);
});

test('[add-reading-time#1.1] parts without a letter or digit are not counted', () => {
  expect(readingMinutes(`${words(200)} — ... !? *** 🐉`)).toBe(1);
});

// 1.2: makale sayfası

test('[add-reading-time#1.2] the article page shows the reading time next to the date', async () => {
  await openArticle(words(450));

  await waitFor(() => expect(readingTime()).toBe('3 min read'));
  expect(document.querySelector('.article-meta .info .date')?.textContent).toBe(
    'December 25, 2026',
  );
});

test('[add-reading-time#1.2] a short article shows "1 min read"', async () => {
  await openArticle(dragon.body);

  await waitFor(() => expect(readingTime()).toBe('1 min read'));
});

// 1.3: sınır değerleri ve Markdown işaretleri

test.each([
  [0, 1],
  [200, 1],
  [201, 2],
  [450, 3],
])('[add-reading-time#1.3] boundary: %i words take %i minute(s)', (count, minutes) => {
  expect(readingMinutes(words(count))).toBe(minutes);
});

test('[add-reading-time#1.3] separate Markdown marks are not counted as words', () => {
  expect(readingMinutes(`## ${words(100)}\n\n- ${words(50)}\n\n> ${words(50)}`)).toBe(1);
});

test('[add-reading-time#1.3] a body of only "***" takes 1 minute', () => {
  expect(readingMinutes('***')).toBe(1);
});
