// add-reading-lists unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';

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
  token: 'jake.payload.signature',
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalelerin yazarı jake'tir; listelerin sahibi (aksi yazılmadıkça) anna'dır.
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

const second = { ...first, slug: 'ikinci-makale', title: 'İkinci makale' };

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: any;
};

type Handler = (call: ApiCall) => Response | Promise<Response>;

// `slugs`: en son eklenen baştadır. Listeler açılış sırasıyla durur.
type List = { id: number; name: string; slugs: string[] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });
const listNotFound = () => json(404, { errors: { list: ['not found'] } });
const nameError = (message: string) => json(422, { errors: { name: [message] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let articles: (typeof first)[];
let lists: List[];
let nextId: number;
// Uygulamanın o anki adresi.
let address: string;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

function addList(name: string, slugs: string[] = []) {
  const list = { id: nextId++, name, slugs: [...slugs] };
  lists.push(list);
  return list;
}

const summary = (list: List) => ({
  id: list.id,
  name: list.name,
  articlesCount: list.slugs.length,
});

function preview(article: typeof first) {
  const { body: _body, ...rest } = article;
  return rest;
}

// `/api/user/lists` altındaki sahte API.
function listApi(call: ApiCall): Response | undefined {
  const match = /^\/api\/user\/lists(?:\/([^/]+)(\/articles(?:\/([^/]+))?)?)?$/.exec(call.path);
  if (!match) return undefined;
  const [, id, under, slug] = match;
  if (id === undefined) {
    if (call.method === 'GET') {
      const asked = call.query.get('article');
      return json(200, {
        lists: lists.map((list) =>
          asked === null
            ? summary(list)
            : { ...summary(list), hasArticle: list.slugs.includes(asked) },
        ),
      });
    }
    if (call.method === 'POST') {
      const name = String(call.body?.list?.name ?? '').trim();
      if (lists.some((list) => list.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) {
        return nameError('has already been taken');
      }
      return json(201, { list: summary(addList(name)) });
    }
    return undefined;
  }
  const list = lists.find((item) => String(item.id) === id);
  if (!list) return listNotFound();
  if (under === undefined) {
    if (call.method === 'PUT') {
      list.name = String(call.body?.list?.name ?? '').trim();
      return json(200, { list: summary(list) });
    }
    if (call.method === 'DELETE') {
      lists = lists.filter((item) => item !== list);
      return new Response(null, { status: 204 });
    }
    return undefined;
  }
  if (slug === undefined) {
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    return json(200, {
      list: summary(list),
      articles: list.slugs
        .slice(offset, offset + limit)
        .map((item) => preview(articles.find((article) => article.slug === item)!)),
      articlesCount: list.slugs.length,
    });
  }
  if (call.method === 'POST') {
    if (!list.slugs.includes(slug)) list.slugs.unshift(slug);
  } else if (call.method === 'DELETE') {
    list.slugs = list.slugs.filter((item) => item !== slug);
  }
  return json(200, { list: summary(list) });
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
  return listApi(call) ?? notFound();
}

function withArticles(list: (typeof first)[]) {
  articles = list;
  for (const article of list) {
    const path = `/api/articles/${article.slug}`;
    on(`GET ${path}`, () => json(200, { article }));
    on(`GET ${path}/comments`, () => json(200, { comments: [] }));
  }
}

beforeAll(() => {
  // jsdom `<dialog>` yöntemlerini içermez.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.show ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  calls = [];
  routes = {};
  lists = [];
  nextId = 1;
  address = '';
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));
  withArticles([first, second]);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(user: User) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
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

function closeApp() {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const box = (name: string) => screen.queryByRole<HTMLInputElement>('checkbox', { name });
const field = (label: string) =>
  (screen.queryByLabelText(label) ??
    screen.queryByPlaceholderText(label)) as HTMLInputElement | null;

async function find<T>(query: () => T | null) {
  await waitFor(() => expect(query()).not.toBeNull());
  return query()!;
}

// İstek sürerken devre dışı kalabilen öğe, kullanılabilir olunca tıklanır.
async function press(query: () => HTMLButtonElement | HTMLInputElement | null) {
  await waitFor(() => {
    expect(query()).not.toBeNull();
    expect(query()!.disabled).toBe(false);
  });
  fireEvent.click(query()!);
}

async function fill(label: string, value: string) {
  fireEvent.change(await find(() => field(label)), { target: { value } });
}

async function createList(name: string) {
  await fill('Yeni liste adı', name);
  await press(() => button('Oluştur'));
}

async function expectChecked(name: string, checked: boolean) {
  await waitFor(() => expect(box(name)?.checked).toBe(checked));
}

const pageText = () => document.body.textContent ?? '';
const emptyMessage = () =>
  document.querySelector('.empty-feed-message')?.textContent?.trim() ?? null;
const heading = () => screen.queryByRole('heading', { level: 1 })?.textContent?.trim();
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.article-preview'));
const cardTitles = () =>
  cards().map((card) => card.querySelector('.preview-link h1')?.textContent?.trim());

const listLink = (list: List) =>
  document.querySelector<HTMLAnchorElement>(`a[href="/lists/${list.id}"]`);

// Linkin, başka bir listenin linkini içermeyen en geniş çevresindeki metin.
function rowText(link: HTMLAnchorElement) {
  let row: HTMLElement = link;
  while (
    row.parentElement &&
    row.parentElement.querySelectorAll('a[href^="/lists/"]').length === 1
  ) {
    row = row.parentElement;
  }
  return row.textContent ?? '';
}

async function openPanel() {
  await press(() => button('Listeye Ekle'));
}

// 2.1: makale sayfasındaki düğme ve panel

test('[add-reading-lists#2.1] the panel shows each list as a checkbox that reflects hasArticle', async () => {
  addList('Tatil', [first.slug]);
  addList('İş');
  signedIn(anna);
  await openApp(`/article/${first.slug}`);

  await openPanel();

  await expectChecked('Tatil', true);
  await expectChecked('İş', false);
  expect(field('Yeni liste adı')).not.toBeNull();
  expect(button('Oluştur')).not.toBeNull();
});

test('[add-reading-lists#2.1] checking and unchecking boxes adds and removes the article', async () => {
  const holiday = addList('Tatil');
  const work = addList('İş');
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  await openPanel();

  await press(() => box('Tatil'));
  await expectChecked('Tatil', true);
  await press(() => box('İş'));
  await expectChecked('İş', true);
  await press(() => box('İş'));
  await expectChecked('İş', false);

  await waitFor(() => expect(work.slugs).toEqual([]));
  await waitFor(() => expect(holiday.slugs).toEqual([first.slug]));
  const added = callsTo(`POST /api/user/lists/${holiday.id}/articles/${first.slug}`);
  expect(added).toHaveLength(1);
  expect(added[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(callsTo(`DELETE /api/user/lists/${work.id}/articles/${first.slug}`)).toHaveLength(1);

  closeApp();
  await openApp(`/article/${first.slug}`);
  await openPanel();
  await expectChecked('Tatil', true);
  await expectChecked('İş', false);
});

test('[add-reading-lists#2.1] the author creates a list from the panel and the article is in it', async () => {
  signedIn(jake);
  await openApp(`/article/${first.slug}`);
  await openPanel();

  await createList('Tatil');

  await expectChecked('Tatil', true);
  await waitFor(() =>
    expect(lists.map(({ name, slugs }) => ({ name, slugs }))).toEqual([
      { name: 'Tatil', slugs: [first.slug] },
    ]),
  );
});

test.each([
  { method: 'POST', checked: false },
  { method: 'DELETE', checked: true },
])(
  '[add-reading-lists#2.1] a failing $method request restores the box and shows an error',
  async ({ method, checked }) => {
    const holiday = addList('Tatil', checked ? [first.slug] : []);
    on(`${method} /api/user/lists/${holiday.id}/articles/${first.slug}`, serverError);
    signedIn(anna);
    await openApp(`/article/${first.slug}`);
    await openPanel();
    await expectChecked('Tatil', checked);

    await press(() => box('Tatil'));

    await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
    await expectChecked('Tatil', checked);
  },
);

test('[add-reading-lists#2.1] Escape closes the panel', async () => {
  addList('Tatil');
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  await openPanel();
  const checkbox = await find(() => box('Tatil'));

  fireEvent.keyDown(checkbox, { key: 'Escape' });

  await waitFor(() => expect(box('Tatil')).toBeNull());
});

test('[add-reading-lists#2.1] a click outside closes the panel and a click inside does not', async () => {
  addList('Tatil');
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  await openPanel();
  const input = await find(() => field('Yeni liste adı'));
  await find(() => box('Tatil'));

  const clickOn = (target: Element) => {
    fireEvent.pointerDown(target);
    fireEvent.mouseDown(target);
    fireEvent.pointerUp(target);
    fireEvent.mouseUp(target);
    fireEvent.click(target);
  };
  clickOn(input);
  expect(box('Tatil')).not.toBeNull();

  clickOn(document.querySelector('.article-content')!);

  await waitFor(() => expect(box('Tatil')).toBeNull());
});

test('[add-reading-lists#2.1] a visitor who presses the button goes to the login page', async () => {
  await openApp(`/article/${first.slug}`);

  await openPanel();

  await waitFor(() => expect(address).toBe('/login'));
  expect(callsTo('GET /api/user/lists')).toHaveLength(0);
});

test('[add-reading-lists#2.1] a draft has no add to list button', async () => {
  withArticles([{ ...first, draft: true }]);
  signedIn(jake);
  await openApp(`/article/${first.slug}`);
  await find(() => button('Diğer işlemler'));

  expect(button('Listeye Ekle')).toBeNull();
});

// 2.2: /lists sayfası ve Listelerim linki

test('[add-reading-lists#2.2] the Listelerim link on the reading list opens /lists', async () => {
  signedIn(anna);
  await openApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Listelerim' });
  expect(link.getAttribute('href')).toBe('/lists');
  fireEvent.click(link);

  await waitFor(() => expect(address).toBe('/lists'));
  await waitFor(() => expect(emptyMessage()).toBe('Henüz listeniz yok.'));
});

test('[add-reading-lists#2.2] /lists shows each list as a link with its article count', async () => {
  const holiday = addList('Tatil', [first.slug, second.slug]);
  const work = addList('İş');
  signedIn(anna);
  await openApp('/lists');

  const holidayLink = await find(() => listLink(holiday));
  const workLink = await find(() => listLink(work));

  expect(holidayLink.textContent).toContain('Tatil');
  expect(workLink.textContent).toContain('İş');
  expect(rowText(holidayLink)).toContain('2 yazı');
  expect(rowText(workLink)).toContain('0 yazı');
  expect(holidayLink.compareDocumentPosition(workLink) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
    0,
  );
  expect(emptyMessage()).toBeNull();
  expect(callsTo('GET /api/user/lists')[0].headers.get('Authorization')).toBe(
    `Token ${anna.token}`,
  );
});

test('[add-reading-lists#2.2] a list created on /lists appears with zero articles', async () => {
  signedIn(anna);
  await openApp('/lists');
  await waitFor(() => expect(emptyMessage()).toBe('Henüz listeniz yok.'));

  await createList('İş');

  const link = await find(() => (lists.length > 0 ? listLink(lists[0]) : null));
  expect(link.textContent).toContain('İş');
  expect(rowText(link)).toContain('0 yazı');
  expect(emptyMessage()).toBeNull();
  const sent = callsTo('POST /api/user/lists');
  expect(sent).toHaveLength(1);
  expect(sent[0].body.list.name).toBe('İş');
});

test('[add-reading-lists#2.2] a visitor is sent from /lists to the login page', async () => {
  await openApp('/lists');

  await waitFor(() => expect(address).toBe('/login'));
  expect(callsTo('GET /api/user/lists')).toHaveLength(0);
});

// 2.3: /lists/:id sayfası

test('[add-reading-lists#2.3] a list opens from /lists and a removed article stays removed', async () => {
  const holiday = addList('Tatil', [second.slug, first.slug]);
  signedIn(anna);
  await openApp('/lists');

  fireEvent.click(await find(() => listLink(holiday)));

  await waitFor(() => expect(cardTitles()).toEqual([second.title, first.title]));
  expect(address).toBe(`/lists/${holiday.id}`);
  expect(heading()).toBe('Tatil');

  fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Listeden Çıkar' }));

  await waitFor(() => expect(cardTitles()).toEqual([first.title]));
  expect(callsTo(`DELETE /api/user/lists/${holiday.id}/articles/${second.slug}`)).toHaveLength(1);

  closeApp();
  await openApp(`/lists/${holiday.id}`);
  await waitFor(() => expect(cardTitles()).toEqual([first.title]));
});

test('[add-reading-lists#2.3] an empty list shows its own message', async () => {
  const holiday = addList('Tatil');
  signedIn(anna);
  await openApp(`/lists/${holiday.id}`);

  await waitFor(() => expect(emptyMessage()).toBe('Bu listede yazı yok.'));
  expect(heading()).toBe('Tatil');
  expect(cards()).toHaveLength(0);
});

test('[add-reading-lists#2.3] the second page holds the first added of 21 articles', async () => {
  const many = Array.from({ length: 21 }, (_, index) => ({
    ...first,
    slug: `makale-${index + 1}`,
    title: `Makale ${index + 1}`,
  }));
  withArticles(many);
  // "Makale 1" ilk eklenendir.
  const holiday = addList('Tatil', many.map((article) => article.slug).reverse());
  signedIn(anna);
  await openApp(`/lists/${holiday.id}`);
  await waitFor(() => expect(cards()).toHaveLength(20));

  const pageTwo = Array.from(document.querySelectorAll('.pagination a, .pagination button')).find(
    (item) => item.textContent?.trim() === '2',
  );
  expect(pageTwo).toBeDefined();
  fireEvent.click(pageTwo!);

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  const sent = callsTo(`GET /api/user/lists/${holiday.id}/articles`).at(-1)!;
  expect(sent.query.get('limit')).toBe('20');
  expect(sent.query.get('offset')).toBe('20');
});

test('[add-reading-lists#2.3] renaming changes the heading and the link on /lists', async () => {
  const holiday = addList('Tatil');
  signedIn(anna);
  await openApp(`/lists/${holiday.id}`);
  await press(() => button('Adını Değiştir'));

  await fill('Liste adı', 'Gezi');
  await press(() => button('Kaydet'));

  await waitFor(() => expect(heading()).toBe('Gezi'));
  const sent = callsTo(`PUT /api/user/lists/${holiday.id}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].body.list.name).toBe('Gezi');

  closeApp();
  await openApp('/lists');
  expect((await find(() => listLink(holiday))).textContent).toContain('Gezi');
});

test('[add-reading-lists#2.3] deleting a list asks first and then goes to /lists', async () => {
  const holiday = addList('Tatil', [first.slug]);
  signedIn(anna);
  await openApp(`/lists/${holiday.id}`);

  await press(() => button('Listeyi Sil'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(heading()).toBe('Tatil');
  expect(callsTo(`DELETE /api/user/lists/${holiday.id}`)).toHaveLength(0);

  await press(() => button('Listeyi Sil'));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Listeyi Sil' }),
  );

  await waitFor(() => expect(address).toBe('/lists'));
  await waitFor(() => expect(emptyMessage()).toBe('Henüz listeniz yok.'));
  expect(listLink(holiday)).toBeNull();
  expect(callsTo(`DELETE /api/user/lists/${holiday.id}`)).toHaveLength(1);
});

test.each(['999', 'abc'])(
  '[add-reading-lists#2.3] /lists/%s that is not one of the user lists shows the not found page',
  async (id) => {
    signedIn(anna);
    await openApp(`/lists/${id}`);

    await waitFor(() =>
      expect(document.querySelector('.not-found-page')?.textContent).toContain('Sayfa bulunamadı'),
    );
    // Bulunamadı ekranı adres tanımsız olduğu için değil, API 404 döndüğü için açılır.
    expect(callsTo(`GET /api/user/lists/${id}/articles`).length).toBeGreaterThan(0);
  },
);

// 2.4: `name` ve `list` hatalarının Türkçe metinleri

test.each([
  { message: "can't be blank", sentence: 'Liste adı boş bırakılamaz' },
  {
    message: 'is too long (maximum is 50 characters)',
    sentence: 'Liste adı en fazla 50 karakter olabilir',
  },
  { message: 'is invalid', sentence: 'Liste adı geçersiz' },
  { message: 'has already been taken', sentence: 'Liste adı zaten kullanılıyor' },
])(
  '[add-reading-lists#2.4] the name error "$message" is shown in Turkish on /lists',
  async ({ message, sentence }) => {
    on('POST /api/user/lists', () => nameError(message));
    signedIn(anna);
    await openApp('/lists');

    await createList('Tatil');

    await waitFor(() => expect(pageText()).toContain(sentence));
  },
);

test('[add-reading-lists#2.4] a taken name is reported in the article panel', async () => {
  addList('Tatil');
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  await openPanel();
  await find(() => box('Tatil'));

  await createList('tatil');

  await waitFor(() => expect(pageText()).toContain('Liste adı zaten kullanılıyor'));
});

test('[add-reading-lists#2.4] a taken name is reported when renaming a list', async () => {
  addList('Tatil');
  const work = addList('İş');
  on(`PUT /api/user/lists/${work.id}`, () => nameError('has already been taken'));
  signedIn(anna);
  await openApp(`/lists/${work.id}`);
  await press(() => button('Adını Değiştir'));

  await fill('Liste adı', 'tatil');
  await press(() => button('Kaydet'));

  await waitFor(() => expect(pageText()).toContain('Liste adı zaten kullanılıyor'));
  expect(heading()).toBe('İş');
});

test('[add-reading-lists#2.4] a list that no longer exists is reported in Turkish', async () => {
  const holiday = addList('Tatil');
  on(`POST /api/user/lists/${holiday.id}/articles/${first.slug}`, listNotFound);
  signedIn(anna);
  await openApp(`/article/${first.slug}`);
  await openPanel();

  await press(() => box('Tatil'));

  await waitFor(() => expect(pageText()).toContain('Liste bulunamadı'));
});
