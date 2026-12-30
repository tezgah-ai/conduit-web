// add-my-sentences-page unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için satır kırma ve koyu tema, stil
// dosyasının sayfanın öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const sentence = (text: string, slug: string, title: string, username = 'jake') => ({
  text,
  savedAt: '2026-12-29T10:00:00.000Z',
  article: { slug, title, author: { username } },
});

type Sentence = ReturnType<typeof sentence>;

const olive = sentence('Armut dalında olgunlaşır.', 'zeytin-yazisi', 'Zeytin yazısı', 'jake');
const apple = sentence('Bahçede elma topladık.', 'elma-yazisi', 'Elma yazısı', 'maria');

// En son saklanan başta: sonuncusu ilk saklanan cümledir ve `elma` yalnızca onda geçer.
const manySentences = () => [
  ...Array.from({ length: 20 }, (_, index) =>
    sentence(`Sıradan cümle ${index}.`, `yazi-${index}`, `Yazı ${index}`),
  ),
  sentence('İlk saklanan elma cümlesi.', 'eski', 'En eski yazı'),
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

const SENTENCES = 'GET /api/user/sentences';

let calls: ApiCall[];
let routes: Record<string, Handler>;
// API'nin sırasıyla: en son saklanan başta.
let sentences: Sentence[];
let address: { pathname: string; search: string };

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

// `GET /api/user/sentences` cevabı: arama ve sayfalama API'deki gibidir.
function sentencesResponse(query: URLSearchParams) {
  const words = (query.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = sentences.filter((item) =>
    words.every((word) => item.text.toLowerCase().includes(word)),
  );
  const offset = Number(query.get('offset') ?? 0);
  const limit = Number(query.get('limit') ?? 20);
  return json(200, {
    sentences: found.slice(offset, offset + limit),
    sentencesCount: found.length,
  });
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
  sentences = [];
  address = { pathname: '', search: '' };
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on(SENTENCES, (call) => sentencesResponse(call.query));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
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

const articleLinks = (root: ParentNode = document) =>
  Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href^="/article/"]'));

// Metni saklanan bir cümlenin kendisi olan linkler, sayfadaki sırayla.
const sentenceLinks = (root: ParentNode = document) =>
  articleLinks(root).filter((link) =>
    sentences.some((item) => item.text === link.textContent?.trim()),
  );

const shown = () => sentenceLinks().map((link) => link.textContent?.trim());

async function shownSentences(expected: Sentence[]) {
  await eventually(() => expect(shown()).toEqual(expected.map((item) => item.text)));
}

const sentenceLink = (item: Sentence) =>
  sentenceLinks().find((link) => link.textContent?.trim() === item.text)!;

const titleLink = (root: ParentNode, item: Sentence) =>
  articleLinks(root).find((link) => link.textContent?.trim() === item.article.title);

// Cümlenin linkini içeren, başka cümle içermeyen en dıştaki öğe: cümlenin satırı.
function row(item: Sentence): Element {
  let node: Element = sentenceLink(item);
  while (node.parentElement && sentenceLinks(node.parentElement).length === 1) {
    node = node.parentElement;
  }
  return node;
}

const param = (name: string) => new URLSearchParams(address.search).get(name);

const emptyMessage = () => document.querySelector('.empty-feed-message')?.textContent?.trim();

const findSearchBox = () =>
  screen.queryByRole<HTMLInputElement>('textbox', { name: 'Cümlelerde ara' }) ??
  screen.queryByRole<HTMLInputElement>('searchbox', { name: 'Cümlelerde ara' });

async function searchBox() {
  await eventually(() => expect(findSearchBox()).not.toBeNull());
  return findSearchBox()!;
}

const search = async (value: string) =>
  fireEvent.change(await searchBox(), { target: { value } });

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

// --- 2.1: sayfa, linkler, boş liste ve oturum ---

test('[add-my-sentences-page#2.1] /sentences opens for a signed in reader with their token', async () => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences');

  await shownSentences([olive, apple]);
  expect(address.pathname).toBe('/sentences');
  expect(screen.getByRole('heading', { name: 'Cümlelerim' })).toBeTruthy();
  expect(callsTo(SENTENCES).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-my-sentences-page#2.1] each row has the sentence, the title link and the author', async () => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences');
  await shownSentences([olive, apple]);

  for (const item of sentences) {
    const found = row(item);
    const href = `/article/${item.article.slug}`;
    expect(sentenceLink(item).getAttribute('href')).toBe(href);
    expect(titleLink(found, item)?.getAttribute('href')).toBe(href);
    expect(found.textContent).toContain(item.article.author.username);
  }
});

test('[add-my-sentences-page#2.1] two sentences of one article are both listed', async () => {
  const first = sentence('Birinci cümle.', 'ayni-yazi', 'Aynı yazı');
  const second = sentence('İkinci cümle.', 'ayni-yazi', 'Aynı yazı');
  sentences = [second, first];
  signedIn();
  await renderApp('/sentences');

  await shownSentences([second, first]);
  expect(titleLink(row(first), first)).toBeDefined();
  expect(titleLink(row(second), second)).toBeDefined();
});

test('[add-my-sentences-page#2.1] the sentence is plain text', async () => {
  const markup = sentence('<b>kalın</b> yazılmış cümle.', 'isaretli', 'İşaretli yazı');
  sentences = [markup, apple];
  signedIn();
  await renderApp('/sentences');

  await shownSentences([markup, apple]);
  expect(row(markup).querySelector('b')).toBeNull();
});

test.each([
  { name: 'the sentence', pick: () => sentenceLink(apple) },
  { name: 'the title', pick: () => titleLink(row(apple), apple)! },
])('[add-my-sentences-page#2.1] clicking $name opens the article', async ({ pick }) => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences');
  await shownSentences([olive, apple]);

  fireEvent.click(pick());

  await eventually(() => expect(address.pathname).toBe(`/article/${apple.article.slug}`));
});

test('[add-my-sentences-page#2.1] a reader without sentences sees the empty message', async () => {
  signedIn();
  await renderApp('/sentences');

  await eventually(() => expect(emptyMessage()).toBe('Henüz saklı cümleniz yok.'));
  expect(document.querySelector('.pagination')).toBeNull();
});

test('[add-my-sentences-page#2.1] a visitor is sent to /login', async () => {
  await renderApp('/sentences');

  await eventually(() => expect(address.pathname).toBe('/login'));
  expect(callsTo(SENTENCES)).toHaveLength(0);
});

// --- 2.2: arama ve sayfalama ---

test('[add-my-sentences-page#2.2] typing filters the sentences and keeps q in the address', async () => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences');
  await shownSentences([olive, apple]);

  await search('elma');

  await shownSentences([apple]);
  expect(param('q')).toBe('elma');
  expect(callsTo(SENTENCES).at(-1)!.query.get('q')).toBe('elma');

  await search('');

  await shownSentences([olive, apple]);
  expect(param('q') ?? '').toBe('');
});

