// add-common-followers unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch,
// localStorage, window.__conduit_debug__ ve public/styles.css (`styles-cascade.ts`) üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Article, Comment, Profile } from '../src/api';
import { contrast, styleOf, textColor } from './styles-cascade';

type CommonFollowers = { count: number; usernames: string[] };

type Handler = () => Response;

const userOf = (username: string) => ({
  username,
  email: `${username}@conduit.test`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

const ali = userOf('ali');

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { profile: ['not found'] } });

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

const common = (usernames: string[], count = usernames.length): CommonFollowers => ({
  count,
  usernames,
});

type ProfileState = {
  username?: string;
  following?: boolean;
  blocking?: boolean;
  followersCount?: number;
  commonFollowers?: CommonFollowers;
};

// `commonFollowers` verilmezse cevapta alan hiç bulunmaz.
const profileResponse = ({
  username = 'hedef',
  following = false,
  blocking = false,
  followersCount = 9,
  commonFollowers,
}: ProfileState = {}) =>
  json(200, {
    profile: {
      username,
      bio: null,
      image: null,
      following,
      blocking,
      followersCount,
      commonFollowers,
    },
  });

function withProfile(state: ProfileState = {}) {
  const path = `/api/profiles/${encodeURIComponent(state.username ?? 'hedef')}`;
  on(`GET ${path}`, () => profileResponse(state));
}

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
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

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

async function openSignedIn(path: string) {
  localStorage.setItem('jwtToken', ali.token);
  on('GET /api/user', () => json(200, { user: ali }));
  await openApp(path);
  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));
}

const line = () => document.querySelector<HTMLElement>('.profile-page .user-info .common-followers');

const normalized = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim();

const sentence = (count: number, usernames: string[]) =>
  `Takip ettiklerinizden ${count} kişi takip ediyor: ${usernames.join(', ')}`;

const showsLine = (count: number, usernames: string[]) =>
  waitFor(() => expect(normalized(line())).toBe(sentence(count, usernames)));

const links = () => Array.from(line()?.querySelectorAll('a') ?? []);

const profileLoaded = (username = 'hedef') =>
  screen.findByRole('heading', { level: 4, name: username });

const button = (name: string) => screen.findByRole('button', { name });

// 2.1: profil tipi

test('[add-common-followers#2.1] the API client returns commonFollowers and only the profile type has it', async () => {
  // Tip satırları `npm run typecheck` ile denetlenir: alan profilde vardır, `author` nesnelerinde yoktur.
  type HasField<T> = 'commonFollowers' extends keyof T ? true : false;
  const inProfile: HasField<Profile> = true;
  const inArticleAuthor: HasField<Article['author']> = false;
  const inCommentAuthor: HasField<Comment['author']> = false;
  expect([inProfile, inArticleAuthor, inCommentAuthor]).toEqual([true, false, false]);

  withProfile({ commonFollowers: common(['can', 'veli']) });
  const { fetchProfile } = await import('../src/api');

  const lookup = await fetchProfile('hedef', ali.token);
  if (lookup.status !== 'ok') throw new Error(`unexpected status ${lookup.status}`);
  expect(lookup.profile.commonFollowers).toEqual({ count: 2, usernames: ['can', 'veli'] });
});

test('[add-common-followers#2.1] a profile response without commonFollowers shows the page without the line', async () => {
  withProfile();
  await openSignedIn('/profile/hedef');

  await profileLoaded();
  await button('Takip et: hedef');
  expect(line()).toBeNull();
});

// 2.2: satırın gösterimi

