// add-article-series unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const makeArticle = (slug: string, title: string, series: string | null) => ({
  slug,
  title,
  description: `${title} özeti`,
  body: `${title} metni`,
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null as string | null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series,
  author: { username: 'jake', bio: null, image: null, following: false },
});

type Article = ReturnType<typeof makeArticle>;

const partA = makeArticle('part-a', 'Birinci bölüm', 'Go dersleri');
const partB = makeArticle('part-b', 'İkinci bölüm', 'Go dersleri');
const partC = makeArticle('part-c', 'Üçüncü bölüm', 'Go dersleri');
const rust = makeArticle('rust-story', 'Rust yazısı', 'Rust notları');
const plain = makeArticle('plain-story', 'Serisiz yazı', null);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

type ApiCall = { method: string; path: string; body: string; authorization: string | null };

let calls: ApiCall[];
let articles: Article[];
// `GET /api/user/series` ve `GET /api/articles/:slug/series` cevapları; testler değiştirebilir.
let answerNames: () => Response | Promise<Response>;
let answerSeries: (article: Article) => Response | Promise<Response>;
// Makale sayfasındaki `Sıradaki yazı`: slug -> sonraki makale.
let nextOf: Map<string, Article>;
// Verilirse makale kaydetme isteği bu cevabı alır.
let rejectSave: (() => Response) | null;

const seriesOf = (article: Article) =>
  json(200, {
    series:
      article.series === null
        ? null
        : {
            name: article.series,
            articles: articles
              .filter((item) => !item.draft && item.series === article.series)
              .map(({ slug, title }) => ({ slug, title })),
          },
  });

// Gerçek API gibi: boşluklar düzenlenir, boş ad `null` olur, gönderilmeyen alan değişmez.
const normalize = (value: unknown) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : null;

function save(current: Article, sent: any): Article {
  const next: Article = { ...current, ...sent };
  next.series = 'series' in sent ? normalize(sent.series) : current.series;
  articles = articles.some((item) => item.slug === next.slug)
    ? articles.map((item) => (item.slug === next.slug ? next : item))
    : [...articles, next];
  return next;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const route = `${call.method} ${call.path}`;

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: [] });
  if (route === 'GET /api/user') return json(200, { user: jake });
  if (route === 'GET /api/user/series') return answerNames();
  if (route === 'POST /api/articles') {
    if (rejectSave) return rejectSave();
    const sent = JSON.parse(call.body).article;
    const created = save(makeArticle('new-story', sent.title, null), sent);
    return json(201, { article: created });
  }

  const match = /^\/api\/articles\/([^/]+)(\/series|\/next|\/comments)?$/.exec(call.path);
  const article = match && articles.find((item) => item.slug === match[1]);
  if (!match || !article) return notFound();
  if (call.method === 'PUT' && !match[2]) {
    if (rejectSave) return rejectSave();
    return json(200, { article: save(article, JSON.parse(call.body).article) });
  }
  if (call.method !== 'GET') return notFound();
  if (match[2] === '/series') return article.draft ? notFound() : answerSeries(article);
  if (match[2] === '/next') {
    const next = nextOf.get(article.slug);
    return json(200, { article: next ?? null });
  }
  if (match[2] === '/comments') return json(200, { comments: [] });
  return json(200, { article });
}

const names = (...list: string[]) => {
  answerNames = () => json(200, { series: list });
};

