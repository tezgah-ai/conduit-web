// add-profiles unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage
// ve window.__conduit_debug__ üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type Author = { username: string; bio: string | null; image: string | null };

type Article = {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  author: Author & { following: boolean };
};

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: Author = {
  username: 'jake',
  bio: 'I work at statefarm',
  image: 'https://example.com/jake.png',
};

const jakeUser: User = { ...jake, email: 'jake@jake.jake', token: 'jake.payload.signature' };

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const dragon: Article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { ...jake, following: false },
};

const phoenix: Article = {
  ...dragon,
  slug: 'raising-a-phoenix',
  title: 'Raising a phoenix',
  author: { username: 'anna', bio: null, image: null, following: false },
};

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...dragon, slug: `makale-${number}`, title: `Makale ${number}` };
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { profile: ['not found'] } });

const serverError = () => json(500, { errors: { server: ['error'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
// "<token> <yazar>" biçiminde takip kayıtları.
let follows: Set<string>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const lastCall = (route: string) => callsTo(route).at(-1);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

const tokenOf = (call: ApiCall) => call.headers.get('Authorization')?.replace(/^Token /, '');

const isFollowing = (call: ApiCall, username: string) =>
  follows.has(`${tokenOf(call)} ${username}`);

const profilePathOf = (username: string) => `/api/profiles/${encodeURIComponent(username)}`;

// Sahte API: gerçek API gibi `following` değerini isteğin token'ına göre döndürür.
function withProfile(author: Author) {
  const path = profilePathOf(author.username);
  const profile = (following: boolean) =>
    json(200, {
      profile: { username: author.username, bio: author.bio, image: author.image, following },
    });
  on(`GET ${path}`, (call) => profile(isFollowing(call, author.username)));
  on(`POST ${path}/follow`, (call) => {
    follows.add(`${tokenOf(call)} ${author.username}`);
    return profile(true);
  });
  on(`DELETE ${path}/follow`, (call) => {
    follows.delete(`${tokenOf(call)} ${author.username}`);
    return profile(false);
  });
}

function withArticles(articles: Article[]) {
  const seenBy = (call: ApiCall, article: Article) => ({
    ...article,
    author: { ...article.author, following: isFollowing(call, article.author.username) },
  });
  on('GET /api/articles', (call) => {
    const author = call.query.get('author');
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    const matching = articles.filter(
      (article) => author === null || article.author.username === author,
    );
    return json(200, {
      articles: matching.slice(offset, offset + limit).map((article) => {
        const { body: _body, ...rest } = seenBy(call, article);
        return rest;
      }),
      articlesCount: matching.length,
    });
  });
  for (const article of articles) {
    on(`GET /api/articles/${article.slug}`, (call) =>
      json(200, { article: seenBy(call, article) }),
    );
    on(`GET /api/articles/${article.slug}/comments`, () => json(200, { comments: [] }));
  }
}

beforeEach(() => {
  calls = [];
  routes = {};
  follows = new Set();
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  withProfile(jake);
  withArticles([dragon, phoenix]);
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

function closeApp() {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

function signedIn(user: User) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

const sessionRestored = () =>
  waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));

const address = () => screen.getByTestId('location').textContent;

const userInfo = () => document.querySelector('.profile-page .user-info');

const userImage = () => userInfo()?.querySelector('img.user-img')?.getAttribute('src');

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const emptyMessage = () => document.querySelector('.empty-feed-message');

const pageItems = () => Array.from(document.querySelectorAll('.pagination .page-item'));

const pageNumbers = () => pageItems().map((item) => item.textContent?.trim());

const activePages = () =>
  pageItems()
    .filter((item) => item.classList.contains('active'))
    .map((item) => item.textContent?.trim());

const followButtons = (username: string) =>
  screen.queryAllByRole('button', { name: `Takip et: ${username}` });

const unfollowButtons = (username: string) =>
  screen.queryAllByRole('button', { name: `Takibi bırak: ${username}` });

async function click(buttons: () => HTMLElement[]) {
  await waitFor(() => expect(buttons().length).toBeGreaterThan(0));
  fireEvent.click(buttons()[0]);
}

const settingsLink = () => screen.queryByRole('link', { name: 'Profil Ayarlarını Düzenle' });

// 2.1: API istemcisi

test('[add-profiles#2.1] the profile page reads the profile and the articles of that author', async () => {
  await openApp('/profile/jake');

  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  const profileCall = lastCall('GET /api/profiles/jake')!;
  const listCall = lastCall('GET /api/articles')!;
  expect(listCall.query.get('author')).toBe('jake');
  expect(listCall.query.get('limit') ?? '20').toBe('20');
  expect(listCall.query.get('offset') ?? '0').toBe('0');
  expect(profileCall.headers.get('Authorization')).toBeNull();
  expect(listCall.headers.get('Authorization')).toBeNull();
});

test('[add-profiles#2.1] a signed in user reads the profile and its article list with the token', async () => {
  signedIn(anna);
  await openApp('/profile/jake');

  await waitFor(() => {
    expect(lastCall('GET /api/profiles/jake')?.headers.get('Authorization')).toBe(
      `Token ${anna.token}`,
    );
    expect(lastCall('GET /api/articles')?.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  });
});

test('[add-profiles#2.1] a signed in user reads the home page list with the token', async () => {
  signedIn(anna);
  await openApp('/');

  await waitFor(() =>
    expect(lastCall('GET /api/articles')?.headers.get('Authorization')).toBe(`Token ${anna.token}`),
  );
});

test('[add-profiles#2.1] a signed in user reads the article with the token', async () => {
  signedIn(anna);
  await openApp(`/article/${dragon.slug}`);

  await waitFor(() =>
    expect(lastCall(`GET /api/articles/${dragon.slug}`)?.headers.get('Authorization')).toBe(
      `Token ${anna.token}`,
    ),
  );
});

test('[add-profiles#2.1] following and unfollowing send POST and DELETE with the token', async () => {
  signedIn(anna);
  await openApp('/profile/jake');
  await sessionRestored();

  await click(() => followButtons('jake'));

  await waitFor(() => expect(callsTo('POST /api/profiles/jake/follow')).toHaveLength(1));
  expect(lastCall('POST /api/profiles/jake/follow')!.headers.get('Authorization')).toBe(
    `Token ${anna.token}`,
  );

  await click(() => unfollowButtons('jake'));

  await waitFor(() => expect(callsTo('DELETE /api/profiles/jake/follow')).toHaveLength(1));
  expect(lastCall('DELETE /api/profiles/jake/follow')!.headers.get('Authorization')).toBe(
    `Token ${anna.token}`,
  );
});

test('[add-profiles#2.1] a username with reserved characters reaches the API unchanged', async () => {
  const author: Author = { username: 'c# & d', bio: 'özel karakterli', image: null };
  withProfile(author);
  withArticles([{ ...dragon, author: { ...author, following: false } }, phoenix]);
  await openApp(`/profile/${encodeURIComponent(author.username)}`);

  await waitFor(() => expect(userInfo()?.textContent).toContain(author.bio));
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(callsTo(`GET ${profilePathOf(author.username)}`).length).toBeGreaterThan(0);
  expect(lastCall('GET /api/articles')!.query.get('author')).toBe(author.username);
});

// 2.2: /profile/:username

test('[add-profiles#2.2] a visitor sees the avatar, username, bio and an active Makaleler tab', async () => {
  await openApp('/profile/jake');

  await waitFor(() => expect(userInfo()?.textContent).toContain('jake'));
  expect(userInfo()?.textContent).toContain(jake.bio);
  expect(userImage()).toBe(jake.image);
  const tab = Array.from(document.querySelectorAll('.profile-page a')).find(
    (link) => link.textContent?.trim() === 'Makaleler',
  );
  expect(tab?.classList.contains('active')).toBe(true);
});

test('[add-profiles#2.2] only the articles of the author are listed, in API order', async () => {
  const articles = many(3);
  withArticles([...articles, phoenix]);
  await openApp('/profile/jake');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 3', 'Makale 2', 'Makale 1']));
  expect(document.querySelectorAll('.profile-page .article-preview')).toHaveLength(3);
});

test('[add-profiles#2.2] an author without an image gets the initial avatar', async () => {
  withProfile({ ...jake, image: null });
  await openApp('/profile/jake');

  await waitFor(() => expect(avatarLetter(userImage())).toBe('J'));
});

test('[add-profiles#2.2] an author without articles shows the empty feed message', async () => {
  withArticles([phoenix]);
  await openApp('/profile/jake');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-profiles#2.2] a missing user shows "Profil bulunamadı"', async () => {
  await openApp('/profile/nobody');

  expect(await screen.findByText('Profil bulunamadı')).toBeTruthy();
});

test('[add-profiles#2.2] a failing profile request shows "İstek tamamlanamadı"', async () => {
  on('GET /api/profiles/jake', serverError);
  await openApp('/profile/jake');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
  expect(screen.queryByText('Profil bulunamadı')).toBeNull();
});

test('[add-profiles#2.2] a network failure shows "İstek tamamlanamadı"', async () => {
  on('GET /api/profiles/jake', () => {
    throw new TypeError('network');
  });
  await openApp('/profile/jake');

  expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
});

test('[add-profiles#2.2] the second page button shows the oldest of 21 articles', async () => {
  withArticles(many(21));
  await openApp('/profile/jake');
  await waitFor(() => expect(pageNumbers()).toEqual(['1', '2']));
  expect(activePages()).toEqual(['1']);
  expect(cards()).toHaveLength(20);

  const second = pageItems()[1];
  fireEvent.click(second.querySelector('a, button') ?? second);

  await waitFor(() => expect(address()).toBe('/profile/jake?page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await waitFor(() => expect(activePages()).toEqual(['2']));
});

test('[add-profiles#2.2] /profile/:username?page=2 opens the second page', async () => {
  withArticles(many(21));
  await openApp('/profile/jake?page=2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(activePages()).toEqual(['2']);
  expect(lastCall('GET /api/articles')!.query.get('offset')).toBe('20');
});

test('[add-profiles#2.2] 20 articles fit on one page without page items', async () => {
  withArticles(many(20));
  await openApp('/profile/jake');

  await waitFor(() => expect(cards()).toHaveLength(20));
  expect(document.querySelectorAll('.page-item')).toHaveLength(0);
});

test('[add-profiles#2.2] moving to another profile shows that author and their articles', async () => {
  signedIn(anna);
  withProfile(anna);
  await openApp('/profile/jake');
  await sessionRestored();
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));

  fireEvent.click(document.querySelector('nav.navbar a[href="/profile/anna"]')!);

  await waitFor(() => expect(userInfo()?.textContent).toContain('anna'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(userInfo()?.textContent).not.toContain(jake.bio);
});

// 2.3: takip düğmesi

test('[add-profiles#2.3] following on the profile page changes the button and survives a reload', async () => {
  signedIn(anna);
  await openApp('/profile/jake');
  await sessionRestored();

  await click(() => followButtons('jake'));

  await waitFor(() => expect(unfollowButtons('jake').length).toBeGreaterThan(0));
  expect(followButtons('jake')).toHaveLength(0);
  expect(address()).toBe('/profile/jake');

  closeApp();
  await openApp('/profile/jake');

  await waitFor(() => expect(unfollowButtons('jake').length).toBeGreaterThan(0));
});

test('[add-profiles#2.3] unfollowing on the profile page changes the button back', async () => {
  signedIn(anna);
  follows.add(`${anna.token} jake`);
  await openApp('/profile/jake');
  await sessionRestored();

  await click(() => unfollowButtons('jake'));

  await waitFor(() => expect(followButtons('jake').length).toBeGreaterThan(0));
  expect(unfollowButtons('jake')).toHaveLength(0);
  expect(follows.has(`${anna.token} jake`)).toBe(false);
});

test('[add-profiles#2.3] a visitor pressing Follow on a profile is sent to /login', async () => {
  await openApp('/profile/jake');

  await click(() => followButtons('jake'));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(callsTo('POST /api/profiles/jake/follow')).toHaveLength(0);
});

test('[add-profiles#2.3] the own profile has the settings link instead of the follow button', async () => {
  signedIn(jakeUser);
  await openApp('/profile/jake');
  await sessionRestored();

  await waitFor(() => expect(settingsLink()?.getAttribute('href')).toBe('/settings'));
  await waitFor(() => expect(userInfo()?.textContent).toContain('jake'));
  expect(followButtons('jake')).toHaveLength(0);
  expect(unfollowButtons('jake')).toHaveLength(0);
});

test('[add-profiles#2.3] another profile has the follow button and no settings link', async () => {
  signedIn(anna);
  await openApp('/profile/jake');
  await sessionRestored();

  await waitFor(() => expect(followButtons('jake').length).toBeGreaterThan(0));
  expect(settingsLink()).toBeNull();
});

test.each([
  { method: 'POST', following: false, name: 'Takip et: jake' },
  { method: 'DELETE', following: true, name: 'Takibi bırak: jake' },
])(
  '[add-profiles#2.3] a failing $method request keeps the button and shows an error',
  async ({ method, following, name }) => {
    signedIn(anna);
    if (following) follows.add(`${anna.token} jake`);
    on(`${method} /api/profiles/jake/follow`, serverError);
    await openApp('/profile/jake');
    await sessionRestored();

    await click(() => screen.queryAllByRole('button', { name }));

    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name }).length).toBeGreaterThan(0);
  },
);

test('[add-profiles#2.3] following on the article page changes the button and survives a reload', async () => {
  signedIn(anna);
  await openApp(`/article/${dragon.slug}`);
  await sessionRestored();

  await click(() => followButtons('jake'));

  await waitFor(() => expect(unfollowButtons('jake').length).toBeGreaterThan(0));
  expect(followButtons('jake')).toHaveLength(0);
  expect(address()).toBe(`/article/${dragon.slug}`);

  closeApp();
  await openApp(`/article/${dragon.slug}`);

  await waitFor(() => expect(unfollowButtons('jake').length).toBeGreaterThan(0));
});

test('[add-profiles#2.3] unfollowing on the article page changes the button back', async () => {
  signedIn(anna);
  follows.add(`${anna.token} jake`);
  await openApp(`/article/${dragon.slug}`);
  await sessionRestored();

  await click(() => unfollowButtons('jake'));

  await waitFor(() => expect(followButtons('jake').length).toBeGreaterThan(0));
  expect(unfollowButtons('jake')).toHaveLength(0);
  expect(follows.has(`${anna.token} jake`)).toBe(false);
});

test('[add-profiles#2.3] a visitor pressing Follow on an article is sent to /login', async () => {
  await openApp(`/article/${dragon.slug}`);

  await click(() => followButtons('jake'));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(callsTo('POST /api/profiles/jake/follow')).toHaveLength(0);
});

test('[add-profiles#2.3] the article page offers Follow to readers but not to the author', async () => {
  signedIn(anna);
  await openApp(`/article/${dragon.slug}`);
  await sessionRestored();
  await waitFor(() => expect(followButtons('jake').length).toBeGreaterThan(0));

  closeApp();
  signedIn(jakeUser);
  await openApp(`/article/${dragon.slug}`);
  await sessionRestored();
  await waitFor(() =>
    expect(screen.queryAllByRole('button', { name: 'Diğer işlemler' }).length).toBeGreaterThan(0),
  );

  expect(followButtons('jake')).toHaveLength(0);
  expect(unfollowButtons('jake')).toHaveLength(0);
});
