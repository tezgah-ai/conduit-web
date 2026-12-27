// add-article-search unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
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
  author: { username: 'bob', bio: null, image: null, following: false },
};

const phoenix: Article = {
  ...dragon,
  slug: 'raising-a-phoenix',
  title: 'Raising a phoenix',
  description: 'Ashes everywhere',
  body: 'Fire and feathers',
  tagList: ['birds'],
  author: { username: 'anna', bio: null, image: null, following: true },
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

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const lastListQuery = () => callsTo('GET /api/articles').at(-1)!.query;

// Liste isteklerinde gönderilen boş olmayan `q` değerleri, istek sırasıyla.
const searchedTexts = () =>
  callsTo('GET /api/articles')
    .map((call) => call.query.get('q')?.trim())
    .filter((q): q is string => Boolean(q));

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
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

function listResponse(query: URLSearchParams, articles: Article[]) {
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('offset') ?? 0);
  return json(200, {
    articles: articles.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
    articlesCount: articles.length,
  });
}

// Sahte arama: her kelime başlık, açıklama, gövde ya da etiketlerden birinde geçmeli.
function matches(article: Article, q: string) {
  const fields = [article.title, article.description, article.body, ...article.tagList].map(
    (field) => field.toLowerCase(),
  );
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => fields.some((field) => field.includes(word)));
}

function withArticles(articles: Article[]) {
  on('GET /api/articles', ({ query }) =>
    listResponse(
      query,
      articles.filter((article) => matches(article, query.get('q') ?? '')),
    ),
  );
}

const signIn = () => localStorage.setItem('jwtToken', jake.token);

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/user', () => json(200, { user: jake }));
  on('GET /api/articles/feed', ({ query }) => listResponse(query, [phoenix]));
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

let goTo: (to: string | number) => void;

