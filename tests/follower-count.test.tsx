// add-follower-count unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch,
// localStorage ve window.__conduit_debug__ üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Article, Comment, Profile } from '../src/api';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type ApiCall = { method: string; path: string };

type Handler = () => Response;

const jake = { username: 'jake', bio: 'I work at statefarm', image: null };

const jakeUser: User = { ...jake, email: 'jake@jake.jake', token: 'jake.payload.signature' };

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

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
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { profile: ['not found'] } });

const serverError = () => json(500, { errors: { server: ['error'] } });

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
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler() : notFound();
}

const profileResponse = (following: boolean, followersCount: number) =>
  json(200, { profile: { ...jake, following, followersCount } });

// `GET` cevabındaki takip durumu ve takipçi sayısı.
function withProfile(following: boolean, followersCount: number) {
  on('GET /api/profiles/jake', () => profileResponse(following, followersCount));
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  withProfile(false, 0);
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
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function signedIn(user: User) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

const sessionRestored = () =>
  waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));

const followersText = () =>
  document.querySelector('.profile-page .user-info .followers-count')?.textContent?.trim();

const showsFollowers = (count: number) =>
  waitFor(() => expect(followersText()).toBe(`Takipçi: ${count}`));

const button = (name: string) => screen.findByRole('button', { name });

// 2.1: profil tipi

test('[add-follower-count#2.1] the API client returns followersCount and only the profile type has it', async () => {
  // Bu satırlar `npm run typecheck` ile denetlenir: sayı profilde vardır, `author` nesnelerinde yoktur.
  type HasCount<T> = 'followersCount' extends keyof T ? true : false;
  const inProfile: HasCount<Profile> = true;
  const inArticleAuthor: HasCount<Article['author']> = false;
  const inCommentAuthor: HasCount<Comment['author']> = false;
  expect([inProfile, inArticleAuthor, inCommentAuthor]).toEqual([true, false, false]);

  withProfile(false, 3);
  on('POST /api/profiles/jake/follow', () => profileResponse(true, 4));
  const { fetchProfile, setFollowing } = await import('../src/api');

  const lookup = await fetchProfile('jake', null);
  if (lookup.status !== 'ok') throw new Error(`unexpected status ${lookup.status}`);
  const read: number = lookup.profile.followersCount;
  expect(read).toBe(3);

  const followed = await setFollowing(anna.token, 'jake', true);
  if (!followed.ok) throw new Error('follow failed');
  const updated: number = followed.profile.followersCount;
  expect(updated).toBe(4);
});

// 2.2: sayının gösterimi

test.each([0, 2, 12])(
  '[add-follower-count#2.2] a visitor sees "Takipçi: %i" in the user info',
  async (count) => {
    withProfile(false, count);
    await openApp('/profile/jake');

    await showsFollowers(count);
  },
);

test('[add-follower-count#2.4] a user sees the follower count on their own profile', async () => {
  signedIn(jakeUser);
  withProfile(false, 2);
  await openApp('/profile/jake');
  await sessionRestored();

  await showsFollowers(2);
});

test('[add-follower-count#2.4] a signed in user sees the follower count of another author', async () => {
  signedIn(anna);
  withProfile(true, 5);
  await openApp('/profile/jake');
  await sessionRestored();

  await button('Takibi bırak: jake');
  await showsFollowers(5);
});

// 2.3: takip düğmesinden sonra sayı

// Sunucunun sayısı bilerek "eski sayı ± 1" değildir: sayı cevaptan alınmalıdır.
test('[add-follower-count#2.3] following shows the count returned by the server', async () => {
  signedIn(anna);
  withProfile(false, 3);
  on('POST /api/profiles/jake/follow', () => profileResponse(true, 7));
  await openApp('/profile/jake');
  await sessionRestored();
  await showsFollowers(3);

  fireEvent.click(await button('Takip et: jake'));

  await showsFollowers(7);
  await button('Takibi bırak: jake');
});

test('[add-follower-count#2.3] unfollowing shows the count returned by the server', async () => {
  signedIn(anna);
  withProfile(true, 8);
  on('DELETE /api/profiles/jake/follow', () => profileResponse(false, 2));
  await openApp('/profile/jake');
  await sessionRestored();
  await showsFollowers(8);

  fireEvent.click(await button('Takibi bırak: jake'));

  await showsFollowers(2);
  await button('Takip et: jake');
});

test.each([
  { method: 'POST', following: false, name: 'Takip et: jake' },
  { method: 'DELETE', following: true, name: 'Takibi bırak: jake' },
])(
  '[add-follower-count#2.3] a failing $method request leaves the count unchanged',
  async ({ method, following, name }) => {
    signedIn(anna);
    withProfile(following, 4);
    on(`${method} /api/profiles/jake/follow`, serverError);
    await openApp('/profile/jake');
    await sessionRestored();
    await showsFollowers(4);

    fireEvent.click(await button(name));

    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
    expect(followersText()).toBe('Takipçi: 4');
  },
);

test('[add-follower-count#2.3] the follow button on the article page works as before and shows no count', async () => {
  signedIn(anna);
  const path = `/api/articles/${dragon.slug}`;
  on(`GET ${path}`, () =>
    json(200, { article: { ...dragon, author: { ...jake, following: false } } }),
  );
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
  on('POST /api/profiles/jake/follow', () => profileResponse(true, 1));
  await openApp(`/article/${dragon.slug}`);
  await sessionRestored();

  fireEvent.click(await button('Takip et: jake'));

  await button('Takibi bırak: jake');
  expect(callsTo('POST /api/profiles/jake/follow')).toHaveLength(1);
  expect(document.querySelector('.followers-count')).toBeNull();
  expect(document.body.textContent).not.toContain('Takipçi:');
});
