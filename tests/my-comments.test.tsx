// add-my-comments-page unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage, DOM
// olayları, public/styles.css ve tarayıcının ölçüm/kaydırma API'leri üzerinden erişir. jsdom
// yerleşim yapmadığı için yorum kartlarının yeri ve kaydırma burada taklit edilir; satır kırma ve
// temalar, stil dosyasının sayfanın öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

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

const jake = { username: 'jake', bio: null, image: null, following: false };

// --- `/comments` sayfasının verisi ---------------------------------------------------------------

const myComment = (
  id: number,
  body: string,
  slug: string,
  title: string,
  { username = 'jake', hidden = false, createdAt = '2026-12-20T12:00:00.000Z' } = {},
) => ({ id, body, createdAt, hidden, article: { slug, title, author: { username } } });

type MyComment = ReturnType<typeof myComment>;

const pear = myComment(12, 'Armut hakkında yorumum.', 'armut-yazisi', 'Armut yazısı');
const apple = myComment(7, 'Elma hakkında yorumum.', 'elma-yazisi', 'Elma yazısı', {
  username: 'maria',
  createdAt: '2026-11-03T12:00:00.000Z',
});

// En son yazılan başta: sonuncusu ilk yazılan yorumdur.
const manyComments = () =>
  Array.from({ length: 21 }, (_, index) =>
    myComment(100 - index, `Sıradan yorum ${index}.`, `yazi-${index}`, `Yazı ${index}`),
  );

const formatted = (value: string) =>
  new Date(value).toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' });

// --- Makale sayfasının verisi --------------------------------------------------------------------

const SLUG = 'uzun-yazi';

const longArticle = {
  id: 5,
  slug: SLUG,
  title: 'Uzun yazı',
  description: 'Uzun bir yazı',
  body: '![resim](https://example.com/uzun.png)\n\n## Kurulum\n\nBirinci metin',
  tagList: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null as string | null,
  contentWarning: null as string | null,
  sources: [],
  author: jake,
};

const comment = (id: number, body: string, parentId: number | null = null, username = 'maria') => ({
  id,
  body,
  createdAt: '2026-12-20T12:00:00.000Z',
  updatedAt: '2026-12-20T12:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId,
  likesCount: 0,
  liked: false,
  author: { username, bio: null, image: null, following: false },
});

const OWN = 'Benim ilk yorumum.';
const REPLY = 'Benim cevabım.';

// API'nin sırasıyla (en yeni başta): kullanıcının yorumu (101) en altta kalır.
const thread = () => [
  ...Array.from({ length: 10 }, (_, index) => comment(111 - index, `Başkasının yorumu ${index}.`)),
  comment(101, OWN, null, 'anna'),
];

// --- API taklidi ---------------------------------------------------------------------------------

type ApiCall = { method: string; path: string; query: URLSearchParams; headers: Headers };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

const MINE = 'GET /api/user/comments';

let calls: ApiCall[];
let routes: Record<string, Handler>;
let mine: MyComment[];
let article: typeof longArticle;
let articleComments: ReturnType<typeof comment>[];
let address: { pathname: string; search: string; hash: string };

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
  const response = handler
    ? await handler(call)
    : json(404, { errors: { article: ['not found'] } });
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  return response;
}

// --- Yerleşim taklidi ----------------------------------------------------------------------------
// Ekran 720 px. n. yorum kartı sayfa başından 3000 + n * 300 px aşağıdadır; `##` başlığı 1000 px
// aşağıdadır. Üste sonradan gelen içerik (seri bölümü) hepsini aşağı iter.
const VIEWPORT = 720;
const CARD_HEIGHT = 200;
const SERIES_HEIGHT = 1500;

let scrollTop = 0;
let restores: (() => void)[] = [];
let resizeListeners: (() => void)[] = [];

const shift = () => (document.querySelector('[aria-label="Seri"]') ? SERIES_HEIGHT : 0);
const pageHeight = () => 9000 + shift();
const cards = () => Array.from(document.querySelectorAll('.card:not(.comment-form)'));

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

// Öğenin sayfa başına göre konumu. Kartın içindeki öğe ya da yalnızca onu saran kutu kartla aynıdır.
function box(element: Element): { top: number; height: number } {
  if (element === document.body || element === document.documentElement) {
    return { top: 0, height: pageHeight() };
  }
  let card = element.closest('.card:not(.comment-form)');
  if (!card) {
    const inner = element.querySelectorAll('.card:not(.comment-form)');
    if (inner.length === 1 && element.textContent?.trim() === inner[0].textContent?.trim()) {
      card = inner[0];
    }
  }
  if (card) return { top: 3000 + cards().indexOf(card) * 300 + shift(), height: CARD_HEIGHT };
  if (element.closest('.article-content')) {
    return element.closest('h2')
      ? { top: 1000 + shift(), height: 40 }
      : { top: 600 + shift(), height: 2000 };
  }
  return { top: 0, height: 0 };
}

