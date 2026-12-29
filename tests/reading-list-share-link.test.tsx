// add-reading-list-share-link unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage, navigator.clipboard ve public/styles.css üzerinden erişir.
//
// Coder için sözleşme: `/shared-list/:token` sayfasının modülü `src/SharedListPage.tsx`'tir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const first = {
  slug: 'ilk-makale',
  title: 'İlk makale',
  description: 'Açıklama',
  body: 'Gövde',
  tagList: ['dragons'],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

type Article = typeof first;

const second = { ...first, slug: 'ikinci-makale', title: 'İkinci makale' };

const TOKEN = 'q7Zr-2mX_pL9vKc4TnB8sW';
const LIST_ID = 7;
const SHARE = `/api/user/lists/${LIST_ID}/share-link`;
const LIST_ARTICLES = `/api/user/lists/${LIST_ID}/articles`;
const READ = `/api/shared-lists/${TOKEN}`;

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let navigateTo: (to: string | number) => unknown;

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
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.doUnmock('../src/SharedListPage');
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    const { pathname, search } = useLocation();
    navigateTo = useNavigate() as (to: string | number) => unknown;
    return <output data-testid="location">{`${pathname}${search}`}</output>;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const goTo = (to: string | number) =>
  act(async () => {
    await navigateTo(to);
  });

// Bekleyen istek cevaplarının sayfaya işlenmesi için.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const pageText = () => document.body.textContent ?? '';
const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const favoriteButtons = () => screen.queryAllByRole('button', { name: /Favori/ });
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.article-preview'));
const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());
const emptyMessage = () =>
  document.querySelector('.empty-feed-message')?.textContent?.trim() ?? null;
const notFoundText = () => document.querySelector('.not-found-page')?.textContent ?? '';
const mainHeading = () => screen.queryByRole('heading', { level: 1 })?.textContent?.trim();
const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (item) => item.textContent?.trim())
    .filter(Boolean);
const robots = () =>
  Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="robots"]'), (meta) =>
    meta.content.toLowerCase(),
  ).join(', ');

async function find(name: string) {
  await waitFor(() => expect(button(name), name).not.toBeNull());
  return button(name)!;
}

const createButton = () => button('Paylaşım Linki Oluştur');
const copyButton = () => button('Paylaşım Linkini Kopyala');
const cancelButton = () => button('Paylaşım Linkini İptal Et');
const linkField = () =>
  screen.queryByRole<HTMLInputElement>('textbox', { name: 'Paylaşım linki' });

async function findLinkField() {
  await waitFor(() => expect(linkField()).not.toBeNull());
  return linkField()!;
}

const linkFor = (token: string) => `${window.location.origin}/shared-list/${token}`;

function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

const preview = ({ body: _body, ...rest }: Article) => rest;

const range = (call: ApiCall, articles: Article[]) => {
  const limit = Number(call.query.get('limit') ?? 20);
  const offset = Number(call.query.get('offset') ?? 0);
  return articles.slice(offset, offset + limit).map(preview);
};

// Sahibin liste sayfasının istekleri; `token` linkin o anki değeridir.
function asOwner(token: string | null, articles: Article[] = [first]) {
  let current = token;
  signedIn();
  on(`GET ${LIST_ARTICLES}`, (call) =>
    json(200, {
      list: { id: LIST_ID, name: 'Tatil', articlesCount: articles.length },
      articles: range(call, articles),
      articlesCount: articles.length,
    }),
  );
  on(`GET ${SHARE}`, () =>
    json(200, { shareLink: current === null ? null : { token: current } }),
  );
  on(`POST ${SHARE}`, () => {
    current = TOKEN;
    return json(200, { shareLink: { token: TOKEN } });
  });
  on(`DELETE ${SHARE}`, () => {
    current = null;
    return noContent();
  });
}

async function openOwnList() {
  await openApp(`/lists/${LIST_ID}`);
  await waitFor(() => expect(mainHeading()).toBe('Tatil'));
}

type Shared = { name?: string; owner?: string; articles?: Article[] };

function withSharedList({ name = 'Tatil', owner = 'anna', articles = [first] }: Shared = {}) {
  on(`GET ${READ}`, (call) =>
    json(200, {
      list: { name, owner: { username: owner, image: null } },
      articles: range(call, articles),
      articlesCount: articles.length,
    }),
  );
}

async function openSharedList(name = 'Tatil') {
  await openApp(`/shared-list/${TOKEN}`);
  await waitFor(() => expect(mainHeading()).toBe(name));
}

