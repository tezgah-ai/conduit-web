// add-article-covers unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Renkler public/styles.css'in DOM'a uygulanmasıyla (./css-cascade) doğrulanır;
// ölçü, yerleşim, hover ve odak durumları acceptance test'lerindedir.
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, luminance, rgb, type Rgba } from './css-cascade';
import * as prototype from './kanal-prototype';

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
  draft: boolean;
  publishAt: string | null;
  commentsClosed: boolean;
  pinned: boolean;
  readingProgress?: number;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// `minute` büyüdükçe makale yenidir.
const article = (title: string, changes: Partial<Article> = {}, minute = 0): Article => ({
  slug: title.toLowerCase().replaceAll(' ', '-'),
  title,
  description: 'Kısa açıklama',
  body: 'Gövde paragrafı.',
  tagList: ['ekip'],
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString(),
  updatedAt: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString(),
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  author: { username: 'jake', bio: null, image: null, following: false },
  ...changes,
});

// API sırası (en yeniden eskiye) ile verilen beğeni sayılarına göre makaleler: adlar en eskisi
// "Makale A" olacak şekilde verilir.
function lettered(favorites: number[]): Article[] {
  return favorites
    .map((favoritesCount, index) =>
      article(`Makale ${String.fromCharCode(65 + index)}`, { favoritesCount }, index),
    )
    .reverse();
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let store: Article[];
let user: typeof jake;

const preview = ({ body: _body, ...rest }: Article) => rest;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const path = url.pathname;
  const list = (items: Article[]) => {
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    return json(200, {
      articles: items.slice(offset, offset + limit).map(preview),
      articlesCount: items.length,
    });
  };

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: ['ekip'] });
  if (path === '/api/user') return json(200, { user });
  if (path === '/api/profiles/jake') {
    return json(200, {
      profile: {
        username: 'jake',
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
        blocking: false,
      },
    });
  }
  if (path === '/api/articles') {
    return url.searchParams.get('sort') === 'favorites'
      ? list([...store].sort((a, b) => b.favoritesCount - a.favoritesCount))
      : list(store);
  }
  if (['/api/articles/feed', '/api/articles/drafts', '/api/user/read-later'].includes(path)) {
    return list(store);
  }
  for (const item of store) {
    const base = `/api/articles/${encodeURIComponent(item.slug)}`;
    if (path === base) return json(200, { article: item });
    if (path === `${base}/comments`) return json(200, { comments: [] });
    if (path === `${base}/reads`) return json(200, { readCount: 7 });
    if (path === `${base}/progress`) return new Response(null, { status: 204 });
    if (path === `${base}/favorite` && method === 'POST') {
      item.favorited = true;
      item.favoritesCount += 1;
      return json(200, { article: item });
    }
  }
  return json(404, { errors: { resource: ['not found'] } });
}

function signIn(account = anna) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

function resetDocument() {
  const root = document.documentElement;
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
}

beforeEach(() => {
  store = [];
  user = anna;
  localStorage.clear();
  resetDocument();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDocument();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));

const find = (selector: string, parent: ParentNode = document) => {
  const element = parent.querySelector<HTMLElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const cards = () => all('.article-preview');
const titleOf = (card: Element) => card.querySelector('.preview-link h1')?.textContent?.trim();
const cardTitles = () => cards().map(titleOf);
const leadTitles = () => all('.lead-article').map(titleOf);
const triTitles = () => all('.card-article').map(titleOf);

const shown = (count: number) => waitFor(() => expect(cards()).toHaveLength(count));

async function openArticle(item: Article) {
  await openApp(`/article/${item.slug}`);
  await waitFor(() => find('.article-content p'));
}

// Kapağın tek öğesi: süstür ve metni yoktur.
function coverIn(parent: Element): HTMLElement {
  const covers = parent.querySelectorAll<HTMLElement>('.cover');
  expect(covers, 'tek .cover').toHaveLength(1);
  expect(covers[0].getAttribute('aria-hidden')).toBe('true');
  expect(covers[0].textContent).toBe('');
  return covers[0];
}

const pathsOf = (element: ParentNode) =>
  Array.from(element.querySelectorAll('svg path'), (path) => path.getAttribute('d'));

const expectedPaths = (title: string) =>
  pathsOf(new DOMParser().parseFromString(prototype.art(title), 'text/html'));

// Öğede geçerli olan CSS değişkeni (kendisinden ya da atalarından).
function variable(element: Element, name: string): string | undefined {
  const styles = computedStyles();
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = styles.value(node, name);
    if (value) return value.toLowerCase();
  }
  return undefined;
}

