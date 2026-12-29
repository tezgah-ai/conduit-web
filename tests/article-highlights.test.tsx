// add-article-highlights unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// tarayıcı seçimi (Selection/Range) ve public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı
// için butonun ekrandaki yeri burada ölçülmez; tema ve yazdırma görünümü stil dosyasının sayfanın
// öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, type Rgba } from './css-cascade';

const user = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
});

type User = ReturnType<typeof user>;

// Makalelerin yazarı jake'tir; anna okuyucudur.
const jake = user('jake');
const anna = user('anna');

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'Birinci cümle. İkinci cümle.\n\nÜçüncü cümle burada.',
  tagList: ['dragons'],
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const second = { ...dragon, slug: 'second-article', title: 'İkinci makale' };

const highlightsPath = (slug: string) => `/api/articles/${slug}/highlights`;
const GET = `GET ${highlightsPath(dragon.slug)}`;
const POST = `POST ${highlightsPath(dragon.slug)}`;

type Highlight = { id: number; text: string; occurrence: number };
type ApiCall = { method: string; path: string; headers: Headers; body: any };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

let calls: ApiCall[];
let routes: Record<string, Handler>;
// Anahtar: `<kullanıcı adı> <slug>`.
let saved: Map<string, Highlight[]>;
let nextId: number;
let navigateTo: (path: string) => unknown;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const caller = (call: ApiCall) =>
  [jake, anna].find((item) => call.headers.get('Authorization') === `Token ${item.token}`);

// `/api/articles/:slug/highlights[/:id]` altındaki sahte API.
function highlightApi(call: ApiCall): Response | undefined {
  const match = /^\/api\/articles\/([^/]+)\/highlights(?:\/(\d+))?$/.exec(call.path);
  if (!match) return undefined;
  const owner = caller(call);
  if (!owner) return json(401, { errors: { token: ['is missing'] } });
  const key = `${owner.username} ${decodeURIComponent(match[1])}`;
  const list = saved.get(key) ?? [];
  if (call.method === 'GET') return json(200, { highlights: list });
  if (call.method === 'POST') {
    const { text, occurrence } = call.body.highlight;
    const existing = list.find((item) => item.text === text && item.occurrence === occurrence);
    if (existing) return json(200, { highlight: existing });
    const highlight = { id: nextId++, text, occurrence };
    saved.set(key, [...list, highlight]);
    return json(201, { highlight });
  }
  if (call.method === 'DELETE') {
    saved.set(
      key,
      list.filter((item) => item.id !== Number(match[2])),
    );
    return new Response(null, { status: 204 });
  }
  return undefined;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  if (handler) return handler(call);
  return highlightApi(call) ?? notFound();
}

function withArticle(article: typeof dragon) {
  const path = `/api/articles/${article.slug}`;
  on(`GET ${path}`, () => json(200, { article }));
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
}

const withBody = (body: string) => withArticle({ ...dragon, body });

// Saklanmış cümleler: `[metin, occurrence]`.
function storedFor(account: User, ...items: [string, number?][]) {
  saved.set(
    `${account.username} ${dragon.slug}`,
    items.map(([text, occurrence = 0]) => ({ id: nextId++, text, occurrence })),
  );
}

const stored = (...items: [string, number?][]) => storedFor(anna, ...items);