beforeEach(() => {
  calls = [];
  articles = [partA, partB, partC, rust, plain];
  nextOf = new Map();
  rejectSave = null;
  answerSeries = seriesOf;
  names('Rust notları', 'Go dersleri');
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
const comesBefore = (earlier: Node, later: Node) =>
  Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}

// --- editor yardımcıları ---

const seriesInput = () => find<HTMLInputElement>('input[name="series"]');

const fill = (selector: string, value: string) =>
  fireEvent.change(find(selector), { target: { value } });

const type = (value: string) => fill('input[name="series"]', value);

function fillRequired() {
  fill('input[name="title"]', 'Yeni bölüm');
  fill('input[name="description"]', 'Yeni özet');
  fill('textarea[name="body"]', 'Yeni metin');
}

async function openEditor(article?: Article) {
  await openApp(article ? `/editor/${article.slug}` : '/editor');
  await waitFor(() =>
    expect(find<HTMLInputElement>('input[name="title"]').value).toBe(article?.title ?? ''),
  );
}

function focusSeries() {
  const input = seriesInput();
  act(() => input.focus());
  fireEvent.click(input);
}

const press = (key: string) => fireEvent.keyDown(seriesInput(), { key });

const suggestions = () => document.querySelector<HTMLElement>('.series-suggestions');

function options(): HTMLElement[] {
  const list = suggestions();
  if (!list) return [];
  const styles = computedStyles();
  return Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')).filter((option) =>
    styles.displayed(option),
  );
}

const optionNames = () => options().map((option) => option.textContent?.trim());

const marked = () =>
  options()
    .filter((option) => option.getAttribute('aria-selected') === 'true')
    .map((option) => option.textContent?.trim());

function listHidden() {
  const list = suggestions();
  if (!list || !computedStyles().displayed(list)) return true;
  return list.childElementCount === 0 && !list.textContent?.trim();
}

const namesRequests = () => calls.filter((call) => call.path === '/api/user/series');

const listShows = (...expected: string[]) =>
  waitFor(() => expect(optionNames()).toEqual(expected));

// Tarayıcıdaki sıra: pointerdown, mousedown (engellenmezse odak alandan çıkar), click.
function clickOption(name: string) {
  const option = options().find((item) => item.textContent?.trim() === name);
  expect(option, name).toBeDefined();
  const pointerAllowed = fireEvent.pointerDown(option!);
  const mouseAllowed = pointerAllowed ? fireEvent.mouseDown(option!) : false;
  if (pointerAllowed && mouseAllowed) {
    const focusable = option!.closest<HTMLElement>('button, a[href], [tabindex]');
    act(() => (focusable ? focusable.focus() : seriesInput().blur()));
  }
  fireEvent.pointerUp(option!);
  fireEvent.mouseUp(option!);
  fireEvent.click(option!);
}

const sentArticles = (method: 'POST' | 'PUT') =>
  calls
    .filter((call) => call.method === method && /^\/api\/articles(\/[^/]+)?$/.test(call.path))
    .map((call) => JSON.parse(call.body).article);

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

// --- makale sayfası yardımcıları ---

const section = () => document.querySelector<HTMLElement>('.article-series');
const sectionText = () => section()?.textContent?.replace(/\s+/g, ' ') ?? '';
const bannerTitle = () => document.querySelector('.article-page .banner h1')?.textContent;
const position = (n: number, m: number) => `Serinin ${n}. yazısı (toplam ${m} yazı)`;
const seriesRequests = (article: Article) =>
  calls.filter((call) => call.path === `/api/articles/${article.slug}/series`);

async function openArticle(article: Article) {
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(bannerTitle()).toBe(article.title));
}

async function openSeriesArticle(article: Article) {
  await openArticle(article);
  await waitFor(() => expect(section()).not.toBeNull());
  return section()!;
}

// --- 2.1: editor alanı ---

test('[add-article-series#2.1] the series field sits after the tags and before the publish time', async () => {
  await openEditor();

  const input = seriesInput();
  expect(input.placeholder).toBe('Seri adı');
  expect(input.type).toBe('text');
  expect(input.classList.contains('form-control')).toBe(true);
  expect(input.value).toBe('');
  expect(input.required).toBe(false);
  // Uzun adı API reddeder; alan metni sessizce kesmez.
  expect(input.maxLength === -1 || input.maxLength > 100).toBe(true);
  expect(comesBefore(find('input[placeholder="Etiket girin"]'), input)).toBe(true);
  expect(comesBefore(input, find('input[name="publishAt"]'))).toBe(true);
});

