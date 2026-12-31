// add-follow-groups unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Koyu tema ve 360 px görünümü, public/styles.css'in DOM'a uygulanmasıyla
// (./styles-cascade, ./css-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { contrast } from './styles-cascade';

const anna = {
  username: 'anna',
  email: 'anna@example.com',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    reply: true,
    mention: true,
    favorite: true,
    article: true,
  },
};

const FAILED = 'İstek tamamlanamadı';
const TAKEN = 'Grup adı zaten kullanılıyor';
const LIMIT = 'En fazla 10 grup oluşturabilirsiniz';

const articleOf = (username: string, slug: string, title: string) => ({
  slug,
  title,
  description: 'Özet',
  body: 'Gövde',
  tagList: [] as string[],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username, bio: null, image: null, following: true },
});

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | null;
  body: any;
};

type Handler = () => Response;

// Gruplar açılış sırasıyla durur.
type Group = { id: number; name: string; authors: string[] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });
const groupNotFound = () => json(404, { errors: { group: ['not found'] } });
const nameTaken = () => json(422, { errors: { name: ['has already been taken'] } });
const limitReached = () => json(422, { errors: { groups: ['limit reached (maximum is 10)'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let groups: Group[];
let followed: Set<string>;
let articles: ReturnType<typeof articleOf>[];
let nextId: number;
// Uygulamanın o anki adresi.
let address: string;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

function addGroup(name: string, authors: string[] = []) {
  const group = { id: nextId++, name, authors: [...authors].sort() };
  groups.push(group);
  for (const author of authors) followed.add(author);
  return group;
}

const groupBody = (group: Group) => ({
  id: group.id,
  name: group.name,
  authors: [...group.authors],
});

const lower = (name: string) => name.toLocaleLowerCase('tr');

// `/api/user/groups` altındaki sahte API.
function groupApi(call: ApiCall): Response | undefined {
  const match = /^\/api\/user\/groups(?:\/([^/]+)(?:\/(articles)|\/authors\/(.+))?)?$/.exec(
    call.path,
  );
  if (!match) return undefined;
  if (call.authorization !== `Token ${anna.token}`) {
    return json(401, { errors: { token: ['is missing'] } });
  }
  const [, id, listing, rawAuthor] = match;
  const name = String(call.body?.group?.name ?? '').trim();
  if (id === undefined) {
    if (call.method === 'GET') return json(200, { groups: groups.map(groupBody) });
    if (call.method !== 'POST') return undefined;
    if (groups.some((group) => lower(group.name) === lower(name))) return nameTaken();
    if (groups.length >= 10) return limitReached();
    return json(201, { group: groupBody(addGroup(name)) });
  }
  const group = groups.find((item) => String(item.id) === id);
  if (!group) return groupNotFound();
  if (listing) {
    const limit = Number(call.query.get('limit') ?? 20);
    const offset = Number(call.query.get('offset') ?? 0);
    const found = articles.filter((article) => group.authors.includes(article.author.username));
    return json(200, {
      group: groupBody(group),
      articles: found.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
      articlesCount: found.length,
    });
  }
  if (rawAuthor !== undefined) {
    const author = decodeURIComponent(rawAuthor);
    if (call.method === 'POST') {
      group.authors = [...new Set([...group.authors, author])].sort();
    } else if (call.method === 'DELETE') {
      group.authors = group.authors.filter((item) => item !== author);
    } else return undefined;
    return json(200, { group: groupBody(group) });
  }
  if (call.method === 'PUT') {
    if (groups.some((item) => item !== group && lower(item.name) === lower(name))) {
      return nameTaken();
    }
    group.name = name;
    return json(200, { group: groupBody(group) });
  }
  if (call.method === 'DELETE') {
    groups = groups.filter((item) => item !== group);
    return new Response(null, { status: 204 });
  }
  return undefined;
}

function profileApi(call: ApiCall): Response | undefined {
  const match = /^\/api\/profiles\/([^/]+)(\/follow)?$/.exec(call.path);
  if (!match) return undefined;
  const username = decodeURIComponent(match[1]);
  if (match[2]) {
    if (call.method === 'POST') followed.add(username);
    else {
      followed.delete(username);
      for (const group of groups) {
        group.authors = group.authors.filter((item) => item !== username);
      }
    }
  }
  return json(200, {
    profile: {
      username,
      bio: null,
      image: null,
      following: call.authorization !== null && followed.has(username),
      followersCount: followed.has(username) ? 1 : 0,
      blocking: false,
      muted: false,
    },
  });
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  if (handler) return handler();
  return groupApi(call) ?? profileApi(call) ?? json(404, { errors: { article: ['not found'] } });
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
  groups = [];
  followed = new Set();
  articles = [];
  nextId = 1;
  address = '';
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/articles/feed', () => json(200, { articles: [], articlesCount: 0 }));
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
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
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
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

const profilePath = (username: string) => `/profile/${encodeURIComponent(username)}`;

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });
const box = (name: string) => screen.queryByRole<HTMLInputElement>('checkbox', { name });
const field = (label: string) =>
  (screen.queryByLabelText(label) ??
    screen.queryByPlaceholderText(label)) as HTMLInputElement | null;

async function find<T>(query: () => T | null) {
  await waitFor(() => expect(query()).not.toBeNull(), { timeout: 3000 });
  return query()!;
}

// İstek sürerken devre dışı kalabilen öğe, kullanılabilir olunca tıklanır.
async function press(query: () => HTMLButtonElement | HTMLInputElement | null) {
  await waitFor(
    () => {
      expect(query()).not.toBeNull();
      expect(query()!.disabled).toBe(false);
    },
    { timeout: 3000 },
  );
  fireEvent.click(query()!);
}

async function fill(label: string, value: string) {
  fireEvent.change(await find(() => field(label)), { target: { value } });
}

async function createGroup(name: string) {
  await fill('Yeni grup adı', name);
  await press(() => button('Oluştur'));
}

async function expectChecked(name: string, checked: boolean) {
  await waitFor(() => expect(box(name)?.checked).toBe(checked), { timeout: 3000 });
}

const openPanel = (username: string) => press(() => button(`Gruba Ekle: ${username}`));
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const pageText = () => document.body.textContent ?? '';
const shows = (text: string) =>
  waitFor(() => expect(pageText()).toContain(text), { timeout: 3000 });
const emptyMessages = () =>
  Array.from(document.querySelectorAll('.empty-feed-message'), (item) => item.textContent?.trim());
const showsEmpty = (text: string) =>
  waitFor(() => expect(emptyMessages()).toEqual([text]), { timeout: 3000 });
const heading = () => document.querySelector('h1')?.textContent?.trim();
const showsHeading = (text: string) =>
  waitFor(() => expect(heading()).toBe(text), { timeout: 3000 });
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.article-preview'));
const cardTitles = () =>
  cards().map((card) =>
    card.querySelector('.preview-link h1, .preview-link h2')?.textContent?.trim(),
  );
const showsCards = (titles: string[]) =>
  waitFor(() => expect(cardTitles()).toEqual(titles), { timeout: 3000 });
const members = () => Array.from(document.querySelectorAll<HTMLElement>('.group-author'));

const groupLink = (group: Group) =>
  document.querySelector<HTMLAnchorElement>(`a[href="/groups/${group.id}"]`);

// Linkin, başka bir grubun linkini içermeyen en geniş çevresindeki metin.
function rowText(link: HTMLAnchorElement) {
  let row: HTMLElement = link;
  while (
    row.parentElement &&
    row.parentElement.querySelectorAll('a[href^="/groups/"]').length === 1
  ) {
    row = row.parentElement;
  }
  return row.textContent ?? '';
}

// --- 2.1: API çağrıları ve hata metinleri ---

test('[add-follow-groups#2.1] group requests carry the token and the group name', async () => {
  signIn();
  await openApp('/groups');

  await createGroup('Yemek');

  await waitFor(() => expect(callsTo('POST /api/user/groups')).toHaveLength(1));
  const sent = callsTo('POST /api/user/groups')[0];
  expect(sent.body).toEqual({ group: { name: 'Yemek' } });
  expect(sent.authorization).toBe(`Token ${anna.token}`);
  expect(callsTo('GET /api/user/groups')[0].authorization).toBe(`Token ${anna.token}`);
});

test.each([
  { error: 'a taken name', answer: nameTaken, sentence: TAKEN },
  { error: 'the group limit', answer: limitReached, sentence: LIMIT },
])(
  '[add-follow-groups#2.1] $error is reported in Turkish on /groups',
  async ({ answer, sentence }) => {
    on('POST /api/user/groups', answer);
    signIn();
    await openApp('/groups');

    await createGroup('Yemek');

    await shows(sentence);
  },
);

test('[add-follow-groups#2.1] the group limit is reported in Turkish in the profile panel', async () => {
  for (let index = 1; index <= 10; index += 1) addGroup(`Grup ${index}`);
  followed.add('veli');
  signIn();
  await openApp(profilePath('veli'));
  await openPanel('veli');
  await find(() => box('Grup 10'));

  await createGroup('Spor');

  await shows(LIMIT);
  expect(box('Spor')).toBeNull();
});

test('[add-follow-groups#2.1] a taken name is reported when renaming a group', async () => {
  addGroup('Yemek');
  const work = addGroup('İş');
  signIn();
  await openApp(`/groups/${work.id}`);
  await press(() => button('Adını Değiştir'));

  await fill('Grup adı', 'yemek');
  await press(() => button('Kaydet'));

  await shows(TAKEN);
  expect(heading()).toBe('İş');
});

// --- 2.2: /groups sayfası ve Gruplarım linki ---

test('[add-follow-groups#2.2] the Gruplarım link on Akışım opens /groups', async () => {
  signIn();
  await openApp('/?feed=following');

  const link = await screen.findByRole('link', { name: 'Gruplarım' }, { timeout: 3000 });
  expect(link.getAttribute('href')).toBe('/groups');
  fireEvent.click(link);

  await waitFor(() => expect(address).toBe('/groups'));
  await showsEmpty('Henüz grubunuz yok.');
});

test('[add-follow-groups#2.2] /groups shows each group as a link with its author count', async () => {
  const food = addGroup('Yemek', ['veli', 'ayse']);
  const work = addGroup('İş');
  signIn();
  await openApp('/groups');

  const foodLink = await find(() => groupLink(food));
  const workLink = await find(() => groupLink(work));

  expect(foodLink.textContent).toContain('Yemek');
  expect(workLink.textContent).toContain('İş');
  expect(rowText(foodLink)).toContain('2 yazar');
  expect(rowText(workLink)).toContain('0 yazar');
  expect(foodLink.compareDocumentPosition(workLink) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(emptyMessages()).toEqual([]);
});

test('[add-follow-groups#2.2] a new group appears on /groups and the eleventh is refused', async () => {
  const existing = Array.from({ length: 9 }, (_, index) => addGroup(`Grup ${index + 1}`));
  signIn();
  await openApp('/groups');
  await find(() => groupLink(existing[8]));

  await createGroup('Yemek');

  const link = await find(() => screen.queryByRole<HTMLAnchorElement>('link', { name: /Yemek/ }));
  expect(rowText(link)).toContain('0 yazar');

  await createGroup('Spor');

  await shows(LIMIT);
  expect(screen.queryByRole('link', { name: /Spor/ })).toBeNull();
});

test('[add-follow-groups#2.2] a visitor is sent from /groups to the login page', async () => {
  await openApp('/groups');

  await waitFor(() => expect(address).toBe('/login'));
  expect(callsTo('GET /api/user/groups')).toHaveLength(0);
});

// --- 2.3: /groups/:id sayfası ---

test('[add-follow-groups#2.3] a group opens from /groups with its members and their articles only', async () => {
  const food = addGroup('Yemek', ['veli']);
  followed.add('ayse');
  articles = [articleOf('veli', 'corba', 'Çorba'), articleOf('ayse', 'kod', 'Kod')];
  signIn();
  await openApp('/groups');

  fireEvent.click(await find(() => groupLink(food)));

  await showsCards(['Çorba']);
  expect(address).toBe(`/groups/${food.id}`);
  expect(heading()).toBe('Yemek');
  expect(members()).toHaveLength(1);
  expect(members()[0].querySelector('a[href="/profile/veli"]')?.textContent).toContain('veli');
  expect(within(members()[0]).getByRole('button', { name: 'Gruptan Çıkar: veli' })).toBeTruthy();
});

test('[add-follow-groups#2.3] removing a member drops their articles without a reload', async () => {
  const username = 'c# / d';
  const food = addGroup('Yemek', [username, 'veli']);
  articles = [articleOf(username, 'corba', 'Çorba'), articleOf('veli', 'kek', 'Kek')];
  signIn();
  await openApp(`/groups/${food.id}`);
  await showsCards(['Çorba', 'Kek']);

  await press(() => button(`Gruptan Çıkar: ${username}`));

  await showsCards(['Kek']);
  expect(members()).toHaveLength(1);
  expect(groups[0].authors).toEqual(['veli']);

  await press(() => button('Gruptan Çıkar: veli'));

  await showsEmpty('Bu grupta yazar yok.');
  expect(cards()).toHaveLength(0);
  expect(members()).toHaveLength(0);
});

test('[add-follow-groups#2.3] a group whose authors wrote nothing says so', async () => {
  const food = addGroup('Yemek', ['veli']);
  signIn();
  await openApp(`/groups/${food.id}`);

  await showsEmpty('Bu grupta yazı yok.');
  expect(members()).toHaveLength(1);
  expect(cards()).toHaveLength(0);
});

test('[add-follow-groups#2.3] the second page holds the last of 21 articles', async () => {
  const food = addGroup('Yemek', ['veli']);
  articles = Array.from({ length: 21 }, (_, index) =>
    articleOf('veli', `yazi-${index + 1}`, `Yazı ${index + 1}`),
  );
  signIn();
  await openApp(`/groups/${food.id}`);
  await waitFor(() => expect(cards()).toHaveLength(20), { timeout: 3000 });

  const pageTwo = Array.from(document.querySelectorAll('.pagination a, .pagination button')).find(
    (item) => item.textContent?.trim() === '2',
  );
  expect(pageTwo).toBeDefined();
  fireEvent.click(pageTwo!);

  await showsCards(['Yazı 21']);
  const sent = callsTo(`GET /api/user/groups/${food.id}/articles`).at(-1)!;
  expect(sent.query.get('limit')).toBe('20');
  expect(sent.query.get('offset')).toBe('20');
});

test('[add-follow-groups#2.3] renaming changes the heading', async () => {
  const food = addGroup('Yemek');
  signIn();
  await openApp(`/groups/${food.id}`);
  await press(() => button('Adını Değiştir'));

  await fill('Grup adı', 'Mutfak');
  await press(() => button('Kaydet'));

  await showsHeading('Mutfak');
  const sent = callsTo(`PUT /api/user/groups/${food.id}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({ group: { name: 'Mutfak' } });
});

test('[add-follow-groups#2.3] deleting a group asks first and then goes to /groups', async () => {
  const food = addGroup('Yemek', ['veli']);
  signIn();
  await openApp(`/groups/${food.id}`);

  await press(() => button('Grubu Sil'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(heading()).toBe('Yemek');
  expect(callsTo(`DELETE /api/user/groups/${food.id}`)).toHaveLength(0);

  await press(() => button('Grubu Sil'));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Grubu Sil' }),
  );

  await waitFor(() => expect(address).toBe('/groups'));
  await showsEmpty('Henüz grubunuz yok.');
  expect(groupLink(food)).toBeNull();
  expect(callsTo(`DELETE /api/user/groups/${food.id}`)).toHaveLength(1);
});

test('[add-follow-groups#2.3] an address that is not one of the user groups shows the not found page', async () => {
  signIn();
  await openApp('/groups/999');

  await waitFor(
    () =>
      expect(document.querySelector('.not-found-page')?.textContent).toContain('Sayfa bulunamadı'),
    { timeout: 3000 },
  );
  // Bulunamadı ekranı adres tanımsız olduğu için değil, API yanıtına göre açılır.
  await waitFor(() =>
    expect(calls.some((call) => call.path.startsWith('/api/user/groups'))).toBe(true),
  );
});

// --- 2.4: profil sayfasındaki düğme ve panel ---

test('[add-follow-groups#2.4] checking and unchecking boxes is kept after reopening', async () => {
  const food = addGroup('Yemek');
  const software = addGroup('Yazılım');
  followed.add('veli');
  signIn();
  await openApp(profilePath('veli'));
  await openPanel('veli');
  await expectChecked('Yemek', false);
  await expectChecked('Yazılım', false);

  await press(() => box('Yemek'));
  await expectChecked('Yemek', true);
  await press(() => box('Yazılım'));
  await expectChecked('Yazılım', true);
  await press(() => box('Yazılım'));
  await expectChecked('Yazılım', false);

  await waitFor(() =>
    expect(callsTo(`DELETE /api/user/groups/${software.id}/authors/veli`)).toHaveLength(1),
  );
  expect(callsTo(`POST /api/user/groups/${food.id}/authors/veli`)).toHaveLength(1);

  closeApp();
  await openApp(profilePath('veli'));
  await openPanel('veli');
  await expectChecked('Yemek', true);
  await expectChecked('Yazılım', false);
});

test('[add-follow-groups#2.4] a username with a slash is added to and removed from a group', async () => {
  const username = 'c# / d';
  addGroup('Yemek');
  followed.add(username);
  signIn();
  await openApp(profilePath(username));
  await openPanel(username);

  await press(() => box('Yemek'));
  await waitFor(() => expect(groups[0].authors).toEqual([username]));
  await expectChecked('Yemek', true);

  await press(() => box('Yemek'));
  await waitFor(() => expect(groups[0].authors).toEqual([]));
});

test('[add-follow-groups#2.4] creating a group in the panel puts the author in it', async () => {
  followed.add('veli');
  signIn();
  await openApp(profilePath('veli'));
  await openPanel('veli');

  await createGroup('Yemek');

  await expectChecked('Yemek', true);
  await waitFor(() =>
    expect(groups.map(({ name, authors }) => ({ name, authors }))).toEqual([
      { name: 'Yemek', authors: ['veli'] },
    ]),
  );
});

test('[add-follow-groups#2.4] the button follows the follow state without a reload', async () => {
  signIn();
  await openApp(profilePath('veli'));
  await find(() => button('Takip et: veli'));
  expect(button('Gruba Ekle: veli')).toBeNull();

  await press(() => button('Takip et: veli'));
  await find(() => button('Gruba Ekle: veli'));

  await press(() => button('Takibi bırak: veli'));
  await waitFor(() => expect(button('Gruba Ekle: veli')).toBeNull());
});

test('[add-follow-groups#2.4] a visitor and the own profile have no button', async () => {
  followed.add('veli');
  signIn();
  await openApp(profilePath('veli'));
  await find(() => button('Gruba Ekle: veli'));

  closeApp();
  await openApp(profilePath(anna.username));
  await screen.findByRole('link', { name: /Profil Ayarlarını Düzenle/ });
  await settle();
  expect(screen.queryByRole('button', { name: /^Gruba Ekle/ })).toBeNull();

  closeApp();
  localStorage.clear();
  await openApp(profilePath('veli'));
  await find(() => button('Takip et: veli'));
  await settle();
  expect(screen.queryByRole('button', { name: /^Gruba Ekle/ })).toBeNull();
});

test.each([
  { method: 'POST', checked: false },
  { method: 'DELETE', checked: true },
])(
  '[add-follow-groups#2.4] a failing $method request restores the box and shows an error',
  async ({ method, checked }) => {
    const food = addGroup('Yemek', checked ? ['veli'] : []);
    followed.add('veli');
    on(`${method} /api/user/groups/${food.id}/authors/veli`, serverError);
    signIn();
    await openApp(profilePath('veli'));
    await openPanel('veli');
    await expectChecked('Yemek', checked);

    await press(() => box('Yemek'));

    await shows(FAILED);
    await expectChecked('Yemek', checked);

    await createGroup('yemek');

    await shows(TAKEN);
  },
);

// --- 2.5: koyu tema ve 360 px ---

// Uzun, boşluksuz 50 karakterlik grup adı.
const LONG_NAME = 'x'.repeat(50);

function useDarkTheme() {
  localStorage.setItem('theme', 'dark');
  document.documentElement.setAttribute('data-theme', 'dark');
}

function expectReadable(...elements: Element[]) {
  for (const element of elements) {
    expect(contrast(element, 360), element.textContent ?? '').toBeGreaterThanOrEqual(4.5);
  }
}

// 360 px'te boşluksuz uzun metin satır kırar.
function expectWraps(element: Element) {
  const styles = computedStyles(360);
  const inherited = (property: string) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  expect(
    /anywhere|break-word/.test(inherited('overflow-wrap') ?? inherited('word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited('word-break') ?? ''),
    element.outerHTML,
  ).toBe(true);
  expect(inherited('white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
}

test('[add-follow-groups#2.5] /groups is readable in the dark theme and wraps a long name', async () => {
  const group = addGroup(LONG_NAME);
  signIn();
  useDarkTheme();
  await openApp('/groups');

  const link = await find(() => groupLink(group));
  const name = within(link).queryByText(LONG_NAME) ?? link;

  expectReadable(name);
  expectWraps(name);
});

test('[add-follow-groups#2.5] the group page is readable in the dark theme and wraps a long name', async () => {
  const group = addGroup(LONG_NAME, ['veli']);
  signIn();
  useDarkTheme();
  await openApp(`/groups/${group.id}`);
  await showsHeading(LONG_NAME);

  const title = document.querySelector('h1')!;
  const remove = await find(() => button('Gruptan Çıkar: veli'));
  const rename = await find(() => button('Adını Değiştir'));

  expectReadable(title, members()[0].querySelector('a[href="/profile/veli"]')!, remove, rename);
  expectWraps(title);
});

test('[add-follow-groups#2.5] the profile panel is readable in the dark theme and wraps a long name', async () => {
  addGroup(LONG_NAME);
  followed.add('veli');
  signIn();
  useDarkTheme();
  await openApp(profilePath('veli'));
  const opener = await find(() => button('Gruba Ekle: veli'));
  expectReadable(opener);

  fireEvent.click(opener);
  const checkbox = await find(() => box(LONG_NAME));
  const label = checkbox.closest('label') ?? checkbox.parentElement!;
  const name = within(label).queryByText(LONG_NAME) ?? label;

  expectReadable(name);
  expectWraps(name);
});
