// add-my-notes-page unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için satır sonu, sarma ve görünüm,
// stil dosyasının sayfanın öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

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
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
};

const note = (slug: string, title: string, body: string, username = 'jake') => ({
  body,
  updatedAt: '2026-12-29T10:00:00.000Z',
  article: { slug, title, author: { username } },
});

type Note = ReturnType<typeof note>;

const olive = note('zeytin-yazisi', 'Zeytin yazısı', 'armut üzerine not', 'jake');
const apple = note('elma-yazisi', 'Elma yazısı', 'elma üzerine not', 'maria');

// En son kaydedilen başta: ilki en yeni, `eski` en eski nottur ve `elma` yalnızca onda geçer.
const manyNotes = () => [
  ...Array.from({ length: 20 }, (_, index) =>
    note(`yazi-${index}`, `Yazı ${index}`, `sıradan not ${index}`),
  ),
  note('eski', 'En eski yazı', 'elma notu'),
];

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

const NOTES = 'GET /api/user/notes';

let calls: ApiCall[];
let routes: Record<string, Handler>;
// API'nin sırasıyla: en son kaydedilen başta.
let notes: Note[];
let address: { pathname: string; search: string };

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

// `GET /api/user/notes` cevabı: arama ve sayfalama API'deki gibidir.
function notesResponse(query: URLSearchParams) {
  const words = (query.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = notes.filter((item) =>
    words.every((word) => item.body.toLowerCase().includes(word)),
  );
  const offset = Number(query.get('offset') ?? 0);
  const limit = Number(query.get('limit') ?? 20);
  return json(200, { notes: found.slice(offset, offset + limit), notesCount: found.length });
}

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
  const response = handler
    ? await handler(call)
    : json(404, { errors: { article: ['not found'] } });
  // İptal edilen istek tarayıcıdaki gibi cevap vermez.
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  return response;
}

beforeEach(() => {
  calls = [];
  routes = {};
  notes = [];
  address = { pathname: '', search: '' };
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on(NOTES, (call) => notesResponse(call.query));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    address = useLocation();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const eventually = (check: () => void) => waitFor(check, { timeout: 3000 });

// Bekleyen cevapların, arama gecikmesinin ve ardından gelen çizimlerin bitmesini bekler.
const settle = (ms = 50) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const titleLinks = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/article/"]'));

const titles = () => titleLinks().map((link) => link.textContent?.trim());

async function shownTitles(expected: string[]) {
  await eventually(() => expect(titles()).toEqual(expected));
}

const param = (name: string) => new URLSearchParams(address.search).get(name);

const emptyMessage = () => document.querySelector('.empty-feed-message')?.textContent?.trim();

const findSearchBox = () =>
  screen.queryByRole<HTMLInputElement>('textbox', { name: 'Notlarda ara' }) ??
  screen.queryByRole<HTMLInputElement>('searchbox', { name: 'Notlarda ara' });

async function searchBox() {
  await eventually(() => expect(findSearchBox()).not.toBeNull());
  return findSearchBox()!;
}

const search = async (value: string) =>
  fireEvent.change(await searchBox(), { target: { value } });

// Başlık linkini içeren, başka not başlığı içermeyen en dıştaki öğe: notun satırı.
function row(title: string): Element {
  let node: Element = titleLinks().find((link) => link.textContent?.trim() === title)!;
  while (
    node.parentElement &&
    node.parentElement.querySelectorAll('a[href^="/article/"]').length === 1
  ) {
    node = node.parentElement;
  }
  return node;
}

function pageLink(number: number) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('.pagination a')).find(
    (link) => link.textContent?.trim() === String(number),
  )!;
}

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// --- 2.1: adres ve oturum ---

test('[add-my-notes-page#2.1] /notes opens for a signed in reader with their token', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes');

  await shownTitles([olive.article.title, apple.article.title]);
  expect(address.pathname).toBe('/notes');
  expect(callsTo(NOTES).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-my-notes-page#2.1] a visitor is sent to /login', async () => {
  await renderApp('/notes');

  await eventually(() => expect(address.pathname).toBe('/login'));
  expect(callsTo(NOTES)).toHaveLength(0);
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])(
  '[add-my-notes-page#2.1] a session that cannot be checked ($name) shows the failure',
  async ({ handler }) => {
    signedIn();
    on('GET /api/user', handler);
    await renderApp('/notes');

    await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
    expect(address.pathname).toBe('/notes');
    expect(callsTo(NOTES)).toHaveLength(0);
  },
);

// --- 2.2: sayfanın içeriği ---

test('[add-my-notes-page#2.2] each row has the title link, the author and the note', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes');

  await shownTitles([olive.article.title, apple.article.title]);
  expect(screen.getByRole('heading', { name: 'Notlarım' })).toBeTruthy();
  for (const item of notes) {
    const found = row(item.article.title);
    expect(found.textContent).toContain(item.article.author.username);
    expect(found.textContent).toContain(item.body);
  }
  expect(titleLinks().map((link) => link.getAttribute('href'))).toEqual([
    `/article/${olive.article.slug}`,
    `/article/${apple.article.slug}`,
  ]);
  expect(document.querySelectorAll('.article-preview')).toHaveLength(0);
});