function moveTo(top: number) {
  const next = Math.max(0, Math.min(top, pageHeight() - VIEWPORT));
  if (next === scrollTop) return;
  scrollTop = next;
  setTimeout(() => document.dispatchEvent(new Event('scroll', { bubbles: true })), 0);
}

function targetTop(first: unknown, second: unknown): number | undefined {
  if (typeof first === 'object' && first !== null) return (first as ScrollToOptions).top;
  return second as number | undefined;
}

function installLayout() {
  const scrollTo = (first?: unknown, second?: unknown) =>
    moveTo(targetTop(first, second) ?? scrollTop);
  const scrollBy = (first?: unknown, second?: unknown) =>
    moveTo(scrollTop + (targetTop(first, second) ?? 0));

  override(window, 'innerWidth', { get: () => 1280 });
  override(window, 'innerHeight', { get: () => VIEWPORT });
  override(window, 'scrollY', { get: () => scrollTop });
  override(window, 'pageYOffset', { get: () => scrollTop });
  for (const name of ['scrollTo', 'scroll']) {
    override(window, name, { value: scrollTo, writable: true });
  }
  override(window, 'scrollBy', { value: scrollBy, writable: true });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private targets = new Set<Element>();
      constructor(callback: (entries: unknown[], observer: unknown) => void) {
        resizeListeners.push(() => {
          if (this.targets.size === 0) return;
          const entries = Array.from(this.targets, (target) => ({
            target,
            contentRect: target.getBoundingClientRect(),
          }));
          callback(entries, this);
        });
      }
      observe(target: Element) {
        this.targets.add(target);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        this.targets.clear();
      }
    },
  );
  for (const root of [document.documentElement, document.body]) {
    override(root, 'scrollTop', { get: () => scrollTop, set: (top: number) => moveTo(top) });
    override(root, 'clientHeight', { get: () => VIEWPORT });
    override(root, 'scrollHeight', { get: () => pageHeight() });
    override(root, 'scrollTo', { value: scrollTo, writable: true });
    override(root, 'scrollBy', { value: scrollBy, writable: true });
  }
  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      const { top, height } = box(this);
      const y = top - scrollTop;
      return { x: 0, y, top: y, bottom: y + height, left: 0, right: 600, width: 600, height };
    },
  });
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value(this: Element, options?: boolean | ScrollIntoViewOptions) {
      const { top, height } = box(this);
      const block =
        options === false ? 'end' : typeof options === 'object' ? (options.block ?? 'start') : 'start';
      if (block === 'end') moveTo(top + height - VIEWPORT);
      else if (block === 'center') moveTo(top + height / 2 - VIEWPORT / 2);
      else if (block === 'nearest') {
        if (top < scrollTop) moveTo(top);
        else if (top + height > scrollTop + VIEWPORT) moveTo(top + height - VIEWPORT);
      } else moveTo(top);
    },
  });
  override(HTMLElement.prototype, 'offsetTop', {
    get(this: HTMLElement) {
      return box(this).top;
    },
  });
  override(HTMLElement.prototype, 'offsetHeight', {
    get(this: HTMLElement) {
      return box(this).height;
    },
  });
}