const many = Array.from({ length: 21 }, (_, index) => ({
  ...first,
  slug: `makale-${index + 1}`,
  title: `Makale ${index + 1}`,
}));

const pageLink = (label: string) =>
  Array.from(document.querySelectorAll('.pagination a, .pagination button')).find(
    (item) => item.textContent?.trim() === label,
  );

// Kartların ve üst menünün dışında, metni içeren en içteki öğe.
const outsideCards = (text: string) =>
  Array.from(document.body.querySelectorAll('*')).find(
    (element) =>
      !element.closest('.article-preview, .navbar, footer, output') &&
      element.textContent?.includes(text) &&
      !Array.from(element.children).some((child) => child.textContent?.includes(text)),
  );

// --- 2.1: liste sayfasındaki paylaşım bölümü ---

test('[add-reading-list-share-link#2.1] an unshared list offers to create a link and then shows it', async () => {
  asOwner(null);
  await openOwnList();
  const create = await find('Paylaşım Linki Oluştur');
  expect(linkField()).toBeNull();

  fireEvent.click(create);

  const field = await findLinkField();
  expect(field.value).toBe(linkFor(TOKEN));
  expect(field.readOnly).toBe(true);
  expect(createButton()).toBeNull();
  expect(copyButton()).not.toBeNull();
  expect(cancelButton()).not.toBeNull();
});

test('[add-reading-list-share-link#2.1] an existing link is shown and can be cancelled', async () => {
  asOwner(TOKEN);
  await openOwnList();
  expect((await findLinkField()).value).toBe(linkFor(TOKEN));
  expect(createButton()).toBeNull();

  fireEvent.click(await find('Paylaşım Linkini İptal Et'));

  await find('Paylaşım Linki Oluştur');
  expect(linkField()).toBeNull();
  expect(copyButton()).toBeNull();
  expect(cancelButton()).toBeNull();
});

test('[add-reading-list-share-link#2.1] the link is read, created and deleted with the session token', async () => {
  asOwner(null);
  await openOwnList();

  fireEvent.click(await find('Paylaşım Linki Oluştur'));
  fireEvent.click(await find('Paylaşım Linkini İptal Et'));
  await find('Paylaşım Linki Oluştur');

  for (const route of [`GET ${SHARE}`, `POST ${SHARE}`, `DELETE ${SHARE}`]) {
    expect(callsTo(route).length, route).toBeGreaterThan(0);
    expect(callsTo(route).at(-1)!.headers.get('Authorization'), route).toBe(`Token ${anna.token}`);
  }
  expect(callsTo(`POST ${SHARE}`)).toHaveLength(1);
  expect(callsTo(`DELETE ${SHARE}`)).toHaveLength(1);
});

test('[add-reading-list-share-link#2.1] an empty list can be shared too', async () => {
  asOwner(null, []);
  await openOwnList();

  fireEvent.click(await find('Paylaşım Linki Oluştur'));

  expect((await findLinkField()).value).toBe(linkFor(TOKEN));
});

test('[add-reading-list-share-link#2.1] a failed create is listed in the error messages', async () => {
  asOwner(null);
  on(`POST ${SHARE}`, () => json(500, {}));
  await openOwnList();

  fireEvent.click(await find('Paylaşım Linki Oluştur'));

  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
  expect(linkField()).toBeNull();
});

test('[add-reading-list-share-link#2.1] a failed cancel is listed and the link stays', async () => {
  asOwner(TOKEN);
  on(`DELETE ${SHARE}`, () => Promise.reject(new TypeError('Failed to fetch')));
  await openOwnList();

  fireEvent.click(await find('Paylaşım Linkini İptal Et'));

  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
  expect(linkField()?.value).toBe(linkFor(TOKEN));
});

test('[add-reading-list-share-link#2.1] a failed read of the link is listed in the error messages', async () => {
  asOwner(TOKEN);
  on(`GET ${SHARE}`, () => json(500, {}));
  await openOwnList();

  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
});

test('[add-reading-list-share-link#2.1] copying writes the link and shows a short notice', async () => {
  asOwner(TOKEN);
  const writeText = vi.fn(async (_text: string) => {});
  setClipboard({ writeText });
  await openOwnList();
  const copy = await find('Paylaşım Linkini Kopyala');
  expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);

  vi.useFakeTimers();
  fireEvent.click(copy);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(writeText).toHaveBeenCalledWith(linkFor(TOKEN));
  expect(screen.queryAllByText('Link Kopyalandı').length).toBeGreaterThan(0);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);
});