test('[add-my-notes-page#2.2] the title link opens the article', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes');
  await shownTitles([olive.article.title, apple.article.title]);

  fireEvent.click(titleLinks()[1]);

  await eventually(() => expect(address.pathname).toBe(`/article/${apple.article.slug}`));
});

type Styles = ReturnType<typeof computedStyles>;

function inherited(styles: Styles, element: Element, ...properties: string[]): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    // Tarayıcının `pre` için varsayılanı.
    if (properties.includes('white-space') && node.tagName === 'PRE') return 'pre';
  }
  return undefined;
}

// Ekranda görüneceği gibi satırlar: `white-space`, `<br>` ve blok öğeler hesaba katılır.
function renderedText(styles: Styles, node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const space = inherited(styles, node.parentElement!, 'white-space') ?? 'normal';
    const text = node.textContent ?? '';
    return /^(pre|break-spaces)/.test(space) ? text : text.replace(/\s+/g, ' ');
  }
  const element = node as Element;
  if (element.tagName === 'BR') return '\n';
  const inner = Array.from(element.childNodes, (child) => renderedText(styles, child)).join('');
  const display = styles.value(element, 'display');
  const block = display ? display === 'block' : /^(P|DIV|LI|PRE)$/.test(element.tagName);
  return block ? `\n${inner}\n` : inner;
}

const MARKUP = '<b>kalın</b>';
const LONG = 'x'.repeat(200);