test('[add-common-followers#2.2] the line shows the total count and the returned names under the follower count', async () => {
  withProfile({ commonFollowers: common(['can', 'ece', 'veli'], 4) });
  await openSignedIn('/profile/hedef');

  await showsLine(4, ['can', 'ece', 'veli']);
  const followers = document.querySelector('.profile-page .user-info .followers-count')!;
  expect(followers.compareDocumentPosition(line()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-common-followers#2.2] every name links to its profile with an encoded address', async () => {
  withProfile({ commonFollowers: common(['can', 'c#?d', 'şule']) });
  await openSignedIn('/profile/hedef');

  await showsLine(3, ['can', 'c#?d', 'şule']);
  expect(links().map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    ['can', '/profile/can'],
    ['c#?d', `/profile/${encodeURIComponent('c#?d')}`],
    ['şule', `/profile/${encodeURIComponent('şule')}`],
  ]);
});

test('[add-common-followers#2.2] there is no line when the count is zero', async () => {
  withProfile({ commonFollowers: common([]) });
  await openSignedIn('/profile/hedef');

  await profileLoaded();
  await button('Takip et: hedef');
  expect(line()).toBeNull();
});

test('[add-common-followers#2.2] a user sees no line on their own profile', async () => {
  withProfile({ username: 'ali', commonFollowers: common(['veli']) });
  await openSignedIn('/profile/ali');

  await screen.findByRole('link', { name: /Profil Ayarlarını Düzenle/ });
  expect(line()).toBeNull();
});

test('[add-common-followers#2.2] a visitor sees no line', async () => {
  withProfile({ commonFollowers: common(['veli']) });
  await openApp('/profile/hedef');

  await profileLoaded();
  await button('Takip et: hedef');
  expect(line()).toBeNull();
});

// 2.3: takip ve engelleme cevaplarından sonra satır

test.each([
  { method: 'POST', following: false, name: 'Takip et: hedef', next: 'Takibi bırak: hedef' },
  { method: 'DELETE', following: true, name: 'Takibi bırak: hedef', next: 'Takip et: hedef' },
])(
  '[add-common-followers#2.3] the line is updated from the $method follow response',
  async ({ method, following, name, next }) => {
    withProfile({ following, commonFollowers: common(['can']) });
    on(`${method} /api/profiles/hedef/follow`, () =>
      profileResponse({ following: !following, commonFollowers: common(['ece', 'veli'], 5) }),
    );
    await openSignedIn('/profile/hedef');
    await showsLine(1, ['can']);

    fireEvent.click(await button(name));

    await button(next);
    await showsLine(5, ['ece', 'veli']);
  },
);

test('[add-common-followers#2.3] blocking removes the line and unblocking shows it again', async () => {
  withProfile({ commonFollowers: common(['can', 'veli']) });
  on('POST /api/profiles/hedef/block', () =>
    profileResponse({ blocking: true, commonFollowers: common([]) }),
  );
  on('DELETE /api/profiles/hedef/block', () =>
    profileResponse({ commonFollowers: common(['veli']) }),
  );
  await openSignedIn('/profile/hedef');
  await showsLine(2, ['can', 'veli']);

  fireEvent.click(await button('Engelle: hedef'));

  await button('Engeli kaldır: hedef');
  await waitFor(() => expect(line()).toBeNull());

  fireEvent.click(await button('Engeli kaldır: hedef'));

  await button('Engelle: hedef');
  await showsLine(1, ['veli']);
});

// 2.4: görünüm

test.each([360, 1200])(
  '[add-common-followers#2.4] at %i px the links are underlined and readable in the band text color',
  async (width) => {
    withProfile({ commonFollowers: common(['can', 'veli']) });
    await openSignedIn('/profile/hedef');
    await showsLine(2, ['can', 'veli']);

    const band = document.querySelector('.profile-page .user-info')!;
    expect(links()).toHaveLength(2);
    for (const link of links()) {
      const decoration = ['text-decoration', 'text-decoration-line']
        .map((property) => styleOf(link, property, { width }) ?? '')
        .join(' ');
      expect(decoration).toContain('underline');
      expect(textColor(link, width)).toBe(textColor(band, width));
      expect(contrast(link, width)).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-common-followers#2.4] long names without spaces can wrap at 360 px', async () => {
  const names = ['a', 'b', 'c'].map((letter) => letter.repeat(40));
  withProfile({ commonFollowers: common(names) });
  await openSignedIn('/profile/hedef');
  await showsLine(3, names);

  for (const element of [line()!, ...links()]) {
    const style = (property: string) => styleOf(element, property, { width: 360 });
    expect(style('white-space') ?? 'normal').not.toMatch(/nowrap|^pre$/);
    expect(
      style('overflow-wrap') === 'anywhere' ||
        /^(break-all|break-word)$/.test(style('word-break') ?? ''),
    ).toBe(true);
  }
});

// 2.5: satırdan profile geçiş

test('[add-common-followers#2.5] clicking a name opens that profile', async () => {
  withProfile({ commonFollowers: common(['veli']) });
  withProfile({ username: 'veli', commonFollowers: common([]) });
  await openSignedIn('/profile/hedef');
  await showsLine(1, ['veli']);

  fireEvent.click(links()[0]);

  await profileLoaded('veli');
  await waitFor(() => expect(line()).toBeNull());
});