test('[add-reading-list-share-link#2.1] the field stays selectable when copying is rejected', async () => {
  asOwner(TOKEN);
  setClipboard({
    writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
  });
  await openOwnList();

  fireEvent.click(await find('Paylaşım Linkini Kopyala'));
  await settle();

  const field = linkField()!;
  expect(field.value).toBe(linkFor(TOKEN));
  expect(field.readOnly).toBe(true);
  expect(field.disabled).toBe(false);
  expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);
});

// --- 2.2: paylaşılan liste sayfası ---

test('[add-reading-list-share-link#2.2] a visitor sees the name, owner and cards without list controls', async () => {
  withSharedList({ articles: [second, first] });

  await openSharedList();

  await waitFor(() => expect(cardTitles()).toEqual([second.title, first.title]));
  expect(outsideCards('anna')).toBeDefined();
  expect(address()).toBe(`/shared-list/${TOKEN}`);
  await settle();
  for (const name of ['Adını Değiştir', 'Listeyi Sil', 'Listeden Çıkar', 'Listeye Ekle']) {
    expect(button(name), name).toBeNull();
  }
  expect(createButton()).toBeNull();
  expect(linkField()).toBeNull();
  expect(calls.filter((call) => call.path.startsWith('/api/user/lists'))).toEqual([]);
});

test('[add-reading-list-share-link#2.2] the cards are laid out as on the list page', async () => {
  withSharedList();

  await openSharedList();

  await waitFor(() => expect(cards()).toHaveLength(1));
  const card = cards()[0];
  // Kart başlığı sayfa başlığının altındadır ve yazar satırı başlıktan sonra gelir.
  expect(screen.queryByRole('heading', { level: 2, name: first.title })).not.toBeNull();
  const title = card.querySelector('.preview-link')!;
  const meta = card.querySelector('.article-meta')!;
  expect(title.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-reading-list-share-link#2.2] a card title opens the article', async () => {
  withSharedList();
  on(`GET /api/articles/${first.slug}`, () => json(200, { article: first }));
  on(`GET /api/articles/${first.slug}/comments`, () => json(200, { comments: [] }));
  await openSharedList();
  await waitFor(() => expect(cards()).toHaveLength(1));

  fireEvent.click(screen.getByRole('heading', { name: first.title }));

  await waitFor(() => expect(address()).toBe(`/article/${first.slug}`));
});

test('[add-reading-list-share-link#2.2] pages hold 20 cards each', async () => {
  withSharedList({ articles: many });
  await openSharedList();
  await waitFor(() => expect(cards()).toHaveLength(20));

  const pageTwo = pageLink('2');
  expect(pageTwo).toBeDefined();
  fireEvent.click(pageTwo!);

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 21']));
  expect(address()).toBe(`/shared-list/${TOKEN}?page=2`);
  const sent = callsTo(`GET ${READ}`).at(-1)!;
  expect(sent.query.get('limit')).toBe('20');
  expect(sent.query.get('offset')).toBe('20');
});

test('[add-reading-list-share-link#2.2] an empty shared list shows its own message', async () => {
  withSharedList({ articles: [] });

  await openSharedList();

  await waitFor(() => expect(emptyMessage()).toBe('Bu listede yazı yok.'));
  expect(cards()).toHaveLength(0);
});

test('[add-reading-list-share-link#2.2] an unknown link shows the not found page', async () => {
  on(`GET ${READ}`, () => json(404, { errors: { shareLink: ['not found'] } }));

  await openApp(`/shared-list/${TOKEN}`);

  await waitFor(() => expect(callsTo(`GET ${READ}`).length).toBeGreaterThan(0));
  await waitFor(() => expect(notFoundText()).toContain('Sayfa bulunamadı'));
  expect(address()).toBe(`/shared-list/${TOKEN}`);
});

test.each([
  ['the server fails', () => json(500, {})],
  ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
])('[add-reading-list-share-link#2.2] an error message is shown when %s', async (_case, respond) => {
  on(`GET ${READ}`, respond);

  await openApp(`/shared-list/${TOKEN}`);

  await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
  expect(document.querySelector('.not-found-page')).toBeNull();
});

test('[add-reading-list-share-link#2.2] the robots tag is added on the shared page and removed on leaving', async () => {
  withSharedList();
  await openSharedList();

  await waitFor(() => expect(robots()).toContain('noindex'));

  await goTo('/');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(robots()).not.toContain('noindex'));
});