beforeEach(() => {
  calls = [];
  routes = {};
  mine = [];
  article = longArticle;
  articleComments = thread();
  address = { pathname: '', search: '', hash: '' };
  scrollTop = 0;
  resizeListeners = [];
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on(MINE, ({ query }) => {
    const offset = Number(query.get('offset') ?? 0);
    const limit = Number(query.get('limit') ?? 20);
    return json(200, {
      comments: mine.slice(offset, offset + limit),
      commentsCount: mine.length,
    });
  });
  on(`GET /api/articles/${SLUG}`, () => json(200, { article }));
  on(`GET /api/articles/${SLUG}/comments`, () => json(200, { comments: articleComments }));
  localStorage.clear();
  installLayout();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  for (const restore of restores.reverse()) restore();
  restores = [];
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

const settle = (ms = 200) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

// --- Liste sayfasının yardımcıları ----------------------------------------------------------------

const goLinks = (root: ParentNode = document) =>
  Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).filter(
    (link) => link.textContent?.trim() === 'Yoruma git',
  );

const target = (item: MyComment) => `/article/${item.article.slug}#yorum_${item.id}`;

async function shownComments(expected: MyComment[]) {
  await eventually(() =>
    expect(goLinks().map((link) => link.getAttribute('href'))).toEqual(expected.map(target)),
  );
}

// Yorumun `Yoruma git` linkini içeren, başka yorumunkini içermeyen en dıştaki öğe: yorumun satırı.
function row(item: MyComment): HTMLElement {
  let node: HTMLElement = goLinks().find((link) => link.getAttribute('href') === target(item))!;
  while (node.parentElement && goLinks(node.parentElement).length === 1) {
    node = node.parentElement;
  }
  return node;
}

const titleLink = (item: MyComment) =>
  Array.from(row(item).querySelectorAll('a')).find(
    (link) => link.textContent?.trim() === item.article.title,
  )!;

// Metni doğrudan taşıyan en içteki öğe.
const holder = (root: Element, text: string) =>
  [root, ...root.querySelectorAll('*')]
    .filter((element) => element.textContent!.includes(text))
    .at(-1)!;

const emptyMessage = () => document.querySelector('.empty-feed-message')?.textContent?.trim();

const pageLink = (number: number) =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('.pagination a')).find(
    (link) => link.textContent?.trim() === String(number),
  )!;

type Styles = ReturnType<typeof computedStyles>;

function inherited(styles: Styles, element: Element, ...properties: string[]): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