const colorsOf = (cover: Element) =>
  ['--cb', '--cp', '--ch', '--ct'].map((name) => variable(cover, name));

const paletteIndex = (tag: string) => prototype.hash(tag) % prototype.PAL.length;

function tagFor(index: number): string {
  let number = 0;
  while (paletteIndex(`etiket${number}`) !== index) number++;
  return `etiket${number}`;
}

const hexColor = (hex: string): Rgba => {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return [r, g, b, 1];
};

const hexRgb = (hex: string) => rgb(hexColor(hex));

type Look = 'light' | 'dark' | 'paper';

function setLook(look: Look) {
  const root = document.documentElement;
  root.setAttribute('data-theme', look === 'dark' ? 'dark' : 'light');
  root.setAttribute('data-paper', look === 'paper' ? 'on' : 'off');
}

const background = (element: Element) => rgb(computedStyles().visibleBackground(element));
const textColor = (element: Element) => rgb(computedStyles().color(element));
const ratio = (element: Element) => {
  const styles = computedStyles();
  return contrast(styles.color(element), styles.visibleBackground(element));
};

// Kapak dışında, kendine ait metni olan öğeler.
const textElements = (parent: Element) =>
  Array.from(parent.querySelectorAll('*')).filter(
    (element) =>
      !element.closest('.cover') &&
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '',
      ),
  );

// 1.1: kapak hesabı