test.each(['Makaleyi Yayımla', 'Taslak Kaydet', 'Makaleyi Zamanla'])(
  '[add-article-series#2.1] %s sends the typed series name',
  async (button) => {
    await openEditor();
    fillRequired();
    type('Go dersleri');
    if (button === 'Makaleyi Zamanla') fill('input[name="publishAt"]', '2099-01-15T15:30');
    click(button);

    await waitFor(() => expect(sentArticles('POST')).toHaveLength(1));
    expect(sentArticles('POST')[0].series).toBe('Go dersleri');
  },
);

test('[add-article-series#2.1] editing opens the field filled and sends it untouched', async () => {
  await openEditor(partA);
  expect(seriesInput().value).toBe('Go dersleri');

  fill('textarea[name="body"]', 'yeni gövde');
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${partA.slug}`));
  expect(sentArticles('PUT')[0].series).toBe('Go dersleri');
});

test('[add-article-series#2.1] clearing the field removes the article from the series', async () => {
  await openEditor(partA);

  type('');
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${partA.slug}`));
  const sent = sentArticles('PUT')[0];
  expect('series' in sent).toBe(true);
  expect(sent.series || null).toBeNull();
  await waitFor(() => expect(bannerTitle()).toBe(partA.title));
  await settle();
  expect(section()).toBeNull();
});

// --- 2.2: öneri listesi ---

test('[add-article-series#2.2] focusing the empty field lists every name in the API order', async () => {
  await openEditor();
  await settle();
  expect(listHidden()).toBe(true);

  focusSeries();

  await listShows('Rust notları', 'Go dersleri');
  const list = suggestions()!;
  expect(list.matches('[role="listbox"]') || list.querySelector('[role="listbox"]') !== null).toBe(
    true,
  );
  expect(namesRequests().length).toBeGreaterThan(0);
  for (const request of namesRequests()) {
    expect(request.method).toBe('GET');
    expect(request.authorization).toBe(`Token ${jake.token}`);
  }
});

test.each(['ileri', 'ILERI', 'ıleri', 'İLERİ', 'leri g'])(
  '[add-article-series#2.2] typing "%s" keeps only the matching name, as the API compares names',
  async (typed) => {
    names('İleri Go', 'Rust notları');
    await openEditor();
    focusSeries();
    await listShows('İleri Go', 'Rust notları');

    type(typed);

    await listShows('İleri Go');
  },
);

test('[add-article-series#2.2] a name without a match hides the list and stays in the field', async () => {
  names('İleri Go', 'Rust notları');
  await openEditor();
  focusSeries();
  type('NOTLARI');
  await listShows('Rust notları');

  type('Python');

  await waitFor(() => expect(listHidden()).toBe(true));
  expect(seriesInput().value).toBe('Python');
  fillRequired();
  click('Makaleyi Yayımla');
  await waitFor(() => expect(sentArticles('POST')).toHaveLength(1));
  expect(sentArticles('POST')[0].series).toBe('Python');
});

test('[add-article-series#2.2] the name identical to the field is not suggested', async () => {
  names('Go', 'Go dersleri');
  await openEditor();
  focusSeries();
  await listShows('Go', 'Go dersleri');

  type('Go');
  await listShows('Go dersleri');

  type('Go dersleri');
  await waitFor(() => expect(listHidden()).toBe(true));
});

test('[add-article-series#2.2] clicking a suggestion fills the field and closes the list', async () => {
  // `Go`, `Go dersleri` içinde de geçer: liste yine de kapanmalıdır.
  names('Go', 'Go dersleri');
  await openEditor();
  focusSeries();
  await listShows('Go', 'Go dersleri');

  clickOption('Go');

  expect(seriesInput().value).toBe('Go');
  await waitFor(() => expect(listHidden()).toBe(true));
  expect(address()).toBe('/editor');
});