beforeEach(() => {
  calls = [];
  routes = {};
  saved = new Map();
  nextId = 1;
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  withArticle(dragon);
  withArticle(second);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
  // jsdom seçimin ekrandaki yerini vermez.
  const rect = {
    x: 20,
    y: 300,
    top: 300,
    left: 20,
    right: 220,
    bottom: 320,
    width: 200,
    height: 20,
    toJSON: () => ({}),
  } as DOMRect;
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => [rect] as unknown as DOMRectList;
  // jsdom <dialog> yöntemlerini sağlamayabilir.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(account: User = anna) {
  localStorage.setItem('jwtToken', account.token);
  on('GET /api/user', () => json(200, { user: account }));
}

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    navigateTo = useNavigate();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

async function goTo(path: string) {
  await act(async () => {
    await navigateTo(path);
  });
}

const heading = () => document.querySelector('.article-page h1')?.textContent;

async function shownArticle(title: string) {
  await waitFor(() => expect(heading()).toBe(title));
}

async function openArticle(article: { slug: string; title: string } = dragon) {
  await renderApp(`/article/${article.slug}`);
  await shownArticle(article.title);
}

// Bekleyen cevapların ve ardından gelen çizimlerin bitmesini bekler.
const settle = (ms = 50) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const content = () => document.querySelector<HTMLElement>('.article-content')!;
const area = () => document.querySelector<HTMLElement>('.article-highlights');
const marks = () => Array.from(document.querySelectorAll<HTMLElement>('mark.highlight'));

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

// İşaretli karakterler; iç içe işaretlerde de her karakter bir kez sayılır. Boşluklar atılır.
const markedText = () =>
  textNodes(content())
    .filter((node) => node.parentElement!.closest('mark.highlight'))
    .map((node) => node.data)
    .join('')
    .replace(/\s+/g, '');

const compact = (text: string) => text.replace(/\s+/g, '');

async function marked(expected: string) {
  await waitFor(() => expect(markedText()).toBe(compact(expected)));
}

// `root` metnindeki konumun metin düğümü ve düğüm içi karşılığı.
function point(root: Node, index: number, end: boolean): [Text, number] {
  let rest = index;
  for (const node of textNodes(root)) {
    if (rest < node.length || (end && rest === node.length)) return [node, rest];
    rest -= node.length;
  }
  throw new Error('position outside text');
}

function indexIn(root: Node, text: string, nth: number) {
  let index = -1;
  for (let count = 0; count <= nth; count++) {
    index = root.textContent!.indexOf(text, index + 1);
    if (index < 0) throw new Error(`text not found: ${text}`);
  }
  return index;
}

async function selectRange(start: [Text, number], end: [Text, number]) {
  const range = document.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  const target = start[0].parentElement!;
  await act(async () => {
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.pointerUp(target);
    fireEvent.mouseUp(target);
    fireEvent.touchEnd(target);
    fireEvent.keyUp(target, { key: 'Shift' });
    fireEvent(document, new Event('selectionchange'));
  });
}

// `root` içinde `text` metninin `nth` (0'dan) geçişini seçer.
async function select(text: string, nth = 0, root: Node = content()) {
  const index = indexIn(root, text, nth);
  await selectRange(point(root, index, false), point(root, index + text.length, true));
}

// Gövdede `from` metninin başından `to` metninin sonuna kadar seçer.
async function selectFromTo(from: string, to: string) {
  const root = content();
  await selectRange(
    point(root, indexIn(root, from, 0), false),
    point(root, indexIn(root, to, 0) + to.length, true),
  );
}

async function clearSelection() {
  await act(async () => {
    window.getSelection()!.removeAllRanges();
    fireEvent.pointerUp(document.body);
    fireEvent.mouseUp(document.body);
    fireEvent(document, new Event('selectionchange'));
  });
}

const saveButton = () => screen.queryByRole('button', { name: 'Sakla' });

const findSaveButton = () => screen.findByRole('button', { name: 'Sakla' });

async function noSaveButton() {
  await settle(300);
  expect(saveButton()).toBeNull();
}

// Tarayıcı gibi basar: `pointerdown` ya da `mousedown` engellenmezse seçim kaybolur.
async function pressSave() {
  const button = await findSaveButton();
  const pointer = fireEvent.pointerDown(button);
  const mouse = fireEvent.mouseDown(button);
  if (pointer && mouse) await clearSelectionOnPress();
  await settle();
  fireEvent.pointerUp(button);
  fireEvent.mouseUp(button);
  fireEvent.click(button);
}

async function clearSelectionOnPress() {
  await act(async () => {
    window.getSelection()!.removeAllRanges();
    fireEvent(document, new Event('selectionchange'));
  });
}

async function postedHighlight() {
  await pressSave();
  await waitFor(() => expect(callsTo(POST)).toHaveLength(1));
  return callsTo(POST)[0].body;
}

const errors = () =>
  Array.from(area()?.querySelectorAll('.error-messages li') ?? [], (li) => li.textContent?.trim());

// Saklanan cümlenin liste öğesi.
function item(text: string): HTMLElement {
  const found = Array.from(area()?.querySelectorAll('li') ?? []).filter(
    (li) => !li.closest('.error-messages') && squash(li.textContent!).includes(text),
  );
  expect(found, text).toHaveLength(1);
  return found[0];
}

async function findItem(text: string) {
  await waitFor(() => item(text));
  return item(text);
}

const remove = async (text: string) =>
  fireEvent.click(within(await findItem(text)).getByRole('button', { name: 'Kaldır' }));

// --- 2.1: seçimin okunması ---

test('[add-article-highlights#2.1] the selected sentence is sent with occurrence 0', async () => {
  signedIn();
  await openArticle();

  await select('İkinci cümle.');

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'İkinci cümle.', occurrence: 0 },
  });
  expect(callsTo(POST)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-highlights#2.1] whitespace runs become one space and the ends are trimmed', async () => {
  signedIn();
  withBody('Başta bir   satır\nikinci satır sonda.');
  await openArticle();

  await select(' bir   satır\nikinci ');

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'bir satır ikinci', occurrence: 0 },
  });
});