function expectWraps(styles: Styles, element: Element) {
  expect(
    /anywhere|break-word/.test(inherited(styles, element, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(styles, element, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(styles, element, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  expect(inherited(styles, element, 'text-overflow')).not.toBe('ellipsis');
}

// --- 2.1: sayfa, oturum ve hata -------------------------------------------------------------------

test('[add-my-comments-page#2.1] /comments opens for a signed in reader with their token', async () => {
  mine = [pear, apple];
  signedIn();
  await renderApp('/comments');

  await shownComments([pear, apple]);
  expect(address.pathname).toBe('/comments');
  expect(callsTo(MINE).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-my-comments-page#2.1] a visitor is sent to /login', async () => {
  await renderApp('/comments');

  await eventually(() => expect(address.pathname).toBe('/login'));
  expect(callsTo(MINE)).toHaveLength(0);
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])(
  '[add-my-comments-page#2.1] $name shows the failure, not an empty list',
  async ({ handler }) => {
    signedIn();
    on(MINE, handler);
    await renderApp('/comments');

    await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
    expect(document.querySelector('.empty-feed-message')).toBeNull();
  },
);

test('[add-my-comments-page#2.1] a session that cannot be checked shows the failure', async () => {
  signedIn();
  on('GET /api/user', serverError);
  await renderApp('/comments');

  await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
  expect(address.pathname).toBe('/comments');
  expect(callsTo(MINE)).toHaveLength(0);
});

// --- 2.2: Okuma Listesi'ndeki link ----------------------------------------------------------------

test('[add-my-comments-page#2.2] Okuma Listesi has a Yorumlarım link that opens /comments', async () => {
  mine = [pear];
  signedIn();
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));
  await renderApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Yorumlarım' }, { timeout: 3000 });
  expect(link.getAttribute('href')).toBe('/comments');

  // Linkler dar ekranda alt satıra geçebilir.
  const styles = computedStyles(360);
  const links = link.parentElement!;
  if (/flex/.test(styles.value(links, 'display') ?? '')) {
    const wrapping = styles.value(links, 'flex-wrap') ?? styles.value(links, 'flex-flow');
    expect(wrapping).toMatch(/(^|\s)wrap(-reverse)?(\s|$)/);
  }
  expect(inherited(styles, link, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);

  fireEvent.click(link);

  await shownComments([pear]);
  expect(address.pathname).toBe('/comments');
});

// --- 2.3: satırlar, boş durum, sayfalama ve görünüm -----------------------------------------------

test('[add-my-comments-page#2.3] each row has the title, author, date, text and Yoruma git', async () => {
  mine = [pear, apple];
  signedIn();
  await renderApp('/comments');
  await shownComments([pear, apple]);

  for (const item of mine) {
    const found = row(item);
    expect(titleLink(item).getAttribute('href')).toBe(target(item));
    expect(found.textContent).toContain(item.article.author.username);
    expect(found.textContent).toContain(formatted(item.createdAt));
    expect(found.textContent).toContain(item.body);
    expect(within(found).queryByText('Gizli')).toBeNull();
  }
  expect(document.querySelector('.pagination')).toBeNull();
});

test('[add-my-comments-page#2.3] the text is formatted like a comment and HTML stays text', async () => {
  const marked = myComment(3, '**kalın** ve <b>ham</b>', 'bicim', 'Biçimli yazı');
  mine = [marked];
  signedIn();
  await renderApp('/comments');
  await shownComments([marked]);

  const found = row(marked);
  expect(found.querySelector('strong')?.textContent).toBe('kalın');
  expect(found.textContent).toContain('<b>ham</b>');
  expect(found.querySelector('b')).toBeNull();
});

test('[add-my-comments-page#2.3] only the hidden comment is labelled Gizli', async () => {
  const hidden = { ...apple, hidden: true };
  mine = [pear, hidden];
  signedIn();
  await renderApp('/comments');
  await shownComments([pear, hidden]);

  expect(within(row(hidden)).getByText('Gizli')).toBeTruthy();
  expect(within(row(pear)).queryByText('Gizli')).toBeNull();
});

test('[add-my-comments-page#2.3] a reader without comments sees the empty message', async () => {
  signedIn();
  await renderApp('/comments');

  await eventually(() => expect(emptyMessage()).toBe('Henüz yorumunuz yok.'));
  expect(document.querySelector('.pagination')).toBeNull();
});

test('[add-my-comments-page#2.3] a page shows 20 comments and page 2 the rest', async () => {
  mine = manyComments();
  signedIn();
  await renderApp('/comments');
  await shownComments(mine.slice(0, 20));

  fireEvent.click(pageLink(2));

  await shownComments([mine[20]]);
  expect(address.pathname + address.search).toBe('/comments?page=2');
  expect(callsTo(MINE).at(-1)!.query.get('offset')).toBe('20');
  expect(callsTo(MINE).at(-1)!.query.get('limit')).toBe('20');
});

test('[add-my-comments-page#2.3] ?page=2 in the address opens the second page', async () => {
  mine = manyComments();
  signedIn();
  await renderApp('/comments?page=2');

  await shownComments([mine[20]]);
});

test('[add-my-comments-page#2.3] line breaks are kept and long words wrap on a phone', async () => {
  const long = 'x'.repeat(200);
  const item = myComment(4, `Birinci satır\n${long}`, 'uzun', 'y'.repeat(200));
  mine = [item];
  signedIn();
  await renderApp('/comments');
  await shownComments([item]);

  const styles = computedStyles(360);
  const text = holder(row(item), long);
  expect(text.textContent).toContain(`Birinci satır\n${long}`);
  expect(inherited(styles, text, 'white-space')).toMatch(/^(pre-wrap|pre-line|break-spaces)$/);
  expectWraps(styles, text);
  expectWraps(styles, holder(titleLink(item), item.article.title));
});

test.each(['light', 'dark'])(
  '[add-my-comments-page#2.3] the title and the text are readable in the %s theme',
  async (theme) => {
    mine = [pear];
    signedIn();
    await renderApp('/comments');
    await shownComments([pear]);
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    for (const element of [
      holder(row(pear), pear.body),
      holder(titleLink(pear), pear.article.title),
    ]) {
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

// --- 2.4: makale sayfasında yoruma kaydırma ve işaretleme ------------------------------------------

const cardOf = (text: string) => cards().find((card) => card.textContent?.includes(text))!;

const marked = () => Array.from(document.querySelectorAll('.comment-target'));

async function expectTargeted(text: string) {
  await eventually(() => {
    expect(cardOf(text)).toBeDefined();
    expect(marked()).toEqual([cardOf(text)]);
    const { top, bottom } = cardOf(text).getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(VIEWPORT);
  });
}

test('[add-my-comments-page#2.4] the address of a comment scrolls to its card and marks only it', async () => {
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_101`);

  await expectTargeted(OWN);
});

test('[add-my-comments-page#2.4] the address of a reply scrolls to the reply card', async () => {
  articleComments = [comment(200, REPLY, 101, 'anna'), ...thread()];
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_200`);

  await expectTargeted(REPLY);
});

test.each(['Yoruma git', 'the title'])(
  '[add-my-comments-page#2.4] %s on /comments opens the article at the comment',
  async (name) => {
    const item = myComment(101, OWN, SLUG, longArticle.title);
    mine = [item];
    signedIn();
    await renderApp('/comments');
    await shownComments([item]);

    fireEvent.click(name === 'the title' ? titleLink(item) : goLinks()[0]);

    await eventually(() => expect(address.pathname).toBe(`/article/${SLUG}`));
    expect(address.hash).toBe('#yorum_101');
    await expectTargeted(OWN);
  },
);

test('[add-my-comments-page#2.4] comments that arrive after the article are still scrolled to', async () => {
  let answer!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  on(`GET /api/articles/${SLUG}/comments`, () => pending);
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_101`);
  await screen.findByRole('heading', { name: longArticle.title }, { timeout: 3000 });
  await settle();

  await act(async () => answer(json(200, { comments: articleComments })));

  await expectTargeted(OWN);
});

// Kart göründükten sonra üstüne gelen seri bölümü onu aşağı iter.
function delayedSeries() {
  let answer!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  article = { ...longArticle, series: 'Deniz' };
  on(`GET /api/articles/${SLUG}/series`, () => pending);
  return async () => {
    await act(async () =>
      answer(
        json(200, {
          series: { name: 'Deniz', articles: [{ slug: SLUG, title: longArticle.title }] },
        }),
      ),
    );
    await eventually(() => expect(document.querySelector('[aria-label="Seri"]')).not.toBeNull());
    await act(async () => resizeListeners.forEach((notify) => notify()));
    fireEvent.load(document.querySelector('.article-content img')!);
    await settle();
  };
}

test('[add-my-comments-page#2.4] the card stays in view when content above it loads later', async () => {
  const loadSeries = delayedSeries();
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_101`);
  await expectTargeted(OWN);
  await settle();

  await loadSeries();

  await expectTargeted(OWN);
});

test('[add-my-comments-page#2.4] after the reader scrolls, later content does not pull them back', async () => {
  const loadSeries = delayedSeries();
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_101`);
  await expectTargeted(OWN);
  await settle();

  fireEvent.wheel(window);
  await act(async () => window.scrollTo(0, 100));
  await settle();
  await loadSeries();

  expect(scrollTop).toBe(100);
});

test.each(['light', 'dark'])(
  '[add-my-comments-page#2.4] the marked card looks different and stays readable in the %s theme',
  async (theme) => {
    signedIn();
    await renderApp(`/article/${SLUG}#yorum_101`);
    await expectTargeted(OWN);
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(1280);
    const properties = [
      'background-color',
      'box-shadow',
      'outline',
      'outline-color',
      'outline-style',
      'outline-width',
      ...['top', 'right', 'bottom', 'left'].flatMap((side) => [
        `border-${side}-color`,
        `border-${side}-width`,
        `border-${side}-style`,
      ]),
    ];
    const look = (card: Element) =>
      [card, card.querySelector('.card-text')!.parentElement!, card.querySelector('.card-footer')!]
        .flatMap((element) => properties.map((property) => styles.value(element, property) ?? ''))
        .join('|');

    expect(look(cardOf(OWN))).not.toBe(look(cardOf('Başkasının yorumu 0.')));
    const text = cardOf(OWN).querySelector('.card-text')!;
    expect(contrast(styles.color(text), styles.visibleBackground(text))).toBeGreaterThanOrEqual(4.5);
  },
);

// --- 2.5: uyarılı yazı, bulunamayan yorum ve başlık linkleri --------------------------------------

test('[add-my-comments-page#2.5] on a warned article the comment is scrolled to after Yine de oku', async () => {
  article = { ...longArticle, contentWarning: 'Spoiler' };
  signedIn();
  await renderApp(`/article/${SLUG}#yorum_101`);
  const accept = await screen.findByRole('button', { name: 'Yine de oku' }, { timeout: 3000 });
  await settle();

  fireEvent.click(accept);

  await expectTargeted(OWN);
});

test.each(['#yorum_999', '#yorum_abc', '#yorum_', '#yorum_%E0%A4%A'])(
  '[add-my-comments-page#2.5] %s opens the article normally',
  async (hash) => {
    await renderApp(`/article/${SLUG}${hash}`);

    await eventually(() => expect(cardOf(OWN)).toBeDefined());
    await settle();

    expect(screen.getByRole('heading', { name: longArticle.title })).toBeTruthy();
    expect(marked()).toEqual([]);
    expect(document.querySelector('.error-messages')).toBeNull();
    expect(scrollTop).toBe(0);
  },
);

test('[add-my-comments-page#2.5] a ## section link still scrolls to its heading', async () => {
  await renderApp(`/article/${SLUG}#kurulum`);

  await eventually(() => expect(cardOf(OWN)).toBeDefined());
  await settle();

  const heading = document.querySelector('.article-content h2')!;
  expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  expect(heading.getBoundingClientRect().top).toBeLessThan(VIEWPORT);
  expect(scrollTop).toBeGreaterThan(0);
  expect(marked()).toEqual([]);
});