test('[add-article-series#2.2] the arrow keys mark a suggestion and Enter writes it', async () => {
  await openEditor();
  focusSeries();
  await listShows('Rust notları', 'Go dersleri');
  expect(marked()).toEqual([]);

  press('ArrowDown');
  await waitFor(() => expect(marked()).toEqual(['Rust notları']));
  press('ArrowDown');
  await waitFor(() => expect(marked()).toEqual(['Go dersleri']));
  press('ArrowUp');
  await waitFor(() => expect(marked()).toEqual(['Rust notları']));

  // `false`: Enter'ın varsayılan davranışı (formu gönderme) engellenmiştir.
  expect(press('Enter')).toBe(false);

  expect(seriesInput().value).toBe('Rust notları');
  await waitFor(() => expect(listHidden()).toBe(true));
  expect(address()).toBe('/editor');
});

test('[add-article-series#2.2] Enter never submits, Escape and Tab close the list', async () => {
  names('Go dersleri');
  await openEditor();
  fillRequired();
  focusSeries();
  type('Go');
  await listShows('Go dersleri');

  expect(press('Enter')).toBe(false);
  expect(seriesInput().value).toBe('Go');

  press('Escape');
  await waitFor(() => expect(listHidden()).toBe(true));
  expect(seriesInput().value).toBe('Go');
  expect(press('Enter')).toBe(false);

  type('Go d');
  await listShows('Go dersleri');
  press('Tab');
  act(() => seriesInput().blur());
  await waitFor(() => expect(listHidden()).toBe(true));

  await settle();
  expect(sentArticles('POST')).toHaveLength(0);
  expect(address()).toBe('/editor');
});

test('[add-article-series#2.2] an author without series sees no list', async () => {
  names();
  await openEditor();
  focusSeries();

  await waitFor(() => expect(namesRequests().length).toBeGreaterThan(0));
  await settle();

  expect(listHidden()).toBe(true);
});

test.each([
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  [
    'the network fails',
    (): Response => {
      throw new TypeError('Failed to fetch');
    },
  ],
  ['the body is not JSON', () => new Response('<html></html>', { status: 200 })],
  ['the body has no list', () => json(200, {})],
])(
  '[add-article-series#2.2] the field works without suggestions when %s',
  async (_case, answer) => {
    answerNames = answer;
    await openEditor();
    fillRequired();
    focusSeries();
    await waitFor(() => expect(namesRequests().length).toBeGreaterThan(0));
    type('Go');
    await settle();

    expect(listHidden()).toBe(true);
    expect(errorMessages()).toEqual([]);
    click('Makaleyi Yayımla');
    await waitFor(() => expect(address()).toBe('/article/new-story'));
    expect(sentArticles('POST')[0].series).toBe('Go');
  },
);

test('[add-article-series#2.2] a long list is complete, scrolls in itself and is above the publish bar', async () => {
  const many = Array.from({ length: 40 }, (_, index) => `Seri ${index + 1}`);
  names(...many);
  await openEditor();
  focusSeries();
  await listShows(...many);

  const styles = computedStyles(360);
  const list = suggestions()!;
  const boxes = [list, ...list.querySelectorAll('*')];
  const scrolls = boxes.some(
    (box) =>
      /auto|scroll/.test(styles.value(box, 'overflow-y') ?? styles.value(box, 'overflow') ?? '') &&
      /\d/.test(styles.value(box, 'max-height') ?? styles.value(box, 'height') ?? ''),
  );
  expect(scrolls).toBe(true);

  // Akıştan çıkarılmış liste, yapışık yayım çubuğundan yüksek bir katmanda olmalıdır.
  const bar = find('.publish-bar');
  const chain: Element[] = [];
  for (let node: Element | null = options()[0]; node && node.tagName !== 'FORM'; ) {
    chain.push(node);
    node = node.parentElement;
  }
  const floating = chain.some((node) =>
    /absolute|fixed/.test(styles.value(node, 'position') ?? ''),
  );
  if (floating && styles.value(bar, 'position') === 'sticky') {
    const layers = chain
      .filter((node) => /relative|absolute|fixed|sticky/.test(styles.value(node, 'position') ?? ''))
      .map((node) => Number(styles.value(node, 'z-index')))
      .filter((layer) => Number.isFinite(layer));
    // En dıştaki katman, çubukla karşılaştırılan katmandır.
    expect(layers[layers.length - 1] ?? 0).toBeGreaterThan(Number(styles.value(bar, 'z-index') ?? 0));
  }
});