test('[add-article-highlights#2.1] a selection over two paragraphs and bold text is one sentence', async () => {
  signedIn();
  withBody('İlk paragrafta **kalın** sözcük var.\n\nİkinci paragraf.');
  await openArticle();

  await selectFromTo('kalın', 'İkinci paragraf.');

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'kalın sözcük var. İkinci paragraf.', occurrence: 0 },
  });
});

test('[add-article-highlights#2.1] the occurrence counts earlier matches of the same text', async () => {
  signedIn();
  withBody('Aynı **cümle** burada.\n\nAra metin.\n\nAynı cümle   burada.');
  await openArticle();

  await select('Aynı cümle   burada.');

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'Aynı cümle burada.', occurrence: 1 },
  });
});

test('[add-article-highlights#2.1] the occurrence is case sensitive', async () => {
  signedIn();
  withBody('Elma al. elma ver. Elma ye.');
  await openArticle();

  await select('Elma', 1);

  expect(await postedHighlight()).toEqual({ highlight: { text: 'Elma', occurrence: 1 } });
});

test('[add-article-highlights#2.1] the occurrence stays right when an earlier match is marked', async () => {
  signedIn();
  withBody('Tekrar eden söz.\n\nTekrar eden söz.');
  stored(['Tekrar eden söz.', 0]);
  await openArticle();
  await marked('Tekrar eden söz.');

  await select('Tekrar eden söz.', 1);

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'Tekrar eden söz.', occurrence: 1 },
  });
});

test('[add-article-highlights#2.1] Sakla is not shown for a selection outside the body', async () => {
  signedIn();
  await openArticle();
  await select('Birinci cümle.');
  await findSaveButton();

  await clearSelection();
  await waitFor(() => expect(saveButton()).toBeNull());

  const title = document.querySelector('.article-page h1')!;
  await select('train your', 0, title);
  await noSaveButton();

  const tag = textNodes(document.querySelector('.article-main .tag-list')!)[0];
  await selectRange(point(content(), indexIn(content(), 'Üçüncü', 0), false), [tag, tag.length]);
  await noSaveButton();
});

test('[add-article-highlights#2.1] Sakla is not shown for a selection of only whitespace', async () => {
  signedIn();
  await openArticle();
  await select('Birinci cümle.');
  await findSaveButton();

  await select(' ');

  await waitFor(() => expect(saveButton()).toBeNull());
});

test('[add-article-highlights#2.1] a visitor gets no Sakla, marks or list', async () => {
  stored(['Birinci cümle.']);
  await openArticle();

  await select('İkinci cümle.');

  await noSaveButton();
  expect(marks()).toHaveLength(0);
  expect(area()).toBeNull();
});

test('[add-article-highlights#2.1] the author can save a sentence of their own article', async () => {
  signedIn(jake);
  await openArticle();

  await select('Birinci cümle.');

  expect(await postedHighlight()).toEqual({
    highlight: { text: 'Birinci cümle.', occurrence: 0 },
  });
});

// --- 2.2: Sakla butonu ---

test('[add-article-highlights#2.2] pressing Sakla keeps the selection long enough to save it', async () => {
  signedIn();
  await openArticle();
  await select('Üçüncü cümle burada.');

  await pressSave();

  await marked('Üçüncü cümle burada.');
  expect(callsTo(POST)).toHaveLength(1);
  expect(callsTo(POST)[0].body).toEqual({
    highlight: { text: 'Üçüncü cümle burada.', occurrence: 0 },
  });
});

test('[add-article-highlights#2.2] Sakla is displayed on a narrow screen', async () => {
  signedIn();
  await openArticle();

  await select('Birinci cümle.');
  const button = await findSaveButton();

  expect(computedStyles(360).displayed(button)).toBe(true);
});

