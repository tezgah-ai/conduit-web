// add-favorites unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage
// ve window.__conduit_debug__ üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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

const jake: Author = { username: 'jake', bio: 'I work at statefarm', image: null };

const jakeUser: User = { ...jake, email: 'jake@jake.jake', token: 'jake.payload.signature' };

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: 'Phoenix keeper',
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
  author: { username: 'anna', bio: anna.bio, image: null, following: false },
};

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...phoenix, slug: `makale-${number}`, title: `Makale ${number}` };
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { profile: ['not found'] } });

const serverError = () => json(500, { errors: { server: ['error'] } });

const networkError = (): Response => {
  throw new TypeError('network');
};

let calls: ApiCall[];
let routes: Record<string, Handler>;
// "<token> <slug>" biçiminde favori kayıtları.
let favorites: Set<string>;
// username -> token; `favorited` süzgeci bununla çalışır.
let tokens: Map<string, string>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const lastCall = (route: string) => callsTo(route).at(-1);

const favoriteWrites = () => calls.filter((call) => call.path.endsWith('/favorite'));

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

function withProfile(author: Author) {
  tokens.set(author.username, tokens.get(author.username) ?? `${author.username}.token`);
  on(`GET /api/profiles/${encodeURIComponent(author.username)}`, () =>
    json(200, {
      profile: {
        username: author.username,
        bio: author.bio,
        image: author.image,
        following: false,
      },
    }),
  );
}