// --- 2.3: hata mesajları ---

test.each([
  ['is too long (maximum is 100 characters)', 'Seri en fazla 100 karakter olabilir'],
  ['is invalid', 'Seri geçersiz'],
])('[add-article-series#2.3] the series error "%s" is shown in Turkish', async (message, shown) => {
  rejectSave = () => json(422, { errors: { series: [message] } });
  await openEditor();
  fillRequired();
  type('a'.repeat(101));

  click('Makaleyi Yayımla');

  await waitFor(() => expect(errorMessages()).toEqual([shown]));
  expect(address()).toBe('/editor');
});

// --- 2.4: makale sayfasındaki bölüm ---

test('[add-article-series#2.4] the section above the body shows the name, the place and all parts', async () => {
  localStorage.clear();
  const shown = await openSeriesArticle(partB);

  expect(sectionText()).toContain('Go dersleri');
  expect(sectionText()).toContain(position(2, 3));
  const content = find('.article-content');
  expect(shown.closest('.article-main')).not.toBeNull();
  expect(content.contains(shown)).toBe(false);
  expect(comesBefore(shown, content)).toBe(true);

  const items = Array.from(shown.querySelectorAll('ol > li'));
  expect(items).toHaveLength(3);
  [partA, partB, partC].forEach((part, index) =>
    expect(items[index].textContent).toContain(part.title),
  );

  const current = shown.querySelectorAll('[aria-current="page"]');
  expect(current).toHaveLength(1);
  expect(current[0].textContent).toContain(partB.title);
  expect(current[0].closest('a')).toBeNull();
  expect(current[0].querySelector('a')).toBeNull();

  const links = Array.from(shown.querySelectorAll('a'), (link) => link.getAttribute('href'));
  expect(links).toEqual([`/article/${partA.slug}`, `/article/${partC.slug}`]);
});

test('[add-article-series#2.4] a series with one article shows 1 of 1', async () => {
  await openSeriesArticle(rust);

  expect(sectionText()).toContain(position(1, 1));
  expect(sectionText()).toContain('Rust notları');
});

test('[add-article-series#2.4] articles without a series and drafts have no section', async () => {
  // Önce serideki yayımlanmış makalede bölümün göründüğünü doğrularız.
  await openSeriesArticle(partA);

  cleanup();
  await openArticle(plain);
  await settle();
  expect(section()).toBeNull();

  cleanup();
  const draft = { ...makeArticle('draft-part', 'Taslak bölüm', 'Go dersleri'), draft: true };
  articles = [...articles, draft];
  await openArticle(draft);
  await settle();
  expect(section()).toBeNull();
  expect(errorMessages()).toEqual([]);
});

test.each([
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  [
    'the network fails',
    (): Response => {
      throw new TypeError('Failed to fetch');
    },
  ],
  ['the API answers 404', () => notFound()],
  ['the body is not JSON', () => new Response('<html></html>', { status: 200 })],
  ['the body has no series', () => json(200, {})],
])(
  '[add-article-series#2.4] the page works without the section when %s',
  async (_case, answer) => {
    answerSeries = answer;
    await openArticle(partB);

    await waitFor(() => expect(seriesRequests(partB).length).toBeGreaterThan(0));
    await settle();

    expect(section()).toBeNull();
    expect(bannerTitle()).toBe(partB.title);
    expect(find('.article-content').textContent).toContain(partB.body);
    expect(find('.article-page ul.tag-list').textContent).toContain('dragons');
    expect(errorMessages()).toEqual([]);
  },
);