// --- 2.3: gövdedeki işaretler ---

test('[add-article-highlights#2.3] a saved sentence is marked and stays marked after reopening', async () => {
  signedIn();
  await openArticle();
  await select('İkinci cümle.');
  await pressSave();
  await marked('İkinci cümle.');

  cleanup();
  await openArticle();

  await marked('İkinci cümle.');
  expect(squash(content().textContent!)).toBe('Birinci cümle. İkinci cümle. Üçüncü cümle burada.');
});

test('[add-article-highlights#2.3] matching is case sensitive', async () => {
  signedIn();
  withBody('Elma al, sonra elma ver.');
  stored(['elma']);
  await openArticle();

  await marked('elma');
  expect(marks().map((mark) => mark.textContent)).toEqual(['elma']);
});

test('[add-article-highlights#2.3] a stored single space matches a line break in the body', async () => {
  signedIn();
  withBody('Başta bir   satır\nikinci satır sonda.');
  stored(['bir satır ikinci']);
  await openArticle();

  await marked('bir satır ikinci');
});

test('[add-article-highlights#2.3] a sentence over several elements is marked as a whole', async () => {
  signedIn();
  withBody('Önce bu. Sonra **kalın** sözcük.\n\n- liste öğesi\n\nSon paragraf.');
  stored(['Sonra kalın sözcük. liste öğesi']);
  await openArticle();

  await marked('Sonra kalın sözcük. liste öğesi');
  expect(content().querySelector('strong')!.textContent).toBe('kalın');
  expect(content().querySelectorAll('li')).toHaveLength(1);
});

test('[add-article-highlights#2.3] overlapping sentences are all marked', async () => {
  signedIn();
  withBody('sıfır bir iki üç dört beş');
  stored(['bir iki üç'], ['iki üç dört']);
  await openArticle();

  await marked('bir iki üç dört');
  expect(squash(content().textContent!)).toBe('sıfır bir iki üç dört beş');
});

test('[add-article-highlights#2.3] the requested occurrence is marked', async () => {
  signedIn();
  withBody('Aynı cümle.\n\nAynı cümle.');
  stored(['Aynı cümle.', 1]);
  await openArticle();

  await marked('Aynı cümle.');
  const [first, other] = Array.from(content().querySelectorAll('p'));
  expect(first.querySelector('mark.highlight')).toBeNull();
  expect(other.querySelector('mark.highlight')).not.toBeNull();
});

test('[add-article-highlights#2.3] a missing occurrence falls back to the first match', async () => {
  signedIn();
  withBody('Aynı cümle.\n\nAynı cümle.');
  stored(['Aynı cümle.', 5]);
  await openArticle();

  await marked('Aynı cümle.');
  const [first, other] = Array.from(content().querySelectorAll('p'));
  expect(first.querySelector('mark.highlight')).not.toBeNull();
  expect(other.querySelector('mark.highlight')).toBeNull();
});

test('[add-article-highlights#2.3] marks are applied again when the body is drawn again', async () => {
  signedIn();
  stored(['İkinci cümle.']);
  await openArticle();
  await marked('İkinci cümle.');

  await goTo(`/article/${second.slug}`);
  await shownArticle(second.title);
  await settle();
  expect(marks()).toHaveLength(0);

  await goTo(`/article/${dragon.slug}`);
  await shownArticle(dragon.title);
  await marked('İkinci cümle.');
});

test('[add-article-highlights#2.3] a marked link keeps its address', async () => {
  signedIn();
  withBody('Bkz. [ejderha rehberi](https://example.com/rehber) hemen.');
  stored(['Bkz. ejderha rehberi hemen.']);
  await openArticle();

  await marked('Bkz. ejderha rehberi hemen.');
  const links = content().querySelectorAll('a');
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute('href')).toBe('https://example.com/rehber');
  expect(links[0].textContent).toBe('ejderha rehberi');
});

test('[add-article-highlights#2.3] an image inside a marked sentence still zooms', async () => {
  signedIn();
  withBody('Önce ![Ejderha](https://example.com/a.png) sonra.');
  stored(['Önce sonra.']);
  await openArticle();
  await marked('Önce sonra.');

  fireEvent.click(within(content()).getByRole('img', { name: 'Ejderha' }));

  await waitFor(() => expect(document.querySelector('dialog[open]')).not.toBeNull());
});