async function openApp(...history: string[]) {
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    // `navigate` hem adres hem geçmiş adımı alır; tipler iki ayrı overload'dur.
    goTo = (to) => void navigate(to as string);
    return <output data-testid="location">{pathname + search}</output>;
  }

  return render(
    <MemoryRouter initialEntries={history} initialIndex={history.length - 1}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent!;

const addressParams = () => new URL(address(), 'http://localhost').searchParams;

const cards = () => Array.from(document.querySelectorAll('.article-preview'));

const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const titlesOf = (articles: Article[]) => articles.map((article) => article.title);

const activeTabs = () =>
  Array.from(document.querySelectorAll('.feed-toggle a.active')).map((link) =>
    link.textContent?.trim(),
  );

function clickTab(name: string) {
  const tab = Array.from(document.querySelectorAll('.feed-toggle a')).find(
    (link) => link.textContent?.trim() === name,
  );
  expect(tab, `"${name}" sekmesi`).toBeTruthy();
  fireEvent.click(tab!);
}

const pageItems = () => Array.from(document.querySelectorAll('.pagination .page-item'));

const activePages = () =>
  pageItems()
    .filter((item) => item.classList.contains('active'))
    .map((item) => item.textContent?.trim());

function clickPage(number: string) {
  const item = pageItems().find((element) => element.textContent?.trim() === number);
  expect(item, `"${number}" sayfa düğmesi`).toBeTruthy();
  fireEvent.click(item!.querySelector('a, button') ?? item!);
}

const emptyMessage = () => document.querySelector('.empty-feed-message');

function searchBox() {
  const input = document.querySelector<HTMLInputElement>('.search-form input[name="q"]');
  expect(input, 'arama kutusu').not.toBeNull();
  return input!;
}

const findSearchBox = () => waitFor(searchBox);

const type = (text: string) => fireEvent.change(searchBox(), { target: { value: text } });

// Aramanın bekleme süresinden uzun bir süre geçirir.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)));

// 2.1: API istemcisi

test('[add-article-search#2.1] fetchArticles sends q unchanged with limit and offset', async () => {
  const { fetchArticles } = await import('../src/api');
  const q = '50%_ c# & d';

  await fetchArticles({ limit: 20, offset: 40, q }, null);

  expect(callsTo('GET /api/articles')).toHaveLength(1);
  expect(lastListQuery().get('q')).toBe(q);
  expect(lastListQuery().get('limit')).toBe('20');
  expect(lastListQuery().get('offset')).toBe('40');
});

// 2.2: arama kutusu

test('[add-article-search#2.2] only the home page has the search box, above the feed tabs', async () => {
  await openApp('/');

  const input = await findSearchBox();
  expect(input.maxLength).toBe(100);
  const tabs = document.querySelector('.feed-toggle')!;
  expect(input.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  cleanup();
  await openApp('/tag/dragons');
  await waitFor(() => expect(cards().length).toBeGreaterThan(0));

  expect(document.querySelector('input[name="q"]')).toBeNull();
});

test('[add-article-search#2.2] pressing Enter does not reload the page', async () => {
  await openApp('/');
  const input = await findSearchBox();
  type('phoenix');

  const form = input.closest('form');
  // `false`: tarayıcının varsayılan form gönderimi engellenmiştir. Form yoksa gönderim de yoktur.
  if (form) expect(fireEvent.submit(form)).toBe(false);

  await waitFor(() => expect(address()).toBe('/?q=phoenix'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
});

// 2.3: kutu ile adresin eşlenmesi

test('[add-article-search#2.3] typing searches after a short wait, not on every keystroke', async () => {
  await openApp('/');
  await findSearchBox();
  await waitFor(() => expect(cards()).toHaveLength(2));

  type('p');
  type('ph');
  type('phoenix');

  expect(address()).toBe('/');
  await waitFor(() => expect(address()).toBe('/?q=phoenix'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(activeTabs()).toEqual(['Global Feed']);
  expect(searchedTexts()).not.toContain('p');
  expect(searchedTexts()).not.toContain('ph');
});

test('[add-article-search#2.3] searching does not add a history entry', async () => {
  await openApp('/login', '/');
  await findSearchBox();

  type('phoenix');
  await waitFor(() => expect(address()).toBe('/?q=phoenix'));
  act(() => goTo(-1));

  await waitFor(() => expect(address()).toBe('/login'));
});

test('[add-article-search#2.3] typing drops the page parameter', async () => {
  withArticles(many(51));
  await openApp('/?page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));

  type('Makale');

  await waitFor(() => expect(address()).toBe('/?q=Makale'));
  await waitFor(() => expect(activePages()).toEqual(['1']));
});

test('[add-article-search#2.3] typing on Your Feed drops the feed parameter and searches Global Feed', async () => {
  signIn();
  await openApp('/?feed=following');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  await findSearchBox();

  type('dragon');

  await waitFor(() => expect(address()).toBe('/?q=dragon'));
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
  expect(activeTabs()).toEqual(['Global Feed']);
});

test('[add-article-search#2.3] the box follows the address when it changes from outside', async () => {
  await openApp('/?q=phoenix');
  await waitFor(() => expect(searchBox().value).toBe('phoenix'));

  act(() => goTo('/?q=dragon'));
  await waitFor(() => expect(searchBox().value).toBe('dragon'));
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));

  clickTab('Global Feed');
  await waitFor(() => expect(searchBox().value).toBe(''));
  await settle();

  expect(address()).toBe('/');
  expect(searchBox().value).toBe('');
  expect(cardTitles()).toEqual([dragon.title, phoenix.title]);
});

test('[add-article-search#2.3] the box keeps the focus and the trailing space while typing', async () => {
  await openApp('/');
  const input = await findSearchBox();
  input.focus();

  type('phoenix ');
  await waitFor(() => expect(addressParams().get('q')?.trim()).toBe('phoenix'));
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  await settle();

  expect(searchBox().value).toBe('phoenix ');
  expect(document.activeElement).toBe(searchBox());
});

test('[add-article-search#2.3] a q longer than 100 characters in the address is cut to 100', async () => {
  await openApp(`/?q=${'a'.repeat(100)}${'b'.repeat(50)}`);

  await waitFor(() => expect(searchBox().value).toBe('a'.repeat(100)));
  await waitFor(() => expect(searchedTexts().length).toBeGreaterThan(0));
  await settle();

  expect(new Set(searchedTexts())).toEqual(new Set(['a'.repeat(100)]));
});

// 2.4: sonuçlar

test('[add-article-search#2.4] /?q= opens with the text in the box and only the matching cards', async () => {
  await openApp('/?q=phoenix');

  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  expect(searchBox().value).toBe('phoenix');
  expect(activeTabs()).toEqual(['Global Feed']);
});

test('[add-article-search#2.4] a search without results shows the empty feed message', async () => {
  await openApp('/');
  await findSearchBox();
  await waitFor(() => expect(cards()).toHaveLength(2));

  type('no-match-text');

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(cards()).toHaveLength(0);
});

test('[add-article-search#2.4] the page links keep the search text', async () => {
  const q = 'c# & d';
  const articles = many(51).map((article) => ({ ...article, body: q }));
  withArticles([phoenix, ...articles]);
  await openApp(`/?q=${encodeURIComponent(q)}`);
  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 50))));

  clickPage('2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(addressParams().get('q')).toBe(q);
  expect(addressParams().get('page')).toBe('2');
  expect(lastListQuery().get('q')).toBe(q);
  expect(lastListQuery().get('offset')).toBe('50');
  expect(searchBox().value).toBe(q);

  clickPage('1');

  await waitFor(() => expect(cardTitles()).toEqual(titlesOf(articles.slice(0, 50))));
  expect(addressParams().get('q')).toBe(q);
});

test('[add-article-search#2.4] changing the search text on page 2 shows the first page', async () => {
  const articles = many(51);
  articles[0] = { ...articles[0], title: 'Makale zebra' };
  withArticles(articles);
  await openApp('/?q=Makale&page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));

  type('zebra');

  await waitFor(() => expect(address()).toBe('/?q=zebra'));
  await waitFor(() => expect(cardTitles()).toEqual(['Makale zebra']));
  expect(lastListQuery().get('offset') ?? '0').toBe('0');
});

test('[add-article-search#2.4] a late response of an old search does not replace the new one', async () => {
  let answerOld: (() => void) | undefined;
  on('GET /api/articles', ({ query }) => {
    const q = query.get('q');
    if (q === 'dragon') {
      return new Promise<Response>((resolve) => {
        answerOld = () => resolve(listResponse(query, [dragon]));
      });
    }
    return listResponse(
      query,
      [dragon, phoenix].filter((article) => matches(article, q ?? '')),
    );
  });
  await openApp('/?q=dragon');
  await waitFor(() => expect(answerOld).toBeTruthy());
  await findSearchBox();

  type('phoenix');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));
  await act(async () => answerOld!());
  await settle();

  expect(cardTitles()).toEqual([phoenix.title]);
});

// 2.5: arama kutusu

test('[add-article-search#2.5] emptying the box goes back to / with all articles', async () => {
  await openApp('/?q=no-match-text');
  await waitFor(() => expect(emptyMessage()).not.toBeNull());

  type('');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title, phoenix.title]));
});