test('[add-my-sentences-page#2.2] q in the address fills the box and filters', async () => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences?q=elma');

  await shownSentences([apple]);
  expect((await searchBox()).value).toBe('elma');
});

test('[add-my-sentences-page#2.2] a search without a match has its own message', async () => {
  sentences = [olive, apple];
  signedIn();
  await renderApp('/sentences');
  await shownSentences([olive, apple]);

  await search('karpuz');

  await eventually(() => expect(emptyMessage()).toBe('Aramanızla eşleşen cümle yok.'));
  expect(shown()).toEqual([]);
});

test('[add-my-sentences-page#2.2] a page shows 20 sentences and a new search returns to page 1', async () => {
  sentences = manySentences();
  const oldest = sentences[20];
  signedIn();
  await renderApp('/sentences');
  await shownSentences(sentences.slice(0, 20));

  fireEvent.click(pageLink(2));

  await shownSentences([oldest]);
  expect(address.pathname + address.search).toBe('/sentences?page=2');

  await search('elma');

  // Eski ikinci sayfada da aynı cümle görünür; bu yüzden önce aramanın isteği beklenir.
  const lastQuery = () => callsTo(SENTENCES).at(-1)!.query;
  await eventually(() => expect(lastQuery().get('q')).toBe('elma'));
  await settle();

  expect(Number(lastQuery().get('offset') ?? 0)).toBe(0);
  expect(param('q')).toBe('elma');
  expect(param('page')).toBeNull();
  expect(shown()).toEqual([oldest.text]);
});

