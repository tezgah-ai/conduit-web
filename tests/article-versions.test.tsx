// add-article-versions unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır.
//
// Sahte API'nin cevapları:
//   GET  /api/articles/:slug/versions              { versions: [{ id, savedAt, title }], versionsCount }
//   GET  /api/articles/:slug/versions/:id          { version: { id, savedAt, title, description, body, tagList } }
//   POST /api/articles/:slug/versions/:id/restore  { article }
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

const anna = { ...jake, username: 'anna', email: 'anna@anna.anna', token: 'anna.payload.signature' };

const makeArticle = () => ({
  slug: 'guncel-baslik',
  title: 'Güncel başlık',
  description: 'Güncel özet',
  body: 'Kalan paragraf.',
  tagList: ['guncel'],
  createdAt: '2026-12-10T10:00:00.000Z',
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
});

type Article = ReturnType<typeof makeArticle>;

type Version = {
  id: number;
  savedAt: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
};

const newer: Version = {
  id: 42,
  savedAt: '2026-12-21T14:37:00.000Z',
  title: 'Ortanca başlık',
  description: 'Ortanca özet',
  body: 'Kalan paragraf.\n\nSilinen paragraf.',
  tagList: ['ejderha', 'go'],
};

const older: Version = {
  id: 17,
  savedAt: '2026-11-03T06:05:00.000Z',
  title: 'İlk başlık',
  description: 'İlk özet',
  body: '## Ara başlık\n\n<b>ham</b>\n\n[tehlikeli](javascript:alert(1)) ve [güvenli](https://example.com/)',
  tagList: ['ilk-etiket'],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

type ApiCall = { method: string; path: string; authorization: string | null };

let calls: ApiCall[];
let article: Article;
// En yeni önce.
let versions: Version[];
// Verilirse `restore` isteği bu cevabı alır.
let answerRestore: (() => Response) | null;
// Makalenin daha önce kullandığı adresler; API onlarla da güncel makaleyi döndürür.
let slugs: string[];
// Ana sayfa listesinde dönen makaleler.
let listed: Article[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const route = `${call.method} ${call.path}`;
  const viewer = [jake, anna].find((user) => call.authorization === `Token ${user.token}`);

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: [] });
  if (route === 'GET /api/user') {
    return viewer ? json(200, { user: viewer }) : json(401, { errors: { token: ['is invalid'] } });
  }
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/articles') {
    return json(200, { articles: listed, articlesCount: listed.length });
  }

  const match = /^\/api\/articles\/([^/]+)(\/.*)?$/.exec(call.path);
  if (!match || !slugs.includes(match[1])) return notFound();
  const rest = match[2] ?? '';

  if (rest.startsWith('/versions')) {
    if (!viewer) return json(401, { errors: { token: ['is missing'] } });
    if (viewer.username !== article.author.username) {
      return json(403, { errors: { article: ['forbidden'] } });
    }
    if (route.startsWith('GET ') && rest === '/versions') {
      return json(200, {
        versions: versions.map(({ id, savedAt, title }) => ({ id, savedAt, title })),
        versionsCount: versions.length,
      });
    }
    const one = /^\/versions\/(\d+)(\/restore)?$/.exec(rest);
    const version = one && versions.find((item) => item.id === Number(one[1]));
    if (!one || !version) return json(404, { errors: { version: ['not found'] } });
    if (call.method === 'GET' && !one[2]) return json(200, { version });
    if (call.method === 'POST' && one[2]) {
      if (answerRestore) return answerRestore();
      const { title, description, body, tagList } = version;
      const slug = title === article.title ? article.slug : 'geri-donen-baslik';
      article = { ...article, slug, title, description, body, tagList };
      slugs.push(slug);
      return json(200, { article });
    }
    return notFound();
  }

  if (call.method !== 'GET') return notFound();
  if (rest === '') return json(200, { article });
  if (rest === '/comments') return json(200, { comments: [] });
  if (rest === '/next') return json(200, { article: null });
  return notFound();
}