test('[add-article-highlights#2.3] the table of contents works with a marked heading', async () => {
  signedIn();
  withBody('## Birinci bölüm\n\nMetin.\n\n## İkinci bölüm\n\nSon.');
  stored(['İkinci bölüm']);
  await openArticle();
  await marked('İkinci bölüm');

  const links = () => Array.from(document.querySelectorAll('.article-toc a'));
  await waitFor(() =>
    expect(links().map((link) => link.textContent)).toEqual(['Birinci bölüm', 'İkinci bölüm']),
  );
  fireEvent.click(links()[1]);

  expect(document.activeElement).toBe(content().querySelectorAll('h2')[1]);
});

// --- 2.4: saklanan cümleler listesi ---

test('[add-article-highlights#2.4] the list is below the tags with its heading and buttons', async () => {
  signedIn();
  stored(['İkinci cümle.'], ['Birinci cümle.']);
  await openArticle();
  await findItem('Birinci cümle.');

  expect(area()!.textContent).toContain('Sakladığım cümleler');
  expect(area()!.textContent).toContain('Bunları yalnızca siz görürsünüz');
  expect(
    item('İkinci cümle.').compareDocumentPosition(item('Birinci cümle.')) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  for (const text of ['İkinci cümle.', 'Birinci cümle.']) {
    expect(within(item(text)).getByRole('button', { name: 'Kaldır' })).toBeTruthy();
  }
  const tags = document.querySelector('.article-main .tag-list')!;
  expect(tags.compareDocumentPosition(area()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(callsTo(GET)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-highlights#2.4] a newly saved sentence appears in the list', async () => {
  signedIn();
  await openArticle();
  await select('Birinci cümle.');

  await pressSave();

  await findItem('Birinci cümle.');
  expect(area()!.textContent).toContain('Sakladığım cümleler');
});

test('[add-article-highlights#2.4] only a sentence that left the body says Yazıda artık yok', async () => {
  signedIn();
  stored(['Silinmiş cümle.'], ['İkinci cümle.']);
  await openArticle();
  await marked('İkinci cümle.');

  const gone = await findItem('Silinmiş cümle.');

  expect(gone.textContent).toContain('Yazıda artık yok');
  expect(within(gone).getByRole('button', { name: 'Kaldır' })).toBeTruthy();
  expect(item('İkinci cümle.').textContent).not.toContain('Yazıda artık yok');
});

test('[add-article-highlights#2.4] Kaldır removes the sentence and its mark only', async () => {
  signedIn();
  stored(['Birinci cümle.'], ['İkinci cümle.']);
  await openArticle();
  await marked('Birinci cümle. İkinci cümle.');

  await remove('Birinci cümle.');

  await marked('İkinci cümle.');
  await waitFor(() => expect(area()!.textContent).not.toContain('Birinci cümle.'));
  expect(callsTo(`DELETE ${highlightsPath(dragon.slug)}/1`)).toHaveLength(1);
  expect(squash(content().textContent!)).toBe('Birinci cümle. İkinci cümle. Üçüncü cümle burada.');
});

test('[add-article-highlights#2.4] removing the last sentence hides the area', async () => {
  signedIn();
  stored(['Birinci cümle.']);
  await openArticle();
  await marked('Birinci cümle.');

  await remove('Birinci cümle.');

  await waitFor(() => expect(area()).toBeNull());
  expect(marks()).toHaveLength(0);
});

test('[add-article-highlights#2.4] there is no area when nothing is saved', async () => {
  signedIn();
  await openArticle();
  await waitFor(() => expect(callsTo(GET).length).toBeGreaterThan(0));
  await settle();

  expect(area()).toBeNull();
});

test('[add-article-highlights#2.4] a draft has no Sakla and no list', async () => {
  withArticle({ ...dragon, draft: true });
  storedFor(jake, ['Birinci cümle.']);
  signedIn(jake);
  await openArticle();

  await select('İkinci cümle.');

  await noSaveButton();
  expect(area()).toBeNull();
  expect(marks()).toHaveLength(0);
});

test('[add-article-highlights#2.4] a long sentence is plain text that wraps', async () => {
  const long = `<b>${'x'.repeat(300)}</b>`;
  signedIn();
  stored([long]);
  await openArticle();
  const li = await findItem(long);

  expect(li.querySelector('b')).toBeNull();
  const styles = computedStyles(360);
  const holder = textNodes(li).find((node) => node.data.includes('xxx'))!.parentElement!;
  const inherited = (property: string) => {
    for (let node: Element | null = holder; node; node = node.parentElement) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  expect(
    /anywhere|break-word/.test(inherited('overflow-wrap') ?? '') ||
      /break-all|break-word/.test(inherited('word-break') ?? ''),
  ).toBe(true);
  expect(inherited('white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
});

// --- 2.5: hata cümleleri ---

test.each([
  {
    name: 'a too long sentence',
    handler: () =>
      json(422, { errors: { text: ['is too long (maximum is 1000 characters)'] } }),
    message: 'Cümle en fazla 1000 karakter olabilir',
  },
  {
    name: 'an invalid sentence',
    handler: () => json(422, { errors: { text: ['is invalid'] } }),
    message: 'Cümle geçersiz',
  },
  {
    name: 'the limit reached',
    handler: () => json(422, { errors: { highlights: ['limit reached'] } }),
    message: 'Bir yazıda en fazla 100 cümle saklayabilirsiniz',
  },
  { name: 'a server error', handler: serverError, message: 'İstek tamamlanamadı' },
  { name: 'a network error', handler: networkError, message: 'İstek tamamlanamadı' },
])(
  '[add-article-highlights#2.5] saving with $name shows the error and marks nothing',
  async ({ handler, message }) => {
    signedIn();
    on(POST, handler);
    await openArticle();
    await select('Birinci cümle.');

    await pressSave();

    await waitFor(() => expect(errors()).toEqual([message]));
    expect(marks()).toHaveLength(0);
    expect(content().textContent).toContain('Birinci cümle.');
  },
);

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-article-highlights#2.5] loading with $name keeps the article', async ({ handler }) => {
  signedIn();
  on(GET, handler);
  await openArticle();

  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));
  expect(content().textContent).toContain('Birinci cümle.');
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-article-highlights#2.5] removing with $name keeps the sentence', async ({ handler }) => {
  signedIn();
  stored(['Birinci cümle.']);
  on(`DELETE ${highlightsPath(dragon.slug)}/1`, handler);
  await openArticle();
  await marked('Birinci cümle.');

  await remove('Birinci cümle.');

  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));
  item('Birinci cümle.');
  expect(markedText()).toBe(compact('Birinci cümle.'));
});

// --- 2.6: işaretin görünümü ---

type Styles = ReturnType<typeof computedStyles>;

// Tarayıcının `mark` varsayılanları: sarı zemin, siyah yazı.
function markBackground(styles: Styles, mark: Element): Rgba {
  if (styles.declared(mark, 'background-color') === undefined) return [255, 255, 0, 1];
  const [r, g, b, a] = styles.background(mark);
  const under = styles.visibleBackground(mark.parentElement!);
  const mix = (top: number, bottom: number) => Math.round(top * a + bottom * (1 - a));
  return [mix(r, under[0]), mix(g, under[1]), mix(b, under[2]), 1];
}

function markColor(styles: Styles, mark: Element): Rgba {
  return styles.declared(mark, 'color') === undefined ? [0, 0, 0, 1] : styles.color(mark);
}

async function openMarked() {
  signedIn();
  stored(['İkinci cümle.']);
  await openArticle();
  await marked('İkinci cümle.');
}

test.each([
  { name: 'light theme', theme: 'light', paper: 'off' },
  { name: 'dark theme', theme: 'dark', paper: 'off' },
  { name: 'paper background', theme: 'light', paper: 'on' },
])('[add-article-highlights#2.6] a mark is readable in the $name', async ({ theme, paper }) => {
  await openMarked();
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-paper', paper);

  const styles = computedStyles(1280);
  const mark = marks()[0];
  const background = markBackground(styles, mark);

  expect(contrast(markColor(styles, mark), background)).toBeGreaterThanOrEqual(4.5);
  expect(background).not.toEqual(styles.visibleBackground(mark.parentElement!));
});

test.each(['light', 'dark'])(
  '[add-article-highlights#2.6] the printed page has no mark background (%s theme)',
  async (theme) => {
    await openMarked();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(794, 'print');
    const mark = marks()[0];

    expect(styles.declared(mark, 'background-color')).toBeDefined();
    expect(styles.background(mark)[3]).toBe(0);
    expect(area() === null || !styles.displayed(area()!)).toBe(true);
  },
);