// Sahte API: `favorited` ve `favoritesCount` değerlerini gerçek API gibi hesaplar.
// Makalenin `favoritesCount` değeri, testteki kullanıcılar dışındaki favorilerin sayısıdır.
function withArticles(articles: Article[]) {
  const seenBy = (call: ApiCall, article: Article) => ({
    ...article,
    favorited: favorites.has(`${tokenOf(call)} ${article.slug}`),
    favoritesCount:
      article.favoritesCount +
      [...favorites].filter((entry) => entry.endsWith(` ${article.slug}`)).length,
  });
  on('GET /api/articles', (call) => {
    const author = call.query.get('author');
    const favoritedBy = call.query.get('favorited');
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    const matching = articles.filter(
      (article) =>
        (author === null || article.author.username === author) &&
        (favoritedBy === null || favorites.has(`${tokens.get(favoritedBy)} ${article.slug}`)),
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
    const path = `/api/articles/${article.slug}`;
    const change = (call: ApiCall, favorite: boolean) => {
      const token = tokenOf(call);
      if (!token) return json(401, { errors: { token: ['is missing'] } });
      if (favorite) favorites.add(`${token} ${article.slug}`);
      else favorites.delete(`${token} ${article.slug}`);
      return json(200, { article: seenBy(call, article) });
    };
    on(`GET ${path}`, (call) => json(200, { article: seenBy(call, article) }));
    on(`GET ${path}/comments`, () => json(200, { comments: [] }));
    on(`POST ${path}/favorite`, (call) => change(call, true));
    on(`DELETE ${path}/favorite`, (call) => change(call, false));
  }
}

const favorite = (user: User, article: Article) => favorites.add(`${user.token} ${article.slug}`);

beforeEach(() => {
  calls = [];
  routes = {};
  favorites = new Set();
  tokens = new Map([
    [jakeUser.username, jakeUser.token],
    [anna.username, anna.token],
  ]);
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  withProfile(jake);
  withProfile(anna);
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

const debug = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__;

async function openSignedIn(user: User, path: string) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
  await openApp(path);
  await waitFor(() => expect(debug().getAuthState()).toBe('authenticated'));
}

const address = () => screen.getByTestId('location').textContent;

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const titleOf = (card: Element) => card.querySelector('.preview-link h1')?.textContent?.trim();

const cardTitles = () => cards().map(titleOf);

const cardButton = (article: Article) =>
  cards()
    .find((card) => titleOf(card) === article.title)
    ?.querySelector('button');

// Makale sayfasındaki düğmeler; büyük F "Unfavorite Article" metniyle eşleşmez.
const pageButtons = (name: 'Favorite Article' | 'Unfavorite Article') =>
  Array.from(document.querySelectorAll('.article-page button')).filter((button) =>
    new RegExp(`\\b${name}\\b`).test(button.textContent ?? ''),
  );

const look = (button: Element | null | undefined) => ({
  primary: button?.classList.contains('btn-primary'),
  outline: button?.classList.contains('btn-outline-primary'),
  numbers: button?.textContent?.match(/\d+/g),
});

const favoritedLook = (count: number) => ({
  primary: true,
  outline: false,
  numbers: [String(count)],
});

const plainLook = (count: number) => ({ primary: false, outline: true, numbers: [String(count)] });

async function press(button: () => Element | null | undefined) {
  await waitFor(() => expect(button()).toBeTruthy());
  fireEvent.click(button()!);
}

const tab = (name: 'My Articles' | 'Favorited Articles') =>
  Array.from(document.querySelectorAll('.profile-page a')).find(
    (link) => link.textContent?.trim() === name,
  );

const isActive = (name: 'My Articles' | 'Favorited Articles') =>
  tab(name)?.classList.contains('active');

const userInfo = () => document.querySelector('.profile-page .user-info');

const emptyMessage = () => document.querySelector('.empty-feed-message');

const pageItems = () => Array.from(document.querySelectorAll('.pagination .page-item'));

const pageNumbers = () => pageItems().map((item) => item.textContent?.trim());

const activePages = () =>
  pageItems()
    .filter((item) => item.classList.contains('active'))
    .map((item) => item.textContent?.trim());

function clickPage(number: string) {
  const item = pageItems().find((element) => element.textContent?.trim() === number);
  expect(item, `"${number}" sayfa düğmesi`).toBeTruthy();
  fireEvent.click(item!.querySelector('a, button') ?? item!);
}

// 2.1: API istemcisi

test('[add-favorites#2.1] the card button sends POST and then DELETE with the token', async () => {
  await openSignedIn(anna, '/');
  const route = `/api/articles/${dragon.slug}/favorite`;

  await press(() => cardButton(dragon));
  await waitFor(() => expect(look(cardButton(dragon))).toEqual(favoritedLook(1)));
  expect(callsTo(`POST ${route}`)).toHaveLength(1);
  expect(lastCall(`POST ${route}`)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);

  await press(() => cardButton(dragon));
  await waitFor(() => expect(look(cardButton(dragon))).toEqual(plainLook(0)));
  expect(callsTo(`DELETE ${route}`)).toHaveLength(1);
  expect(lastCall(`DELETE ${route}`)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-favorites#2.1] the favorites page asks for the list with the favorited filter', async () => {
  await openApp('/profile/jake/favorites');

  await waitFor(() => expect(lastCall('GET /api/articles')).toBeTruthy());
  const list = lastCall('GET /api/articles')!;
  expect(list.query.get('favorited')).toBe('jake');
  expect(list.query.get('author')).toBeNull();
  expect(list.query.get('limit') ?? '20').toBe('20');
  expect(list.query.get('offset') ?? '0').toBe('0');
  expect(list.headers.get('Authorization')).toBeNull();
});

test('[add-favorites#2.1] a signed in user reads a favorites list with the token', async () => {
  favorite(jakeUser, phoenix);
  favorite(anna, phoenix);
  await openSignedIn(anna, '/profile/jake/favorites');

  await waitFor(() => expect(look(cardButton(phoenix))).toEqual(favoritedLook(2)));
  expect(lastCall('GET /api/articles')!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-favorites#2.1] a username with reserved characters reaches the favorited filter unchanged', async () => {
  const reader: Author = { username: 'c# & d', bio: null, image: null };
  withProfile(reader);
  favorites.add(`${tokens.get(reader.username)} ${phoenix.slug}`);
  await openApp(`/profile/${encodeURIComponent(reader.username)}/favorites`);

  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(lastCall('GET /api/articles')!.query.get('favorited')).toBe(reader.username);
});

// 2.2: favori düğmesi

test('[add-favorites#2.2] each card button shows the count and the state of the signed in user', async () => {
  withArticles([{ ...dragon, favoritesCount: 29 }, phoenix]);
  favorite(anna, phoenix);
  await openSignedIn(anna, '/');

  await waitFor(() => expect(look(cardButton(dragon))).toEqual(plainLook(29)));
  await waitFor(() => expect(look(cardButton(phoenix))).toEqual(favoritedLook(1)));
});

test('[add-favorites#2.2] favoriting from a card changes only that card and survives a reload', async () => {
  withArticles([{ ...dragon, favoritesCount: 29 }, phoenix]);
  await openSignedIn(anna, '/');

  await press(() => cardButton(dragon));

  await waitFor(() => expect(look(cardButton(dragon))).toEqual(favoritedLook(30)));
  expect(look(cardButton(phoenix))).toEqual(plainLook(0));
  expect(address()).toBe('/');

  closeApp();
  await openSignedIn(anna, '/');

  await waitFor(() => expect(look(cardButton(dragon))).toEqual(favoritedLook(30)));
});

test('[add-favorites#2.2] a visitor pressing a card button is sent to /login', async () => {
  await openApp('/');

  await press(() => cardButton(dragon));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(favoriteWrites()).toHaveLength(0);
});

test.each([
  { method: 'POST', favorited: false, failure: 'an error status', handler: serverError },
  { method: 'POST', favorited: false, failure: 'a network failure', handler: networkError },
  { method: 'DELETE', favorited: true, failure: 'an error status', handler: serverError },
])(
  '[add-favorites#2.2] $failure on $method keeps the button and the count and shows an error',
  async ({ method, favorited, handler }) => {
    if (favorited) favorite(anna, dragon);
    on(`${method} /api/articles/${dragon.slug}/favorite`, handler);
    await openSignedIn(anna, '/');
    const unchanged = favorited ? favoritedLook(1) : plainLook(0);
    await waitFor(() => expect(look(cardButton(dragon))).toEqual(unchanged));

    await press(() => cardButton(dragon));

    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
    await waitFor(() => expect(look(cardButton(dragon))).toEqual(unchanged));
  },
);

// 2.3: kartta ve makale sayfasında düğme

test('[add-favorites#2.3] cards on a profile page have the favorite button', async () => {
  withArticles([{ ...dragon, favoritesCount: 29 }, phoenix]);
  await openApp('/profile/jake');

  await waitFor(() => expect(look(cardButton(dragon))).toEqual(plainLook(29)));
});

test('[add-favorites#2.3] favoriting on the article page changes the text, class and count and survives a reload', async () => {
  withArticles([{ ...dragon, favoritesCount: 29 }]);
  await openSignedIn(anna, `/article/${dragon.slug}`);
  await waitFor(() => expect(look(pageButtons('Favorite Article')[0])).toEqual(plainLook(29)));

  await press(() => pageButtons('Favorite Article')[0]);

  await waitFor(() =>
    expect(look(pageButtons('Unfavorite Article')[0])).toEqual(favoritedLook(30)),
  );
  expect(pageButtons('Favorite Article')).toHaveLength(0);
  expect(address()).toBe(`/article/${dragon.slug}`);

  closeApp();
  await openSignedIn(anna, `/article/${dragon.slug}`);

  await waitFor(() =>
    expect(look(pageButtons('Unfavorite Article')[0])).toEqual(favoritedLook(30)),
  );
});

test('[add-favorites#2.3] unfavoriting on the article page changes the button back', async () => {
  favorite(anna, dragon);
  await openSignedIn(anna, `/article/${dragon.slug}`);

  await press(() => pageButtons('Unfavorite Article')[0]);

  await waitFor(() => expect(look(pageButtons('Favorite Article')[0])).toEqual(plainLook(0)));
  expect(pageButtons('Unfavorite Article')).toHaveLength(0);
  expect(favorites.has(`${anna.token} ${dragon.slug}`)).toBe(false);
});

test('[add-favorites#2.3] a visitor pressing Favorite Article is sent to /login', async () => {
  await openApp(`/article/${dragon.slug}`);

  await press(() => pageButtons('Favorite Article')[0]);

  await waitFor(() => expect(address()).toBe('/login'));
  expect(favoriteWrites()).toHaveLength(0);
});

test('[add-favorites#2.3] the article page offers the favorite button to readers but not to the author', async () => {
  await openSignedIn(anna, `/article/${dragon.slug}`);
  await waitFor(() => expect(pageButtons('Favorite Article').length).toBeGreaterThan(0));

  closeApp();
  await openSignedIn(jakeUser, `/article/${dragon.slug}`);
  await waitFor(() =>
    expect(screen.queryAllByRole('button', { name: 'Delete Article' }).length).toBeGreaterThan(0),
  );

  expect(pageButtons('Favorite Article')).toHaveLength(0);
  expect(pageButtons('Unfavorite Article')).toHaveLength(0);
});

// 2.4: profil sekmeleri ve /profile/:username/favorites

test('[add-favorites#2.4] the profile tabs move between own and favorited articles', async () => {
  favorite(jakeUser, phoenix);
  await openApp('/profile/jake');
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(isActive('My Articles')).toBe(true);
  expect(isActive('Favorited Articles')).toBe(false);
  expect(tab('Favorited Articles')?.getAttribute('href')).toBe('/profile/jake/favorites');

  fireEvent.click(tab('Favorited Articles')!);

  await waitFor(() => expect(address()).toBe('/profile/jake/favorites'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  await waitFor(() => expect(isActive('Favorited Articles')).toBe(true));
  expect(isActive('My Articles')).toBe(false);
  expect(userInfo()?.textContent).toContain('jake');
  expect(userInfo()?.textContent).toContain(jake.bio);

  fireEvent.click(tab('My Articles')!);

  await waitFor(() => expect(address()).toBe('/profile/jake'));
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(isActive('My Articles')).toBe(true);
  expect(isActive('Favorited Articles')).toBe(false);
});

test('[add-favorites#2.4] a user without favorites has the empty feed message', async () => {
  await openApp('/profile/jake/favorites');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-favorites#2.4] the favorites page of a missing user shows "Profile not found"', async () => {
  await openApp('/profile/nobody/favorites');

  expect(await screen.findByText('Profile not found')).toBeTruthy();
});

test('[add-favorites#2.4] the favorites page is paginated by 20', async () => {
  const articles = many(21);
  withArticles(articles);
  articles.forEach((article) => favorite(jakeUser, article));
  await openApp('/profile/jake/favorites');
  await waitFor(() => expect(pageNumbers()).toEqual(['1', '2']));
  expect(activePages()).toEqual(['1']);
  expect(cards()).toHaveLength(20);

  clickPage('2');

  await waitFor(() => expect(address()).toBe('/profile/jake/favorites?page=2'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  await waitFor(() => expect(activePages()).toEqual(['2']));
  expect(lastCall('GET /api/articles')!.query.get('offset')).toBe('20');

  clickPage('1');

  await waitFor(() => expect(address()).toBe('/profile/jake/favorites'));
  await waitFor(() => expect(cards()).toHaveLength(20));
});

// 2.5: parçaların birlikte çalışması

test('[add-favorites#2.5] an article favorited on the home page appears on the favorites page of the user', async () => {
  await openSignedIn(anna, '/');
  await press(() => cardButton(dragon));
  await waitFor(() => expect(look(cardButton(dragon))).toEqual(favoritedLook(1)));

  closeApp();
  await openSignedIn(anna, '/profile/anna/favorites');

  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(look(cardButton(dragon))).toEqual(favoritedLook(1));
});