test.each([
  ['Okunabilir kod incelemesi', ['mimari', 'ekip']],
  ['İSTANBUL IŞIĞI: çğıöşü', [tagFor(2), 'mimari']],
  ['Etiketsiz başlık', []],
])(
  '[add-article-covers#1.1] the card and the article page draw %s like the prototype',
  async (title, tagList) => {
    const item = article(title, { slug: 'yazi', tagList });
    store = [item];
    const palette = prototype.PAL[tagList.length ? paletteIndex(tagList[0]) : 0];

    await openApp('/profile/jake');
    await shown(1);
    const onCard = coverIn(cards()[0]);
    expect(pathsOf(onCard)).toEqual(expectedPaths(title));
    expect(onCard.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 400 280');
    expect(colorsOf(onCard)).toEqual(palette);

    await openArticle(item);
    const onPage = coverIn(find('.article-page .banner'));
    expect(pathsOf(onPage)).toEqual(expectedPaths(title));
    expect(colorsOf(onPage)).toEqual(palette);
  },
);

// 1.2: bütün listelerde kapak

test.each([
  '/',
  '/?feed=following',
  '/?feed=popular',
  '/tag/ekip',
  '/?q=Makale',
  '/profile/jake',
  '/profile/jake/favorites',
  '/profile/jake/drafts',
  '/reading-list',
])('[add-article-covers#1.2] every card on %s has its own hidden cover', async (path) => {
  signIn(jake);
  const draft = path.endsWith('/drafts');
  store = lettered([0, 0, 0, 0, 0]).map((item) => ({ ...item, draft }));

  await openApp(path);
  await shown(5);

  for (const card of cards()) {
    expect(pathsOf(coverIn(card))).toEqual(expectedPaths(titleOf(card)!));
  }
});

test('[add-article-covers#1.2] the profile band cover styles do not reach the covers in the rows', async () => {
  store = [article('Makale A')];
  await openApp('/profile/jake');
  await shown(1);

  const row = coverIn(cards()[0]);
  const band = find('.profile-page .user-info .cover');
  const narrow = computedStyles(360);

  expect(narrow.value(band, 'height')).toBe('110px');
  expect(narrow.value(row, 'height')).not.toBe('110px');
});

// 1.3: makale sayfası

test('[add-article-covers#1.3] the article page has one cover, inside the banner and within 360 px', async () => {
  const item = article('Uzun ömürlü servislerde sürüm yükseltme stratejileri');
  store = [item];
  signIn(jake);

  await openArticle(item);

  const banner = find('.article-page .banner');
  const cover = coverIn(banner);
  expect(document.querySelectorAll('.article-page .cover')).toHaveLength(1);
  expect(cover.contains(find('h1', banner))).toBe(false);
  expect(cover.contains(find('.article-meta', banner))).toBe(false);
  const styles = computedStyles(360);
  for (const element of [cover, ...Array.from(cover.querySelectorAll('*'))]) {
    expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(360);
    expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(360);
  }
});

// 1.4: başlık bandının renkleri

// Banddaki her öğe kapağın yazı rengindedir ve kapağın zemin renginde okunur.
function expectBandColors(elements: Element[], cb: string, ct: string, look: Look) {
  for (const element of elements) {
    const name = `${look}: ${element.textContent}`;
    expect(textColor(element), name).toBe(hexRgb(ct));
    expect(background(element), name).toBe(hexRgb(cb));
    expect(ratio(element), name).toBeGreaterThanOrEqual(4.5);
  }
}

function expectButtonColors(button: Element, ct: string, look: Look) {
  const styles = computedStyles();
  expect(rgb(styles.borderColor(button, 'top')), `${look}: kenarlık`).toBe(hexRgb(ct));
  expect(styles.value(button, 'opacity') ?? '1', `${look}: opacity`).toBe('1');
}

function expectAvatarFrame(image: Element, ct: string) {
  const styles = computedStyles();
  const frame = ['outline', 'outline-color', 'border', 'border-color', 'border-top-color', 'box-shadow']
    .map((property) => styles.value(image, property) ?? '')
    .join(' ')
    .toLowerCase();
  const usesTextColor = frame.includes('currentcolor') && textColor(image) === hexRgb(ct);
  expect(frame.includes(ct) || usesTextColor, `avatar çerçevesi: ${frame}`).toBe(true);
}

const looks: Look[] = ['light', 'dark', 'paper'];

test.each([0, 1, 2, 3, 4, 5])(
  '[add-article-covers#1.4] the banner of a reader takes the colours of palette %i in every look',
  async (index) => {
    const [cb, , , ct] = prototype.PAL[index];
    const item = article('Makale A', { tagList: [tagFor(index)] });
    store = [item];
    signIn(anna);
    await openArticle(item);
    await waitFor(() => find('.article-page .banner button'));
    const banner = find('.article-page .banner');

    for (const look of looks) {
      setLook(look);
      const button = find('button', banner);
      expect(background(banner), look).toBe(hexRgb(cb));
      expectBandColors(
        [
          find('h1', banner),
          find('.article-description', banner),
          find('.article-meta .author', banner),
          find('.article-meta .date', banner),
          find('.article-meta .reading-time', banner),
          button,
        ],
        cb,
        ct,
        look,
      );
      expectButtonColors(button, ct, look);
      expectAvatarFrame(find('.article-meta img', banner), ct);
    }
  },
);

test.each([
  ['the read count', {}],
  ['the draft label and the schedule', { draft: true, publishAt: '2099-01-15T12:30:00Z' }],
])(
  '[add-article-covers#1.4] the banner of the author shows %s in the cover text colour',
  async (_case, changes: Partial<Article>) => {
    const [cb, , , ct] = prototype.PAL[2];
    const item = article('Makale A', { ...changes, tagList: [tagFor(2)] });
    store = [item];
    signIn(jake);
    await openArticle(item);
    const banner = find('.article-page .banner');
    if (!item.draft) await waitFor(() => find('.read-count', banner));

    for (const look of looks) {
      setLook(look);
      const edit = find('a.btn', banner);
      const extra = item.draft
        ? textElements(banner).filter((element) =>
            /^(Taslak|Zamanlandı:)/.test(element.textContent!.trim()),
          )
        : [find('.read-count', banner)];
      expect(extra).toHaveLength(item.draft ? 2 : 1);
      expectBandColors([edit, ...extra], cb, ct, look);
      expectButtonColors(edit, ct, look);
    }
  },
);

test('[add-article-covers#1.4] the body under the banner keeps the background of the page', async () => {
  const item = article('Makale A', { tagList: [tagFor(1)] });
  store = [item];
  await openArticle(item);
  const paragraph = find('.article-content p');

  expect(background(find('.article-page .banner'))).toBe(hexRgb(prototype.PAL[1][0]));
  setLook('light');
  expect(background(paragraph)).toBe('rgb(255, 255, 255)');
  setLook('paper');
  expect(background(paragraph)).toBe('rgb(246, 239, 223)');
  setLook('dark');
  expect(luminance(computedStyles().visibleBackground(paragraph))).toBeLessThan(0.2);
});

// 1.5: profil ve okuma listesi satırları

const follows = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

test.each(['/profile/jake', '/profile/jake/favorites', '/profile/jake/drafts', '/reading-list'])(
  '[add-article-covers#1.5] the row on %s has a cover and keeps title, description, author',
  async (path) => {
    signIn(jake);
    const draft = path.endsWith('/drafts');
    store = [article('Makale A', { draft })];
    await openApp(path);
    await shown(1);
    const [row] = cards();

    coverIn(row);
    const title = find('.preview-link h1', row);
    const description = find('.preview-link p', row);
    const author = find('.article-meta .author', row);
    expect(follows(title, description)).toBe(true);
    expect(follows(description, author)).toBe(true);
    expect(row.querySelector('button') !== null).toBe(!draft);
  },
);

// 1.6: manşet seçimi

const tabs = ['/', '/?feed=following', '/?feed=popular'];

test.each(tabs)(
  '[add-article-covers#1.6] on %s the most favorited article leads and the others keep their order',
  async (path) => {
    signIn();
    store = lettered([0, 2, 0, 1, 0]);

    await openApp(path);
    await shown(5);

    const popular = path.endsWith('popular');
    const rest = popular ? ['D', 'E', 'C', 'A'] : ['E', 'D', 'C', 'A'];
    // Popüler sırada eşit beğenili E, C, A sunucudan geldiği sırayı korur.
    await waitFor(() =>
      expect(cardTitles()).toEqual(['B', ...rest].map((letter) => `Makale ${letter}`)),
    );
    expect(leadTitles()).toEqual(['Makale B']);
    expect(triTitles()).toEqual(rest.slice(0, 3).map((letter) => `Makale ${letter}`));
  },
);

test.each(tabs)(
  '[add-article-covers#1.6] on %s the newest of equally favorited articles leads',
  async (path) => {
    signIn();
    // API sırasında eski olan önde gelse de yeni olan seçilir.
    const older = article('Eski', { favoritesCount: 1 }, 1);
    const newer = article('Yeni', { favoritesCount: 1 }, 2);
    store = [older, newer];

    await openApp(path);
    await shown(2);

    expect(leadTitles()).toEqual(['Yeni']);
    expect(cardTitles()).toEqual(['Yeni', 'Eski']);
  },
);

test.each(tabs)(
  '[add-article-covers#1.6] favoriting on %s does not move the lead until a reload',
  async (path) => {
    signIn();
    store = lettered([0, 0, 0, 0, 0]);
    // Favorilenecek makale başkalarının önüne geçsin diye biri zaten beğenilmiştir.
    store.find((item) => item.title === 'Makale B')!.favoritesCount = 1;
    store.find((item) => item.title === 'Makale A')!.favoritesCount = 1;
    await openApp(path);
    await shown(5);
    await waitFor(() => expect(leadTitles()).toEqual(['Makale B']));
    const order = cardTitles();
    const button = () => find('button', cards().find((card) => titleOf(card) === 'Makale A')!);

    fireEvent.click(button());

    await waitFor(() => expect(button().textContent).toMatch(/2/));
    expect(leadTitles()).toEqual(['Makale B']);
    expect(cardTitles()).toEqual(order);

    await openApp(path);
    await shown(5);
    await waitFor(() => expect(leadTitles()).toEqual(['Makale A']));
  },
);

test('[add-article-covers#1.6] page 2 is a plain list and the lead comes only from the first page', async () => {
  const items = Array.from({ length: 55 }, (_, index) =>
    article(`Makale ${55 - index}`, { favoritesCount: index === 54 ? 9 : 0 }, 55 - index),
  );
  store = items;
  await openApp('/');
  await shown(50);

  expect(leadTitles()).toEqual(['Makale 55']);
  expect(cardTitles()).not.toContain('Makale 1');

  await openApp('/?page=2');
  await shown(5);

  expect(all('.lead-article, .card-article')).toHaveLength(0);
  expect(cardTitles()).toEqual(items.slice(50).map((item) => item.title));
});

test.each(['/tag/ekip', '/?q=Makale'])(
  '[add-article-covers#1.6] %s is a plain list in API order, unlike the home tab',
  async (path) => {
    store = lettered([2, 0, 0, 0, 0]);
    await openApp('/');
    await shown(5);
    expect(leadTitles()).toEqual(['Makale A']);

    await openApp(path);
    await shown(5);

    expect(all('.lead-article, .card-article')).toHaveLength(0);
    expect(cardTitles()).toEqual(store.map((item) => item.title));
  },
);

// 1.7: ana sayfada banner yoktur

test.each([0, 1])(
  '[add-article-covers#1.7] the home page with %i article has no banner and keeps tabs, search and sidebar',
  async (count) => {
    store = lettered([0].slice(0, count));
    await openApp('/');
    await waitFor(() => find(count ? '.article-preview' : '.empty-feed-message'));
    await waitFor(() => find('.sidebar .tag-pill'));

    expect(document.querySelector('.home-page .banner')).toBeNull();
    expect(document.body.textContent).not.toContain('Bilginizi paylaşabileceğiniz bir yer.');
    const first = find(count ? '.lead-article' : '.empty-feed-message');
    expect(follows(find('.feed-toggle'), first)).toBe(true);
    expect(follows(find('input[name="q"]'), first)).toBe(true);
    expect(computedStyles().displayed(find('.sidebar'))).toBe(true);
  },
);

// 1.8: manşetin renkleri

test.each([0, 1, 2, 3, 4, 5])(
  '[add-article-covers#1.8] the lead takes the colours of palette %i with readable text in both themes',
  async (index) => {
    const [cb, , , ct] = prototype.PAL[index];
    store = [article('Makale A', { tagList: [tagFor(index)] })];
    await openApp('/');
    await shown(1);
    const lead = find('.lead-article');

    for (const look of ['light', 'dark'] as const) {
      setLook(look);
      expect(background(lead), look).toBe(hexRgb(cb));
      for (const selector of ['.preview-link h1', '.preview-link p', '.author', '.date']) {
        expect(textColor(find(selector, lead)), `${look}: ${selector}`).toBe(hexRgb(ct));
      }
      for (const element of textElements(lead)) {
        expect(ratio(element), `${look}: ${element.textContent}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);

// 1.9: paletin renk çiftleri ve manşet/kart sınırları

test('[add-article-covers#1.9] each of the six cover colour pairs has a contrast of at least 4.5', async () => {
  store = prototype.PAL.map((_, index) =>
    article(`Makale ${index}`, { tagList: [tagFor(index)] }, index),
  );
  await openApp('/profile/jake');
  await shown(6);

  cards().forEach((card, index) => {
    const cover = coverIn(card);
    const [cb, , , ct] = colorsOf(cover);
    expect([cb, ct]).toEqual([prototype.PAL[index][0], prototype.PAL[index][3]]);
    expect(contrast(hexColor(cb!), hexColor(ct!)), `${cb} / ${ct}`).toBeGreaterThanOrEqual(4.5);
  });
});

test.each([
  { count: 0, lead: 0, tri: 0 },
  { count: 1, lead: 1, tri: 0 },
  { count: 3, lead: 1, tri: 0 },
  { count: 4, lead: 1, tri: 3 },
  { count: 5, lead: 1, tri: 3 },
])(
  '[add-article-covers#1.9] $count articles give $lead lead and $tri cards',
  async ({ count, lead, tri }) => {
    store = lettered([0, 0, 0, 0, 0].slice(0, count));
    await openApp('/');
    if (count === 0) await waitFor(() => find('.empty-feed-message'));
    else await shown(count);

    const titles = store.map((item) => item.title);
    expect(leadTitles()).toEqual(titles.slice(0, lead));
    expect(triTitles()).toEqual(titles.slice(lead, lead + tri));
    expect(cardTitles()).toEqual(titles);
    expect(all('.lead-article.card-article')).toHaveLength(0);
  },
);

// 1.10: kapak renkli banddaki devam butonu

// jsdom yerleşim yapmaz: gövde 5000 px sayılır, böylece kalınan yer ekranın altında kalır.
// `İşlemler` çubuğu yandadır ve alt kenarı örtmez.
function longBodyLayout() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const toolbar = this.closest('[role="toolbar"][aria-label="İşlemler"]') !== null;
    const top = toolbar ? 24 : 0;
    const height = toolbar ? 300 : 5000;
    return {
      x: 0,
      y: top,
      top,
      left: 0,
      right: 660,
      bottom: top + height,
      width: 660,
      height,
      toJSON: () => ({}),
    };
  });
}

test.each([0, 1, 2, 3, 4, 5])(
  '[add-article-covers#1.10] the resume button inverts the colours of palette %i in every look',
  async (index) => {
    const [cb, , , ct] = prototype.PAL[index];
    const item = article('Makale A', { tagList: [tagFor(index)], readingProgress: 50 });
    store = [item];
    signIn(anna);
    longBodyLayout();
    await openArticle(item);
    const resume = () =>
      all('.article-page .banner button').find(
        (element) => element.textContent!.trim() === 'Kaldığın yerden devam et',
      );
    await waitFor(() => expect(resume()).toBeDefined());
    const button = resume()!;

    expect(button.classList.contains('btn')).toBe(true);
    expect(follows(button, find('.article-page .banner h1'))).toBe(true);
    for (const look of looks) {
      setLook(look);
      expect(background(button), look).toBe(hexRgb(ct));
      expect(textColor(button), look).toBe(hexRgb(cb));
      expect(ratio(button), look).toBeGreaterThanOrEqual(4.5);
      expect(computedStyles().value(button, 'opacity') ?? '1', look).toBe('1');
    }
  },
);

// 1.11: okuma listesinde küçük kapak ve ilerleme yazısı. Kutuların kesişmediği acceptance
// test'lerinde ölçülür.

test('[add-article-covers#1.11] the reading list card shows the cover and the progress apart', async () => {
  signIn(jake);
  store = [
    article('Bitmiş makale', { readingProgress: 100 }, 1),
    article('Yarım makale', { readingProgress: 40 }, 0),
  ];
  await openApp('/reading-list');
  await shown(2);

  for (const card of cards()) {
    const cover = coverIn(card);
    const progress = find('.reading-progress', card);
    expect(cover.contains(progress)).toBe(false);
    expect(progress.contains(cover)).toBe(false);
    for (const width of [360, 1280]) {
      const styles = computedStyles(width);
      expect(styles.displayed(cover), `${width}: kapak`).toBe(true);
      expect(styles.displayed(progress), `${width}: ilerleme`).toBe(true);
    }
  }
});

// 1.12: yazdırma görünümü

test.each(['light', 'dark', 'paper'] as const)(
  '[add-article-covers#1.12] printing in the %s look hides the cover and keeps a white banner',
  async (look) => {
    const item = article('Makale A', { tagList: [tagFor(3)] });
    store = [item];
    await openArticle(item);
    const banner = find('.article-page .banner');
    const cover = coverIn(banner);
    setLook(look);

    const print = computedStyles(794, 'print');

    expect(print.displayed(cover)).toBe(false);
    expect(rgb(print.visibleBackground(banner))).toBe('rgb(255, 255, 255)');
    for (const element of [find('h1', banner), find('.article-meta .author', banner)]) {
      expect(print.displayed(element), element.textContent!).toBe(true);
      expect(
        contrast(print.color(element), print.visibleBackground(element)),
        element.textContent!,
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);