test('[add-my-notes-page#2.2] the note is plain text, keeps line breaks and wraps', async () => {
  notes = [note('uzun', 'Uzun notlu yazı', `${MARKUP}\n${LONG}`), apple];
  signedIn();
  await renderApp('/notes');
  await shownTitles(['Uzun notlu yazı', apple.article.title]);

  const found = row('Uzun notlu yazı');
  const styles = computedStyles(360);
  expect(found.textContent).toContain(MARKUP);
  expect(found.querySelector('b')).toBeNull();
  expect(renderedText(styles, found)).toMatch(/<b>kalın<\/b>[ \t]*\n\s*x{200}/);

  const holder = [found, ...found.querySelectorAll('*')]
    .filter((element) => element.textContent!.includes(LONG))
    .at(-1)!;
  expect(
    /anywhere|break-word/.test(inherited(styles, holder, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(styles, holder, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(styles, holder, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
});

test('[add-my-notes-page#2.2] the heading looks like the Okuma Listesi heading', async () => {
  signedIn();
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));

  const look = async (path: string, name: string) => {
    await renderApp(path);
    const heading = await screen.findByRole('heading', { name }, { timeout: 3000 });
    const result = [360, 1280].map((width) => {
      const styles = computedStyles(width);
      return {
        tag: heading.tagName,
        size: styles.fontSize(heading),
        weight: inherited(styles, heading, 'font-weight'),
        family: styles.fontFamily(heading),
        color: styles.color(heading),
      };
    });
    cleanup();
    return result;
  };

  const readingList = await look('/reading-list', 'Okuma Listesi');
  expect(await look('/notes', 'Notlarım')).toEqual(readingList);
});

// --- 2.3: Okuma Listesi'ndeki link ---

test('[add-my-notes-page#2.3] Okuma Listesi has a Notlarım link next to Listelerim', async () => {
  notes = [olive];
  signedIn();
  const article = {
    slug: 'listedeki-yazi',
    title: 'Listedeki yazı',
    description: 'açıklama',
    tagList: [],
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
    favorited: false,
    favoritesCount: 0,
    draft: false,
    publishAt: null,
    commentsClosed: false,
    pinned: false,
    readLater: true,
    readingProgress: 0,
    series: null,
    author: { username: 'jake', bio: null, image: null, following: false },
  };
  on('GET /api/user/read-later', () => json(200, { articles: [article], articlesCount: 1 }));
  await renderApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Notlarım' }, { timeout: 3000 });
  await screen.findByText('Listedeki yazı', {}, { timeout: 3000 });
  const links = Array.from(document.querySelectorAll('.reading-list-page a'));
  const lists = screen.getByRole('link', { name: 'Listelerim' });
  expect(link.getAttribute('href')).toBe('/notes');
  expect(Math.abs(links.indexOf(link) - links.indexOf(lists))).toBe(1);

  fireEvent.click(link);

  await shownTitles([olive.article.title]);
  expect(address.pathname).toBe('/notes');
});

// --- 2.4: arama ---

test('[add-my-notes-page#2.4] typing filters the notes and keeps q in the address', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes');
  await shownTitles([olive.article.title, apple.article.title]);

  await search('elma');

  await shownTitles([apple.article.title]);
  expect(param('q')).toBe('elma');
  expect(callsTo(NOTES).at(-1)!.query.get('q')).toBe('elma');

  await search('');

  await shownTitles([olive.article.title, apple.article.title]);
  expect(param('q') ?? '').toBe('');
});

test('[add-my-notes-page#2.4] q in the address fills the box and filters', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes?q=elma');

  await shownTitles([apple.article.title]);
  expect((await searchBox()).value).toBe('elma');
});

test('[add-my-notes-page#2.4] the box takes 100 characters and looks like other fields', async () => {
  signedIn();
  await renderApp('/notes');
  const box = await searchBox();

  expect(box.getAttribute('maxlength')).toBe('100');

  const reference = document.createElement('input');
  reference.type = 'text';
  reference.className = 'form-control';
  box.parentElement!.appendChild(reference);
  const styles = computedStyles(360);
  const look = (element: Element) =>
    [
      'height',
      'padding-top',
      'padding-left',
      'font-size',
      'color',
      'background-color',
      'border-top-width',
      'border-top-style',
      'border-top-color',
      'border-top-left-radius',
    ].map((property) => `${property}: ${styles.value(element, property)}`);

  expect(look(box)).toEqual(look(reference));
  reference.remove();
});

test('[add-my-notes-page#2.4] a page shows 20 notes and a new search returns to page 1', async () => {
  notes = manyNotes();
  signedIn();
  await renderApp('/notes');

  await eventually(() => expect(titles()).toHaveLength(20));
  expect(titles()).not.toContain('En eski yazı');

  fireEvent.click(pageLink(2));

  await shownTitles(['En eski yazı']);
  expect(address.pathname + address.search).toBe('/notes?page=2');

  await search('elma');

  // Eski ikinci sayfada da aynı başlık görünür; bu yüzden önce aramanın isteği beklenir.
  const lastQuery = () => callsTo(NOTES).at(-1)!.query;
  await eventually(() => expect(lastQuery().get('q')).toBe('elma'));
  await settle();

  expect(lastQuery().get('q')).toBe('elma');
  expect(Number(lastQuery().get('offset') ?? 0)).toBe(0);
  expect(param('q')).toBe('elma');
  expect(param('page')).toBeNull();
  expect(titles()).toEqual(['En eski yazı']);
  expect(document.querySelector('.empty-feed-message')).toBeNull();
});

test('[add-my-notes-page#2.4] page links keep the search text', async () => {
  notes = manyNotes();
  signedIn();
  await renderApp('/notes?q=not');
  await eventually(() => expect(titles()).toHaveLength(20));

  fireEvent.click(pageLink(2));

  await shownTitles(['En eski yazı']);
  expect(param('q')).toBe('not');
  expect(param('page')).toBe('2');
});

test('[add-my-notes-page#2.4] a late answer of an older search is ignored', async () => {
  notes = [olive, apple];
  signedIn();
  const pending = deferred();
  on(NOTES, (call) =>
    call.query.get('q') === 'elma' ? pending.promise : notesResponse(call.query),
  );
  await renderApp('/notes');
  await shownTitles([olive.article.title, apple.article.title]);
  await search('elma');
  await eventually(() => expect(callsTo(NOTES).at(-1)!.query.get('q')).toBe('elma'));

  await search('armut');
  await shownTitles([olive.article.title]);
  await act(async () => pending.resolve(json(200, { notes: [apple], notesCount: 1 })));
  await settle();

  expect(titles()).toEqual([olive.article.title]);
});

// --- 2.5: boş liste, eşleşme yok ve hata ---

test('[add-my-notes-page#2.5] a reader without notes sees the empty message', async () => {
  signedIn();
  await renderApp('/notes');

  await eventually(() => expect(emptyMessage()).toBe('Henüz notunuz yok.'));
  expect(document.querySelector('.pagination')).toBeNull();
});

test('[add-my-notes-page#2.5] a search without a match has its own message', async () => {
  notes = [olive, apple];
  signedIn();
  await renderApp('/notes');
  await shownTitles([olive.article.title, apple.article.title]);

  await search('karpuz');

  await eventually(() => expect(emptyMessage()).toBe('Aramanızla eşleşen not yok.'));
  expect(titles()).toEqual([]);
});

test.each([
  { name: 'a server error', handler: serverError, path: '/notes' },
  { name: 'a network error', handler: networkError, path: '/notes' },
  { name: 'a server error while searching', handler: serverError, path: '/notes?q=elma' },
])(
  '[add-my-notes-page#2.5] $name shows the failure, not an empty list',
  async ({ handler, path }) => {
    signedIn();
    on(NOTES, handler);
    await renderApp(path);

    await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
    expect(document.querySelector('.empty-feed-message')).toBeNull();
  },
);

// --- 2.6: arama, sayfalama ve hata bir arada ---

test('[add-my-notes-page#2.6] a failing second page shows the failure', async () => {
  notes = manyNotes();
  signedIn();
  on(NOTES, (call) =>
    Number(call.query.get('offset') ?? 0) > 0 ? serverError() : notesResponse(call.query),
  );
  await renderApp('/notes');
  await eventually(() => expect(titles()).toHaveLength(20));

  fireEvent.click(pageLink(2));

  await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
  expect(document.querySelector('.empty-feed-message')).toBeNull();
});
