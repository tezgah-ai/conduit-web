// show-initial-avatar: avatarların göründüğü sayfaların unit test'leri. Uygulamaya yalnızca
// <App /> (router içinde), fetch ve localStorage üzerinden erişir.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';

// Her rolün baş harfi farklıdır: yazar İ, yorum sahibi A, oturumdaki kullanıcı J.
const author = { username: 'ilker', bio: null, image: null, following: false };

const user = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author,
};

const comment = {
  id: 1,
  body: 'Harika yazı',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  author: { username: 'anna', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const routes: Record<string, unknown> = {
  '/api/version': { version: '0.1.0' },
  '/api/user': { user },
  '/api/tags': { tags: [] },
  '/api/articles': { articles: [article], articlesCount: 1 },
  [`/api/articles/${article.slug}`]: { article },
  [`/api/articles/${article.slug}/comments`]: { comments: [comment] },
  '/api/profiles/ilker': { profile: author },
};

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const body = routes[url.pathname];
  return body ? json(200, body) : json(404, { errors: { resource: ['not found'] } });
}

beforeEach(() => {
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
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function expectLetter(selector: string, letter: string) {
  await waitFor(() => expect(document.querySelector(selector)).not.toBeNull());
  expect(avatarLetter(document.querySelector(selector)!.getAttribute('src'))).toBe(letter);
}

test('[show-initial-avatar#1.3] the article card shows the initial of the author', async () => {
  await openApp('/');

  await expectLetter('.article-preview .article-meta img', 'İ');
});

test('[show-initial-avatar#1.3] the article page shows initials for the author, comments, form and navbar', async () => {
  localStorage.setItem('jwtToken', user.token);
  await openApp(`/article/${article.slug}`);

  await expectLetter('.article-page .article-meta img', 'İ');
  await expectLetter('.card:not(.comment-form) img.comment-author-img', 'A');
  await expectLetter('.comment-form img.comment-author-img', 'J');
  await expectLetter('nav.navbar img.user-pic', 'J');
});

test('[show-initial-avatar#1.3] the profile page shows the initial of the author', async () => {
  await openApp('/profile/ilker');

  await expectLetter('.profile-page img.user-img', 'İ');
});