// --- 2.5: başka bölüme geçiş ---

test('[add-article-series#2.5] following a part refreshes the section for the new article', async () => {
  const shown = await openSeriesArticle(partB);

  fireEvent.click(within(shown).getByRole('link', { name: new RegExp(partC.title) }));

  await waitFor(() => expect(address()).toBe(`/article/${partC.slug}`));
  await waitFor(() => expect(sectionText()).toContain(position(3, 3)));
  const current = section()!.querySelectorAll('[aria-current="page"]');
  expect(current).toHaveLength(1);
  expect(current[0].textContent).toContain(partC.title);
  expect(section()!.querySelector(`a[href="/article/${partB.slug}"]`)).not.toBeNull();
});

test('[add-article-series#2.5] the previous list is gone while the next series is loading', async () => {
  nextOf.set(partB.slug, rust);
  let release!: (response: Response) => void;
  answerSeries = (article) =>
    article.slug === rust.slug
      ? new Promise<Response>((resolve) => {
          release = resolve;
        })
      : seriesOf(article);
  await openSeriesArticle(partB);
  await waitFor(() => expect(document.querySelector('.next-article a')).not.toBeNull());

  fireEvent.click(find('.next-article h3 a'));
  await waitFor(() => expect(bannerTitle()).toBe(rust.title));
  await waitFor(() => expect(seriesRequests(rust).length).toBeGreaterThan(0));

  expect(sectionText()).not.toContain(partA.title);
  expect(sectionText()).not.toContain('Go dersleri');

  await act(async () => release(seriesOf(rust)));
  await waitFor(() => expect(sectionText()).toContain(position(1, 1)));
  expect(sectionText()).toContain('Rust notları');
  expect(sectionText()).not.toContain(partA.title);
});

test('[add-article-series#2.5] moving to an article without a series removes the section', async () => {
  nextOf.set(partB.slug, plain);
  await openSeriesArticle(partB);
  await waitFor(() => expect(document.querySelector('.next-article a')).not.toBeNull());

  fireEvent.click(find('.next-article h3 a'));

  await waitFor(() => expect(bannerTitle()).toBe(plain.title));
  await settle();
  expect(section()).toBeNull();
});

// --- 2.6: görünüm ---

const themes = [
  { name: 'light', theme: 'light', paper: false },
  { name: 'dark', theme: 'dark', paper: false },
  { name: 'paper', theme: 'light', paper: true },
];

function applyTheme({ theme, paper }: { theme: string; paper: boolean }) {
  document.documentElement.setAttribute('data-theme', theme);
  if (paper) document.documentElement.setAttribute('data-paper', 'on');
  else document.documentElement.removeAttribute('data-paper');
}

// Verilen öğenin içinde doğrudan metin taşıyan öğelerin zeminle karşıtlığı.
function expectReadable(root: Element) {
  const styles = computedStyles(360);
  const texts = [root, ...root.querySelectorAll('*')].filter((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    ),
  );
  expect(texts.length).toBeGreaterThan(0);
  for (const element of texts) {
    const ratio = contrast(styles.color(element), styles.visibleBackground(element));
    expect(ratio, element.textContent ?? '').toBeGreaterThanOrEqual(4.5);
  }
}

// Uzun ve boşluksuz sözcük satıra bölünür ya da kendi kutusunda kesilir.
function wraps(element: Element) {
  const styles = computedStyles(360);
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (styles.value(node, 'text-overflow') === 'ellipsis') return true;
    const wrap = styles.value(node, 'overflow-wrap') ?? styles.value(node, 'word-wrap');
    if (wrap === 'anywhere' || wrap === 'break-word') return true;
    if (/break-all|break-word/.test(styles.value(node, 'word-break') ?? '')) return true;
  }
  return false;
}

test.each(themes)(
  '[add-article-series#2.6] the series section is readable ($name)',
  async (theme) => {
    await openSeriesArticle(partB);
    applyTheme(theme);

    expectReadable(section()!);
  },
);

