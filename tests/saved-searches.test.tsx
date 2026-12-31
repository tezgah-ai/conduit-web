// add-saved-searches unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir. jsdom yerleşim yapmaz: görünüm public/styles.css'in öğeye
// uyguladığı değerlerden hesaplanır (bkz. css-cascade.ts).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

vi.setConfig({ testTimeout: 20000 });

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  pinned: false,
  readingProgress: 0,
  contentWarning: null,
  author: { username: 'bob', bio: null, image: null, following: false },
};

type Saved = {
  id: number;
  name: string;
  q: string;
  period: string | null;
  sort: string | null;
};

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: any;
};

type Handler = (call: ApiCall) => Response | Promise<Response>;

const API = '/api/user/saved-searches';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const nameError = (message: string) => json(422, { errors: { searchName: [message] } });
const searchNotFound = () => json(404, { errors: { savedSearch: ['not found'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
// İlk kaydedilen baştadır.
let store: Saved[];
let nextId: number;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (method: string, path = API) =>
  calls.filter((call) => call.method === method && call.path === path);

const lastListQuery = () => callsTo('GET', '/api/articles').at(-1)!.query;

function addSaved(name: string, rest: Partial<Omit<Saved, 'id' | 'name'>> = {}) {
  const saved = { id: nextId++, name, q: 'dragon', period: null, sort: null, ...rest };
  store.push(saved);
  return saved;
}

function checkName(name: string, own?: Saved) {
  const key = (text: string) => text.toLocaleLowerCase('tr');
  if (name === '') return nameError("can't be blank");
  if (name.length > 50) return nameError('is too long (maximum is 50 characters)');
  if (store.some((item) => item !== own && key(item.name) === key(name))) {
    return nameError('has already been taken');
  }
  return null;
}

// `/api/user/saved-searches` altındaki sahte API.
function savedApi(call: ApiCall): Response | undefined {
  const match = /^\/api\/user\/saved-searches(?:\/([^/]+))?$/.exec(call.path);
  if (!match) return undefined;
  if (call.headers.get('Authorization') !== `Token ${jake.token}`) {
    return json(401, { errors: { token: ['is missing'] } });
  }
  const [, id] = match;
  const name = String(call.body?.savedSearch?.name ?? '').trim();
  if (id === undefined) {
    if (call.method === 'GET') return json(200, { savedSearches: store });
    if (call.method !== 'POST') return undefined;
    const error = checkName(name);
    if (error) return error;
    if (store.length >= 10) return json(422, { errors: { savedSearches: ['limit reached'] } });
    const { q, period, sort } = call.body.savedSearch;
    const saved = addSaved(name, { q, period: period ?? null, sort: sort ?? null });
    return json(201, { savedSearch: saved });
  }
  const saved = store.find((item) => String(item.id) === id);
  if (!saved) return searchNotFound();
  if (call.method === 'PUT') {
    const error = checkName(name, saved);
    if (error) return error;
    saved.name = name;
    return json(200, { savedSearch: saved });
  }
  if (call.method === 'DELETE') {
    store = store.filter((item) => item !== saved);
    return noContent();
  }
  return undefined;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  if (handler) return handler(call);
  return savedApi(call) ?? json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
  store = [];
  nextId = 1;
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [dragon], articlesCount: 1 }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signIn() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
}

// Uygulamanın o anki adresi.
let address: string;

async function openApp(path: string) {
  vi.resetModules();
  address = '';
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    const { pathname, search } = useLocation();
    address = `${pathname}${search}`;
    return null;
  }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

const addressParams = () => Object.fromEntries(new URL(address, 'http://localhost').searchParams);

const section = () => document.querySelector<HTMLElement>('.saved-searches');
const links = () => Array.from(section()?.querySelectorAll('a') ?? []);
const linkNames = () => links().map((link) => link.textContent?.trim());
const link = (name: string) => links().find((item) => item.textContent?.trim() === name) ?? null;

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const nameField = () =>
  (screen.queryByLabelText('Arama adı') ??
    screen.queryByPlaceholderText('Arama adı')) as HTMLInputElement | null;
const searchBox = () => document.querySelector<HTMLInputElement>('input[name="q"]');
const pageText = () => document.body.textContent ?? '';

async function find<T>(query: () => T | null) {
  await waitFor(() => expect(query()).not.toBeNull());
  return query()!;
}

async function press(query: () => HTMLButtonElement | null) {
  await waitFor(() => {
    expect(query()).not.toBeNull();
    expect(query()!.disabled).toBe(false);
  });
  fireEvent.click(query()!);
}

async function fillName(value: string) {
  fireEvent.change(await find(nameField), { target: { value } });
}

// Adı verilen aramanın satırındaki düğme.
function rowButton(searchName: string, buttonName: string) {
  let node: HTMLElement | null = link(searchName);
  expect(node, `"${searchName}" linki`).not.toBeNull();
  while (node && !within(node).queryByRole('button', { name: buttonName })) {
    node = node.parentElement;
  }
  expect(node, `"${searchName}" satırındaki "${buttonName}"`).not.toBeNull();
  expect(node!.querySelectorAll('a'), 'düğme aramanın kendi satırında').toHaveLength(1);
  return within(node!).getByRole<HTMLButtonElement>('button', { name: buttonName });
}

async function editAndPress(searchName: string, buttonName: string) {
  await find(() => link(searchName));
  await press(() => button('Düzenle'));
  await find(() => button('Bitti'));
  fireEvent.click(rowButton(searchName, buttonName));
}

// 2.1: API istemcisi

test('[add-saved-searches#2.1] the client lists, saves, renames and deletes saved searches', async () => {
  const { fetchSavedSearches, createSavedSearch, renameSavedSearch, deleteSavedSearch } =
    await import('../src/api');
  const first = addSaved('Go', { q: 'golang', period: 'week', sort: 'favorites' });

  expect(await fetchSavedSearches(jake.token)).toEqual({ ok: true, savedSearches: [first] });

  const created = await createSavedSearch(jake.token, { name: 'Rust', q: 'rust' });
  expect(created).toMatchObject({
    ok: true,
    savedSearch: { name: 'Rust', q: 'rust', period: null, sort: null },
  });

  await createSavedSearch(jake.token, { name: 'Ay', q: 'ay', period: 'month', sort: 'favorites' });
  expect(callsTo('POST').at(-1)!.body.savedSearch).toEqual({
    name: 'Ay',
    q: 'ay',
    period: 'month',
    sort: 'favorites',
  });

  expect(await renameSavedSearch(jake.token, first.id, 'Gopher')).toMatchObject({
    ok: true,
    savedSearch: { id: first.id, name: 'Gopher', q: 'golang' },
  });
  expect(callsTo('PUT', `${API}/${first.id}`)[0].body.savedSearch.name).toBe('Gopher');

  expect(await deleteSavedSearch(jake.token, first.id)).toEqual({ ok: true });
  expect(store.map((item) => item.name)).toEqual(['Rust', 'Ay']);
});

test.each([
  { field: 'searchName', message: "can't be blank", text: 'Arama adı boş bırakılamaz' },
  { field: 'searchName', message: 'has already been taken', text: 'Arama adı zaten kullanılıyor' },
  {
    field: 'searchName',
    message: 'is too long (maximum is 50 characters)',
    text: 'Arama adı en fazla 50 karakter olabilir',
  },
  { field: 'savedSearches', message: 'limit reached', text: 'En fazla 10 arama kaydedebilirsiniz' },
])(
  '[add-saved-searches#2.1] the error "$field $message" reads "$text"',
  async ({ field, message, text }) => {
    const { createSavedSearch } = await import('../src/api');
    on(`POST ${API}`, () => json(422, { errors: { [field]: [message] } }));

    expect(await createSavedSearch(jake.token, { name: 'Go', q: 'go' })).toEqual({
      ok: false,
      errors: [text],
    });
  },
);

test('[add-saved-searches#2.1] failed requests report that the request could not be completed', async () => {
  const { fetchSavedSearches, createSavedSearch, renameSavedSearch, deleteSavedSearch } =
    await import('../src/api');
  const failure = { ok: false, errors: ['İstek tamamlanamadı'] };
  on(`GET ${API}`, serverError);
  on(`POST ${API}`, serverError);
  on(`PUT ${API}/1`, serverError);
  on(`DELETE ${API}/1`, serverError);

  expect(await fetchSavedSearches(jake.token)).toEqual(failure);
  expect(await createSavedSearch(jake.token, { name: 'Go', q: 'go' })).toEqual(failure);
  expect(await renameSavedSearch(jake.token, 1, 'Go')).toEqual(failure);
  expect(await deleteSavedSearch(jake.token, 1)).toEqual(failure);
});

// 2.2: kaydetme

test('[add-saved-searches#2.2] the visible search is saved with its choices and listed last', async () => {
  signIn();
  addSaved('Eski');
  await openApp('/?q=dragon&period=week&sort=favorites');

  await press(() => button('Aramayı Kaydet'));
  const input = await find(nameField);
  expect(input.getAttribute('maxlength')).toBe('50');
  expect(button('Vazgeç')).not.toBeNull();
  await fillName('Haftanın iyileri');
  await press(() => button('Kaydet'));

  await waitFor(() => expect(linkNames()).toEqual(['Eski', 'Haftanın iyileri']));
  expect(callsTo('POST')).toHaveLength(1);
  expect(callsTo('POST')[0].body.savedSearch).toEqual({
    name: 'Haftanın iyileri',
    q: 'dragon',
    period: 'week',
    sort: 'favorites',
  });
  expect(addressParams()).toEqual({ q: 'dragon', period: 'week', sort: 'favorites' });
});

test('[add-saved-searches#2.2] a search without choices is saved without period and sort', async () => {
  signIn();
  await openApp('/?q=dragon');

  await press(() => button('Aramayı Kaydet'));
  await fillName('Sade');
  await press(() => button('Kaydet'));

  await find(() => link('Sade'));
  expect(store).toEqual([{ id: 1, name: 'Sade', q: 'dragon', period: null, sort: null }]);
});

test('[add-saved-searches#2.2] the button appears once a signed-in user types a search', async () => {
  signIn();
  addSaved('Go');
  await openApp('/');
  await find(() => link('Go'));
  expect(button('Aramayı Kaydet')).toBeNull();

  fireEvent.change(searchBox()!, { target: { value: 'dragon' } });

  await find(() => button('Aramayı Kaydet'));
});

test('[add-saved-searches#2.2] a visitor gets no save button and no saved searches', async () => {
  // Önce oturumlu kullanıcıda düğmenin bulunduğu görülür.
  signIn();
  addSaved('Go');
  await openApp('/?q=dragon');
  await find(() => button('Aramayı Kaydet'));
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');

  await openApp('/?q=dragon');
  await screen.findByText(dragon.title);
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

  expect(button('Aramayı Kaydet')).toBeNull();
  expect(section()).toBeNull();
});

test('[add-saved-searches#2.2] Vazgeç closes the form without saving', async () => {
  signIn();
  await openApp('/?q=dragon');

  await press(() => button('Aramayı Kaydet'));
  await fillName('Go');
  await press(() => button('Vazgeç'));

  await waitFor(() => expect(nameField()).toBeNull());
  expect(callsTo('POST')).toHaveLength(0);
});

test('[add-saved-searches#2.2] a rejected save keeps the form open and shows why', async () => {
  signIn();
  for (let number = 1; number <= 10; number++) addSaved(`Arama ${number}`);
  await openApp('/?q=dragon');
  await press(() => button('Aramayı Kaydet'));

  for (const [name, message] of [
    ['', 'Arama adı boş bırakılamaz'],
    ['Arama 1', 'Arama adı zaten kullanılıyor'],
    ['Yeni', 'En fazla 10 arama kaydedebilirsiniz'],
  ]) {
    await fillName(name);
    await press(() => button('Kaydet'));
    await waitFor(() => expect(pageText()).toContain(message));
    expect(nameField()).not.toBeNull();
  }
  expect(links()).toHaveLength(10);
});

test('[add-saved-searches#2.2] Kaydet cannot be pressed again while the request is pending', async () => {
  signIn();
  let finish!: () => void;
  on(`POST ${API}`, (call) => {
    return new Promise<Response>((resolve) => {
      finish = () => resolve(savedApi(call)!);
    });
  });
  await openApp('/?q=dragon');
  await press(() => button('Aramayı Kaydet'));
  await fillName('Go');
  await press(() => button('Kaydet'));
  await waitFor(() => expect(callsTo('POST')).toHaveLength(1));

  const again = button('Kaydet');
  if (again) fireEvent.click(again);
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

  expect(callsTo('POST')).toHaveLength(1);
  act(() => finish());
  await waitFor(() => expect(linkNames()).toEqual(['Go']));
});

// 2.3: kayıtlı aramalar bölümü

test('[add-saved-searches#2.3] saved searches are listed below the search box in saved order', async () => {
  signIn();
  addSaved('B');
  addSaved('A');
  await openApp('/');

  await waitFor(() => expect(linkNames()).toEqual(['B', 'A']));
  expect(
    searchBox()!.compareDocumentPosition(section()!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(button('Düzenle')).not.toBeNull();
  expect(button('Adını Değiştir')).toBeNull();
  expect(button('Sil')).toBeNull();
});

test('[add-saved-searches#2.3] a user without saved searches sees no section', async () => {
  signIn();
  await openApp('/?q=dragon');
  await find(() => button('Aramayı Kaydet'));
  await waitFor(() => expect(callsTo('GET')).not.toHaveLength(0));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

  expect(section()).toBeNull();
});

test('[add-saved-searches#2.3] a link opens the first page of the search with its choices', async () => {
  signIn();
  addSaved('Go', { q: 'ejder & anka', period: 'week', sort: 'favorites' });
  addSaved('Sade', { q: 'rust' });
  await openApp('/?q=dragon&page=2');

  fireEvent.click(await find(() => link('Go')));

  await waitFor(() =>
    expect(addressParams()).toEqual({ q: 'ejder & anka', period: 'week', sort: 'favorites' }),
  );
  await waitFor(() => expect(searchBox()!.value).toBe('ejder & anka'));
  await waitFor(() => expect(lastListQuery().get('q')).toBe('ejder & anka'));
  expect(lastListQuery().get('period')).toBe('week');
  expect(lastListQuery().get('sort')).toBe('favorites');
  expect(lastListQuery().get('offset') ?? '0').toBe('0');

  fireEvent.click(await find(() => link('Sade')));

  await waitFor(() => expect(addressParams()).toEqual({ q: 'rust' }));
  await waitFor(() => expect(searchBox()!.value).toBe('rust'));
});

test('[add-saved-searches#2.3] Düzenle shows the row buttons and Bitti hides them', async () => {
  signIn();
  addSaved('Tatil');
  addSaved('İş');
  await openApp('/');
  await find(() => link('İş'));

  await press(() => button('Düzenle'));

  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Sil' })).toHaveLength(2));
  expect(screen.getAllByRole('button', { name: 'Adını Değiştir' })).toHaveLength(2);

  await press(() => button('Bitti'));

  await waitFor(() => expect(button('Sil')).toBeNull());
  expect(button('Adını Değiştir')).toBeNull();
  expect(button('Düzenle')).not.toBeNull();
});

test('[add-saved-searches#2.3] renaming replaces the link text', async () => {
  signIn();
  addSaved('Tatil');
  const go = addSaved('Go');
  await openApp('/');

  await editAndPress('Go', 'Adını Değiştir');
  await find(nameField);
  expect(button('Vazgeç')).not.toBeNull();
  await fillName('Gopher');
  await press(() => button('Kaydet'));

  await waitFor(() => expect(linkNames()).toEqual(['Tatil', 'Gopher']));
  expect(callsTo('PUT', `${API}/${go.id}`)).toHaveLength(1);
});

test('[add-saved-searches#2.3] a rejected rename shows the error and leaves the list unchanged', async () => {
  signIn();
  addSaved('Tatil');
  addSaved('İş');
  await openApp('/');

  await editAndPress('İş', 'Adını Değiştir');
  await fillName('tatil');
  await press(() => button('Kaydet'));

  await waitFor(() => expect(pageText()).toContain('Arama adı zaten kullanılıyor'));
  expect(nameField()).not.toBeNull();
  await press(() => button('Vazgeç'));
  await waitFor(() => expect(nameField()).toBeNull());
  expect(linkNames()).toEqual(['Tatil', 'İş']);
});

test('[add-saved-searches#2.3] deleting removes the search and the empty section', async () => {
  signIn();
  addSaved('Tatil');
  addSaved('Go');
  await openApp('/');

  await editAndPress('Tatil', 'Sil');
  await waitFor(() => expect(linkNames()).toEqual(['Go']));

  fireEvent.click(rowButton('Go', 'Sil'));
  await waitFor(() => expect(section()).toBeNull());
  expect(store).toEqual([]);
});

test('[add-saved-searches#2.3] a failed delete keeps the link and shows the error', async () => {
  signIn();
  const go = addSaved('Go');
  on(`DELETE ${API}/${go.id}`, serverError);
  await openApp('/');

  await editAndPress('Go', 'Sil');

  await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
  expect(linkNames()).toEqual(['Go']);
});

test('[add-saved-searches#2.3] deleting an already deleted search counts as success', async () => {
  signIn();
  addSaved('Tatil');
  const go = addSaved('Go');
  await openApp('/');
  await find(() => link('Go'));
  // Arama başka bir sekmede silinmiştir.
  store = store.filter((item) => item !== go);

  await editAndPress('Go', 'Sil');

  await waitFor(() => expect(linkNames()).toEqual(['Tatil']));
  expect(callsTo('DELETE', `${API}/${go.id}`)).toHaveLength(1);
  expect(pageText()).not.toContain('İstek tamamlanamadı');
  expect(pageText()).not.toContain('not found');
});

test('[add-saved-searches#2.3] the section says so when the list cannot be loaded', async () => {
  signIn();
  on(`GET ${API}`, serverError);
  await openApp('/');

  await waitFor(() => expect(section()?.textContent).toContain('İstek tamamlanamadı'));
});

// 2.4: görünüm

test.each(['light', 'dark'])(
  '[add-saved-searches#2.4] long names fit a 360px screen in the %s theme',
  async (theme) => {
    signIn();
    for (let number = 0; number < 10; number++) addSaved(`${number}`.padEnd(50, 'W'));
    localStorage.setItem('theme', theme);
    await openApp('/');
    await waitFor(() => expect(links()).toHaveLength(10));
    await press(() => button('Düzenle'));
    await find(() => button('Bitti'));
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe(theme));

    const styles = computedStyles(360);
    const root = section()!;

    for (const item of links()) {
      // Ad satır kırabilmeli ya da taşan kısmı kırpılmalıdır.
      let whiteSpace: string | undefined;
      let clipped = false;
      for (let node: Element | null = item; node; node = node.parentElement) {
        whiteSpace ??= styles.value(node, 'white-space');
        const overflow = styles.value(node, 'overflow-x') ?? styles.value(node, 'overflow');
        if (/^(hidden|clip|auto)/.test(overflow ?? '')) clipped = true;
        if (node === root) break;
      }
      const inherited = (property: string) => {
        for (let node: Element | null = item; node; node = node.parentElement) {
          const value = styles.value(node, property);
          if (value) return value;
        }
        return 'normal';
      };
      const wraps =
        !/^(nowrap|pre)$/.test(whiteSpace ?? '') &&
        (/^(anywhere|break-word)$/.test(inherited('overflow-wrap')) ||
          /^(break-all|break-word)$/.test(inherited('word-break')));
      expect(wraps || clipped, 'uzun ad taşmaz').toBe(true);
    }

    // Dar ekrandan geniş sabit ölçü, sayfayı yana kaydırır (360 px - iki yanda 15 px).
    for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
      expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(330);
      expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(330);
    }

    // Linkler ve düğmeler temanın zemininde okunur.
    for (const element of Array.from(root.querySelectorAll('a, button'))) {
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        `${element.textContent}: karşıtlık`,
      ).toBeGreaterThanOrEqual(3);
    }
  },
);