beforeEach(() => {
  calls = [];
  article = makeArticle();
  slugs = [article.slug];
  versions = [newer, older];
  answerRestore = null;
  listed = [];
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
const versionsPath = () => `/article/${article.slug}/versions`;

async function find<T extends Element = HTMLElement>(selector: string): Promise<T> {
  return waitFor(
    () => {
      const element = document.querySelector<T>(selector);
      expect(element, selector).not.toBeNull();
      return element!;
    },
    { timeout: 3000 },
  );
}

async function findItems(count: number) {
  return waitFor(
    () => {
      const items = document.querySelectorAll<HTMLElement>('.version-list .version-item');
      expect(items).toHaveLength(count);
      return Array.from(items);
    },
    { timeout: 3000 },
  );
}

// Öğenin kendisi ya da içindeki buton veya link tıklanır.
const clickItem = (item: HTMLElement) =>
  fireEvent.click(item.querySelector<HTMLElement>('button, a') ?? item);

async function openVersion(version: Version) {
  const items = await findItems(versions.length);
  clickItem(items[versions.indexOf(version)]);
  return waitFor(
    () => {
      const content = document.querySelector<HTMLElement>('.version-content');
      expect(content?.textContent).toContain(version.description);
      return content!;
    },
    { timeout: 3000 },
  );
}

const restoreButton = () => screen.findByRole('button', { name: 'Bu Sürüme Dön' });

const restoreCalls = () =>
  calls.filter((call) => call.method === 'POST' && call.path.endsWith('/restore'));

const errorMessages = () =>
  Array.from(document.querySelectorAll('.error-messages li')).map((li) => li.textContent?.trim());

async function chooseFromMenu() {
  await openApp(`/article/${article.slug}`);
  const toggle = await screen.findByRole('button', { name: 'Diğer işlemler' }, { timeout: 3000 });
  fireEvent.click(toggle);
  const menu = await find('.article-menu');
  fireEvent.click(within(menu).getByText('Eski Sürümler'));
}

// --- 2.1: menü öğesi ---

test.each([
  { name: 'a published article', draft: false },
  { name: 'a draft', draft: true },
])(
  '[add-article-versions#2.1] Eski Sürümler in the menu of $name opens the versions page',
  async ({ draft }) => {
    article.draft = draft;

    await chooseFromMenu();

    await waitFor(() => expect(address()).toBe(versionsPath()));
    await findItems(2);
  },
);

// --- 2.2: liste, boş durum, sürüm görünümü, yönlendirmeler ---

test('[add-article-versions#2.2] the list shows date, time and title of each version, newest first', async () => {
  await openApp(versionsPath());

  const items = await findItems(2);

  [newer, older].forEach((version, index) => {
    expect(items[index].textContent).toContain(version.title);
    const time = items[index].querySelector('time')!;
    expect(time).not.toBeNull();
    expect(time.getAttribute('datetime')).toBe(version.savedAt);
    const date = new Date(version.savedAt);
    const clock = [date.getHours(), date.getMinutes()]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
    expect(time.textContent).toContain(String(date.getFullYear()));
    expect(time.textContent).toContain(clock);
  });
  const requests = calls.filter((call) => call.path.includes('/versions'));
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) expect(request.authorization).toBe(`Token ${jake.token}`);
});

test('[add-article-versions#2.2] an article without versions shows the empty message', async () => {
  article.draft = true;
  versions = [];

  await openApp(versionsPath());

  expect(
    await screen.findByText('Henüz eski sürüm yok', {}, { timeout: 3000 }),
  ).toBeTruthy();
  expect(document.querySelectorAll('.version-item')).toHaveLength(0);
});

test('[add-article-versions#2.2] an opened version shows its title, description, tags and rendered body', async () => {
  await openApp(versionsPath());

  const content = await openVersion(older);

  expect(content.textContent).toContain(older.title);
  expect(content.textContent).toContain('ilk-etiket');
  expect(within(content).getByRole('heading', { level: 2, name: 'Ara başlık' })).toBeTruthy();
  expect(address()).toBe(versionsPath());
});

test('[add-article-versions#2.2] the body of a version follows the safety rules of the article page', async () => {
  await openApp(versionsPath());

  const content = await openVersion(older);

  expect(content.textContent).toContain('<b>ham</b>');
  expect(content.querySelector('b')).toBeNull();
  expect(content.textContent).toContain('tehlikeli');
  expect(content.querySelector('a[href^="javascript:"]')).toBeNull();
  expect(content.querySelector('a[href="https://example.com/"]')).not.toBeNull();
});

test('[add-article-versions#2.2] choosing another version replaces the shown one', async () => {
  await openApp(versionsPath());
  await openVersion(older);

  const content = await openVersion(newer);

  expect(content.textContent).toContain('Silinen paragraf.');
  expect(content.textContent).not.toContain(older.description);
});

test('[add-article-versions#2.2] another user is sent from the versions page to the article', async () => {
  localStorage.setItem('jwtToken', anna.token);

  await openApp(versionsPath());

  await waitFor(() => expect(address()).toBe(`/article/${article.slug}`), { timeout: 3000 });
  expect(document.querySelector('.version-list')).toBeNull();
});

test.each([
  { name: 'a visitor without a token', token: null },
  { name: 'a visitor with a rejected token', token: 'eski.payload.signature' },
])('[add-article-versions#2.2] $name is sent from the versions page to /login', async ({ token }) => {
  localStorage.clear();
  if (token) localStorage.setItem('jwtToken', token);

  await openApp(versionsPath());

  await waitFor(() => expect(address()).toBe('/login'), { timeout: 3000 });
});

// --- 2.3: geri dönme ---

test('[add-article-versions#2.3] Bu Sürüme Dön restores and opens the article with the restored text', async () => {
  await openApp(versionsPath());
  await openVersion(newer);
  const path = `/api/articles/${article.slug}/versions/${newer.id}/restore`;

  fireEvent.click(await restoreButton());

  await waitFor(() => expect(address()).toBe('/article/geri-donen-baslik'), { timeout: 3000 });
  await waitFor(
    () =>
      expect(document.querySelector('.article-content')?.textContent).toContain('Silinen paragraf.'),
    { timeout: 3000 },
  );
  expect(restoreCalls()).toEqual([
    { method: 'POST', path, authorization: `Token ${jake.token}` },
  ]);
});

test('[add-article-versions#2.3] restoring a version with the same title opens the same address', async () => {
  versions = [{ ...newer, title: article.title }, older];
  const slug = article.slug;
  await openApp(versionsPath());
  await openVersion(versions[0]);

  fireEvent.click(await restoreButton());

  await waitFor(() => expect(address()).toBe(`/article/${slug}`), { timeout: 3000 });
});

test.each([
  { name: 'the article was deleted', answer: notFound },
  {
    name: 'the API answers 500',
    answer: () => new Response('Internal Server Error', { status: 500 }),
  },
  {
    name: 'the network fails',
    answer: (): Response => {
      throw new TypeError('Failed to fetch');
    },
  },
])(
  '[add-article-versions#2.3] the page stays and shows İstek tamamlanamadı when $name',
  async ({ answer }) => {
    answerRestore = answer;
    await openApp(versionsPath());
    await openVersion(newer);

    fireEvent.click(await restoreButton());

    await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
    await settle();
    expect(address()).toBe(versionsPath());
    expect(restoreCalls()).toHaveLength(1);
  },
);

// --- 2.4: telefon, koyu tema, kâğıt zemin ---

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

test.each(themes)(
  '[add-article-versions#2.4] the list, the version and the button are readable ($name)',
  async (theme) => {
    await openApp(versionsPath());
    await openVersion(older);
    const button = await restoreButton();
    applyTheme(theme);

    expectReadable(document.querySelector('.version-list')!);
    expectReadable(document.querySelector('.version-content')!);
    expectReadable(button);
  },
);

test.each(themes)(
  '[add-article-versions#2.4] the empty message is readable ($name)',
  async (theme) => {
    versions = [];
    await openApp(versionsPath());
    const message = await screen.findByText('Henüz eski sürüm yok', {}, { timeout: 3000 });
    applyTheme(theme);

    expectReadable(message);
  },
);

// Uzun ve boşluksuz sözcük satıra bölünür.
function wraps(element: Element) {
  const styles = computedStyles(360);
  for (let node: Element | null = element; node; node = node.parentElement) {
    const wrap = styles.value(node, 'overflow-wrap') ?? styles.value(node, 'word-wrap');
    if (wrap === 'anywhere' || wrap === 'break-word') return true;
    if (/break-all|break-word/.test(styles.value(node, 'word-break') ?? '')) return true;
  }
  return false;
}

const deepest = (root: Element, text: string) =>
  [root, ...root.querySelectorAll('*')].reverse().find((item) => item.textContent?.includes(text))!;

test('[add-article-versions#2.4] long words wrap in the list and in the version on a phone', async () => {
  const word = 'a'.repeat(200);
  const long = { ...older, title: `b${word}`, description: `c${word}`, body: word };
  versions = [long];
  await openApp(versionsPath());

  const content = await openVersion(long);

  const list = document.querySelector('.version-list')!;
  for (const [root, text] of [
    [list, long.title],
    [content, long.title],
    [content, long.description],
  ] as const) {
    expect(wraps(deepest(root, text)), text.slice(0, 10)).toBe(true);
  }
  const paragraph = Array.from(content.querySelectorAll('p')).find(
    (item) => item.textContent === word,
  )!;
  expect(wraps(paragraph)).toBe(true);
});

test('[add-article-versions#2.4] code, tables and images of a version do not widen a phone page', async () => {
  const wide = {
    ...older,
    body: [
      '```',
      'x'.repeat(200),
      '```',
      '',
      '| a | b |',
      '| - | - |',
      '| 1 | 2 |',
      '',
      '![resim](https://example.com/genis.png)',
    ].join('\n'),
  };
  versions = [wide];
  await openApp(versionsPath());

  const content = await openVersion(wide);

  const styles = computedStyles(360);
  const scrolls = (element: Element) =>
    /auto|scroll/.test(
      styles.value(element, 'overflow-x') ?? styles.value(element, 'overflow') ?? '',
    );
  const pre = content.querySelector('pre')!;
  expect(scrolls(pre) || styles.value(pre, 'white-space') === 'pre-wrap').toBe(true);

  let box: Element | null = content.querySelector('table');
  while (box && box !== content && !scrolls(box)) box = box.parentElement;
  expect(box !== null && scrolls(box)).toBe(true);

  expect(styles.value(content.querySelector('img')!, 'max-width')).toBe('100%');
});

// --- fix-version-restore-button-row: dönüş butonu etiketlerden ayrı satırda ---

// Öğeyi kendi satırına koyan `display` değerleri.
const ownRow = ['block', 'flow-root', 'flex', 'grid'];

test.each([1280, 360])(
  '[fix-version-restore-button-row#1.1] Bu Sürüme Dön is on a row below the tags, at least 8px apart (%ipx)',
  async (width) => {
    await openApp(versionsPath());
    const content = await openVersion(newer);
    const button = await restoreButton();

    const list = content.querySelector('ul.tag-list')!;
    const styles = computedStyles(width);
    expect(list.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ownRow).toContain(styles.value(list, 'display'));

    const lastTag = list.querySelector('li:last-child')!;
    const gap =
      styles.length(lastTag, 'margin-bottom') +
      styles.length(list, 'padding-bottom') +
      styles.length(list, 'margin-bottom') +
      styles.length(button, 'margin-top');
    expect(gap).toBeGreaterThanOrEqual(8);
  },
);

test('[fix-version-restore-button-row#1.2] only the tag list of a version gets its own row and bottom space', async () => {
  await openApp(versionsPath());
  const content = await openVersion(newer);

  const versionList = content.querySelector('ul.tag-list')!;
  const styles = computedStyles(1024);
  expect(styles.value(versionList, 'display')).toBe('block');
  expect(
    styles.length(versionList, 'margin-bottom') + styles.length(versionList, 'padding-bottom'),
  ).toBeGreaterThan(0);

  // Makale sayfasındaki etiket listesi eskisi gibi kalır.
  cleanup();
  await openApp(`/article/${article.slug}`);
  const articleList = await find('.article-page ul.tag-list');
  const articleStyles = computedStyles(1024);
  expect(articleStyles.value(articleList, 'display')).toBe('inline-block');
  expect(articleStyles.length(articleList, 'margin-bottom')).toBe(0);
  expect(articleStyles.length(articleList, 'padding-bottom')).toBe(0);

  // Ana sayfadaki etiket listesi de eskisi gibi kalır.
  cleanup();
  localStorage.clear();
  listed = [article];
  await openApp('/');
  const homeList = await find('.article-preview ul.tag-list');
  const homeStyles = computedStyles(1024);
  expect(homeStyles.value(homeList, 'display')).toBe('inline-block');
  expect(homeStyles.length(homeList, 'margin-bottom')).toBe(0);
  expect(homeStyles.length(homeList, 'padding-bottom')).toBe(0);
});