test.each(themes)(
  '[add-article-series#2.6] the suggestions, also the marked one, are readable ($name)',
  async (theme) => {
    await openEditor();
    focusSeries();
    await listShows('Rust notları', 'Go dersleri');
    press('ArrowDown');
    await waitFor(() => expect(marked()).toEqual(['Rust notları']));
    applyTheme(theme);

    expectReadable(suggestions()!);
    // Alanların üstüne açılan liste saydam olmamalıdır.
    const styles = computedStyles(360);
    const list = suggestions()!;
    const boxes = [list, ...list.querySelectorAll('*')];
    if (boxes.some((box) => /absolute|fixed/.test(styles.value(box, 'position') ?? ''))) {
      expect(boxes.some((box) => styles.background(box)[3] === 1)).toBe(true);
    }
  },
);

test('[add-article-series#2.6] a 100 character word wraps in the section and in the suggestions', async () => {
  const long = 'a'.repeat(100);
  const article = makeArticle('long-part', 'Uzun seri', long);
  articles = [...articles, article];
  names(long);

  await openSeriesArticle(article);
  const name = Array.from(section()!.querySelectorAll('*'))
    .concat(section()!)
    .reverse()
    .find((element) => element.textContent?.includes(long));
  expect(name).toBeDefined();
  expect(wraps(name!)).toBe(true);

  cleanup();
  await openEditor();
  focusSeries();
  await listShows(long);
  expect(wraps(options()[0])).toBe(true);
});

// Öğenin liste işaretinin türü. Bildirim yoksa tarayıcının `ol` ve `ul` varsayılanı geçerlidir;
// `li` ve `inherit` değeri türü üst öğeden alır.
function markerType(element: Element): string {
  const styles = computedStyles(360);
  for (let node: Element | null = element; node; node = node.parentElement) {
    const declared = styles.declared(node, 'list-style-type');
    if (declared === undefined || /^revert(-layer)?$/i.test(declared)) {
      if (node.tagName === 'OL') return 'decimal';
      if (node.tagName === 'UL') return 'disc';
      continue;
    }
    // `value`, `inherit` ve `unset` için undefined döner: üst öğeye bakılır.
    const value = styles.value(node, 'list-style-type');
    if (value !== undefined) return value === 'initial' ? 'disc' : value;
  }
  return 'disc';
}

test('[add-article-series#2.6] the parts of the series are shown with numbers', async () => {
  const shown = await openSeriesArticle(partB);

  const items = Array.from(shown.querySelectorAll('ol > li'));
  expect(items).toHaveLength(3);
  const styles = computedStyles(360);
  for (const item of items) {
    expect(markerType(item), item.textContent ?? '').toMatch(/^decimal(-leading-zero)?$/);
    // İşaret yalnızca `list-item` kutusunda çizilir.
    expect(styles.value(item, 'display') ?? 'list-item', item.textContent ?? '').toBe('list-item');
  }
});

test('[add-article-series#2.6] the series section is not printed', async () => {
  const shown = await openSeriesArticle(partB);

  expect(computedStyles(1024, 'screen').displayed(shown)).toBe(true);
  expect(computedStyles(794, 'print').displayed(shown)).toBe(false);
  expect(computedStyles(794, 'print').displayed(find('.article-content'))).toBe(true);
});

// --- 2.7: editor'den makale sayfasına ---

test('[add-article-series#2.7] a chosen suggestion is published and shown in the series section', async () => {
  articles = [partA];
  names('Go dersleri');
  await openEditor();
  fillRequired();
  focusSeries();
  await listShows('Go dersleri');

  clickOption('Go dersleri');
  expect(seriesInput().value).toBe('Go dersleri');
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe('/article/new-story'));
  await waitFor(() => expect(sectionText()).toContain(position(2, 2)));
  expect(sectionText()).toContain('Go dersleri');
});