test('[add-my-sentences-page#2.2] page links keep the search text', async () => {
  sentences = manySentences();
  signedIn();
  await renderApp('/sentences?q=cümle');
  await shownSentences(sentences.slice(0, 20));

  fireEvent.click(pageLink(2));

  await shownSentences([sentences[20]]);
  expect(param('q')).toBe('cümle');
  expect(param('page')).toBe('2');
});

test('[add-my-sentences-page#2.2] a late answer of an older search is ignored', async () => {
  sentences = [olive, apple];
  signedIn();
  const pending = deferred();
  on(SENTENCES, (call) =>
    call.query.get('q') === 'elma' ? pending.promise : sentencesResponse(call.query),
  );
  await renderApp('/sentences');
  await shownSentences([olive, apple]);
  await search('elma');
  await eventually(() => expect(callsTo(SENTENCES).at(-1)!.query.get('q')).toBe('elma'));

  await search('armut');
  await shownSentences([olive]);
  await act(async () => pending.resolve(json(200, { sentences: [apple], sentencesCount: 1 })));
  await settle();

  expect(shown()).toEqual([olive.text]);
});

// --- 2.3: Okuma Listesi'ndeki link ---

test('[add-my-sentences-page#2.3] Okuma Listesi has a Cümlelerim link next to the other two', async () => {
  sentences = [olive];
  signedIn();
  on('GET /api/user/read-later', () => json(200, { articles: [], articlesCount: 0 }));
  await renderApp('/reading-list');

  const link = await screen.findByRole('link', { name: 'Cümlelerim' }, { timeout: 3000 });
  expect(link.getAttribute('href')).toBe('/sentences');

  const links = Array.from(document.querySelectorAll('a'));
  const positions = ['Listelerim', 'Notlarım', 'Cümlelerim'].map((name) =>
    links.indexOf(screen.getByRole<HTMLAnchorElement>('link', { name })),
  );
  expect(Math.max(...positions) - Math.min(...positions)).toBe(2);

  fireEvent.click(link);

  await shownSentences([olive]);
  expect(address.pathname).toBe('/sentences');
});

// --- 2.4: dar ekran ve koyu tema ---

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

// Cümlenin metnini doğrudan taşıyan en içteki öğe.
function textHolder(item: Sentence): Element {
  const link = sentenceLink(item);
  return [link, ...link.querySelectorAll('*')]
    .filter((element) => element.textContent!.includes(item.text))
    .at(-1)!;
}

test('[add-my-sentences-page#2.4] a long sentence without spaces wraps on a phone', async () => {
  const long = sentence('x'.repeat(200), 'uzun', 'Uzun cümleli yazı');
  sentences = [long, apple];
  signedIn();
  await renderApp('/sentences');
  await shownSentences([long, apple]);

  const styles = computedStyles(360);
  const holder = textHolder(long);

  expect(
    /anywhere|break-word/.test(inherited(styles, holder, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(styles, holder, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(styles, holder, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  expect(inherited(styles, holder, 'text-overflow')).not.toBe('ellipsis');
});

test.each(['light', 'dark'])(
  '[add-my-sentences-page#2.4] the sentence is readable in the %s theme',
  async (theme) => {
    sentences = [olive, apple];
    signedIn();
    await renderApp('/sentences');
    await shownSentences([olive, apple]);
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    const holder = textHolder(olive);

    expect(contrast(styles.color(holder), styles.visibleBackground(holder))).toBeGreaterThanOrEqual(
      4.5,
    );
  },
);

// --- 2.5: hata durumları boş liste gibi görünmez ---

test.each([
  { name: 'a server error', handler: serverError, path: '/sentences' },
  { name: 'a network error', handler: networkError, path: '/sentences' },
  { name: 'a server error while searching', handler: serverError, path: '/sentences?q=elma' },
])(
  '[add-my-sentences-page#2.5] $name shows the failure, not an empty list',
  async ({ handler, path }) => {
    signedIn();
    on(SENTENCES, handler);
    await renderApp(path);

    await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
    expect(document.querySelector('.empty-feed-message')).toBeNull();
  },
);

test('[add-my-sentences-page#2.5] a session that cannot be checked shows the failure', async () => {
  signedIn();
  on('GET /api/user', serverError);
  await renderApp('/sentences');

  await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
  expect(address.pathname).toBe('/sentences');
  expect(callsTo(SENTENCES)).toHaveLength(0);
});