test('[add-reading-list-share-link#2.2] the code of the shared page is loaded only when it is opened', async () => {
  const loaded: string[] = [];
  vi.doMock('../src/SharedListPage', async (importOriginal) => {
    loaded.push('SharedListPage');
    return await importOriginal<Record<string, unknown>>();
  });
  withSharedList();
  await openApp('/');
  await settle();
  expect(loaded).toEqual([]);

  await goTo(`/shared-list/${TOKEN}`);

  await waitFor(() => expect(mainHeading()).toBe('Tatil'));
  expect(loaded).toEqual(['SharedListPage']);
});

// --- 2.3: favori düğmesi yalnızca paylaşılan liste sayfasında gizlenir ---

test.each([
  ['a visitor', false],
  ['the signed in owner', true],
])(
  '[add-reading-list-share-link#2.3] the shared page has no favorite button for %s',
  async (_case, asSignedIn) => {
    if (asSignedIn) signedIn();
    withSharedList({ articles: [first, { ...second, favorited: true, favoritesCount: 3 }] });

    await openSharedList();

    await waitFor(() => expect(cards()).toHaveLength(2));
    await settle();
    expect(favoriteButtons()).toHaveLength(0);
    for (const card of cards()) {
      expect(card.querySelector('.btn-primary, .btn-outline-primary')).toBeNull();
    }
  },
);

test('[add-reading-list-share-link#2.3] the cards of the own list page keep the favorite button', async () => {
  asOwner(TOKEN);
  withSharedList();
  await openSharedList();
  await waitFor(() => expect(cards()).toHaveLength(1));
  expect(favoriteButtons()).toHaveLength(0);

  await goTo(`/lists/${LIST_ID}`);

  await waitFor(() => expect(button('Listeden Çıkar')).not.toBeNull());
  expect(favoriteButtons()).toHaveLength(1);
});

// --- 2.4: koyu tema ve 360 piksel ---

function useDarkTheme() {
  localStorage.setItem('theme', 'dark');
  document.documentElement.setAttribute('data-theme', 'dark');
}

function expectReadable(elements: Element[]) {
  const styles = computedStyles(360);
  for (const element of elements) {
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      element.outerHTML,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

// Sayfanın kendi öğelerinden hiçbiri 360 pikselden geniş sabit ölçü istemez.
function expectNoWideElements() {
  const styles = computedStyles(360);
  for (const element of document.body.querySelectorAll('*')) {
    if (element.closest('.navbar, footer')) continue;
    for (const property of ['width', 'min-width'] as const) {
      expect(styles.fixedWidth(element, property), element.outerHTML).toBeLessThanOrEqual(360);
    }
  }
}

test('[add-reading-list-share-link#2.4] the share link section is readable in the dark theme and fits 360 px', async () => {
  useDarkTheme();
  asOwner(TOKEN);
  await openOwnList();
  const field = await findLinkField();

  expectReadable([field, copyButton()!, cancelButton()!]);
  expectNoWideElements();
});

test('[add-reading-list-share-link#2.4] the shared page is readable in the dark theme', async () => {
  useDarkTheme();
  withSharedList();
  await openSharedList();
  await waitFor(() => expect(cards()).toHaveLength(1));

  expectReadable([
    screen.getByRole('heading', { level: 1, name: 'Tatil' }),
    outsideCards('anna')!,
    screen.getByRole('heading', { name: first.title }),
    screen.getByText(first.description),
  ]);
});

test('[add-reading-list-share-link#2.4] long words on the shared page wrap at 360 px', async () => {
  const name = 'a'.repeat(50);
  const owner = 'b'.repeat(100);
  const title = 'c'.repeat(100);
  const description = 'd'.repeat(300);
  withSharedList({ name, owner, articles: [{ ...first, title, description }] });
  await openSharedList(name);
  await waitFor(() => expect(cards()).toHaveLength(1));

  const styles = computedStyles(360);
  const wraps = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, 'overflow-wrap') ?? styles.value(node, 'word-break');
      if (value !== undefined) return /anywhere|break-word|break-all/.test(value);
    }
    return false;
  };
  for (const element of [
    screen.getByRole('heading', { level: 1, name }),
    outsideCards(owner)!,
    screen.getByRole('heading', { name: title }),
    screen.getByText(description),
  ]) {
    expect(wraps(element), element.outerHTML).toBe(true);
    expect(styles.value(element, 'white-space') ?? 'normal').not.toMatch(/^(nowrap|pre)$/);
  }
  expectNoWideElements();
});
