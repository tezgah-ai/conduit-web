// add-discussed-articles unit test'leri. API fonksiyonu `fetchDiscussedArticles(token)` ile, ekran
// ise <App /> (router içinde), fetch ve localStorage üzerinden sınanır. Stil, public/styles.css'in
// DOM'a uygulanmasıyla (./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { contrast, styleOf } from './styles-cascade';

const PATH = '/api/discussed-articles';
const HEADING = 'Bu Hafta Konuşulanlar';
const TOKEN = 'jwt-ali';
const LONG_TITLE = 'u'.repeat(100);

const article = (slug: string, title: string, commentsCount: number, extra = {}) => ({
  slug,
  title,
  description: 'Açıklama',
  tagList: ['dragons'],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  contentWarning: null,
  author: { username: 'jane', bio: null, image: null, following: false },
  commentsCount,
  ...extra,
});

// Sıra bilerek ne alfabetik ne de sayıya göre: ekran API'nin sırasını korumalıdır.
const DISCUSSED = [
  article('orta-yazi', 'Orta yazı', 4),
  article('zor-yazi', 'Zor yazı', 12, { contentWarning: 'şiddet' }),
  article('az-yazi', 'Az yazı', 1),
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let discussed: () => Promise<Response>;
let requests: { path: string; authorization: string | null }[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
  requests.push({ path: url.pathname, authorization: headers.get('Authorization') });
  if (url.pathname === PATH) return discussed();
  const list = { articles: [article('liste-yazisi', 'Liste yazısı', 0)], articlesCount: 1 };
  const bodies: Record<string, unknown> = {
    '/api/version': { version: '0.1.0' },
    '/api/articles': list,
    '/api/articles/feed': list,
    '/api/tags': { tags: ['dragons'] },
    '/api/user': {
      user: {
        username: 'ali',
        email: 'ali@example.com',
        bio: null,
        image: null,
        token: TOKEN,
        hideCovers: false,
        notificationPreferences: {},
      },
    },
  };
  const body = bodies[url.pathname];
  return body ? json(200, body) : json(404, { errors: { resource: ['not found'] } });
}

const answer = (articles: unknown[]) => async () => json(200, { articles });

const discussedRequests = () => requests.filter((request) => request.path === PATH);

beforeEach(() => {
  discussed = answer(DISCUSSED);
  requests = [];
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function open(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const sectionOrNull = () => document.querySelector<HTMLElement>('.discussed-articles');

async function section(): Promise<HTMLElement> {
  return waitFor(() => {
    const found = sectionOrNull();
    expect(found, '.discussed-articles alanı').not.toBeNull();
    return found!;
  });
}

const titleLinks = (area: Element) =>
  Array.from(area.querySelectorAll<HTMLAnchorElement>('a[href^="/article/"]'));

// Linki taşıyan, başka yazının linkini içermeyen en dıştaki öğe.
function itemOf(link: Element, area: Element): Element {
  let item = link;
  while (item.parentElement !== area && titleLinks(item.parentElement!).length === 1) {
    item = item.parentElement!;
  }
  return item;
}

// Liste, etiketler ve bekleyen cevaplar ekrana yansıdıktan sonra devam eder.
async function settled() {
  await waitFor(() => {
    expect(discussedRequests().length).toBeGreaterThan(0);
    expect(document.querySelector('.article-preview')).not.toBeNull();
    expect(document.querySelector('.sidebar a')).not.toBeNull();
  });
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
}

// 2.1: API fonksiyonu

async function load(token: string | null) {
  vi.resetModules();
  const { fetchDiscussedArticles } = await import('../src/api');
  return fetchDiscussedArticles(token);
}

test('[add-discussed-articles#2.1] the request carries the token and returns the articles in the API order', async () => {
  const result = await load(TOKEN);

  expect(discussedRequests()).toEqual([{ path: PATH, authorization: `Token ${TOKEN}` }]);
  expect(result).toEqual(DISCUSSED);
});

test('[add-discussed-articles#2.1] a visitor request has no Authorization header', async () => {
  const result = await load(null);

  expect(discussedRequests()).toEqual([{ path: PATH, authorization: null }]);
  expect(result).toEqual(DISCUSSED);
});

describe('[add-discussed-articles#2.1] a failed or malformed response is an empty list', () => {
  test.each<[string, () => Promise<Response>]>([
    ['500', async () => json(500, { errors: { server: ['error'] } })],
    ['500 with an articles body', async () => json(500, { articles: DISCUSSED })],
    ['a network error', async () => Promise.reject(new TypeError('network'))],
    ['a body that is not JSON', async () => new Response('<html>', { status: 200 })],
    ['a body without articles', async () => json(200, {})],
    ['articles that is not an array', async () => json(200, { articles: 'x' })],
    ['a null body', async () => json(200, null)],
  ])('%s', async (_name, response) => {
    discussed = response;

    expect(await load(null)).toEqual([]);
  });
});

// 2.2: bölümün içeriği

test('[add-discussed-articles#2.2] the section has the heading, title links to the articles and "N yorum" for each', async () => {
  await open('/');
  const area = await section();

  expect(within(area).getByText(HEADING)).toBeTruthy();
  const links = titleLinks(area);
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/article/orta-yazi',
    '/article/zor-yazi',
    '/article/az-yazi',
  ]);
  links.forEach((link, index) => {
    const { title, commentsCount } = DISCUSSED[index];
    expect(link.textContent?.trim()).toBe(title);
    expect(itemOf(link, area).textContent).toMatch(
      new RegExp(`(^|\\D)${commentsCount} yorum`),
    );
  });
});

test('[add-discussed-articles#2.2] only the article with a content warning shows the warning label', async () => {
  await open('/');
  const area = await section();
  const [plainItem, warnedItem, lastItem] = titleLinks(area).map((link) => itemOf(link, area));

  expect(warnedItem.querySelector('.content-warning-label')?.textContent).toBe(
    'İçerik uyarısı: şiddet',
  );
  expect(plainItem.querySelector('.content-warning-label')).toBeNull();
  expect(lastItem.querySelector('.content-warning-label')).toBeNull();
});

test('[add-discussed-articles#2.2] the section does not use the article-preview class', async () => {
  await open('/');
  const area = await section();

  expect(area.querySelector('.article-preview')).toBeNull();
  expect(area.closest('.article-preview')).toBeNull();
});

// 2.3: yerleşim

test('[add-discussed-articles#2.3] the section is in the sidebar below the popular tags', async () => {
  await open('/');
  const area = await section();
  const tag = await waitFor(() => {
    const found = document.querySelector('.sidebar a[href="/tag/dragons"]');
    expect(found).not.toBeNull();
    return found!;
  });

  expect(area.closest('.sidebar')).not.toBeNull();
  expect(tag.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test.each(['/?feed=following', '/?feed=popular'])(
  '[add-discussed-articles#2.3] a signed in user sees the section on %s, requested with the token',
  async (path) => {
    localStorage.setItem('jwtToken', TOKEN);
    await open(path);
    const area = await section();

    expect(area.closest('.sidebar')).not.toBeNull();
    expect(titleLinks(area)).toHaveLength(DISCUSSED.length);
    expect(discussedRequests()[0].authorization).toBe(`Token ${TOKEN}`);
  },
);

// 2.4: stil

test.each(['light', 'dark'])(
  '[add-discussed-articles#2.4] the texts of the section are readable in the %s theme',
  async (theme) => {
    localStorage.setItem('theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    await open('/');
    const area = await section();

    const texts = Array.from(area.querySelectorAll('*')).filter((element) =>
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      ),
    );
    expect(texts.length).toBeGreaterThan(0);
    for (const element of texts) {
      for (const width of [360, 1280]) {
        expect(
          contrast(element, width),
          `"${element.textContent}", ${width} px`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);

test('[add-discussed-articles#2.4] a long title without spaces wraps or is cut at 360 px', async () => {
  discussed = answer([article('uzun', LONG_TITLE, 3, { contentWarning: 'şiddet' })]);
  await open('/');
  const area = await section();
  const [link] = titleLinks(area);
  const value = (element: Element, property: string) =>
    styleOf(element, property, { width: 360 }) ?? '';

  const wraps =
    !/^(nowrap|pre)$/.test(value(link, 'white-space')) &&
    (/^(anywhere|break-word)$/.test(value(link, 'overflow-wrap')) ||
      /^(break-all|break-word)$/.test(value(link, 'word-break')));
  let cut = false;
  for (let node: Element | null = link; node && area.contains(node); node = node.parentElement) {
    if (/^(hidden|clip|auto)$/.test(value(node, 'overflow-x'))) cut = true;
  }
  expect(wraps || cut).toBe(true);
});

// 2.5: boş liste, hata cevabı ve etiket sayfası

test.each<[string, () => Promise<Response>]>([
  ['the list is empty', answer([])],
  ['the request fails with 500', async () => json(500, { errors: { server: ['error'] } })],
])(
  '[add-discussed-articles#2.5] nothing is drawn when %s and the rest of the home page stays',
  async (_name, response) => {
    discussed = response;
    await open('/');
    await settled();

    expect(sectionOrNull()).toBeNull();
    expect(document.body.textContent).not.toContain(HEADING);
    expect(document.querySelector('.sidebar')?.textContent).toContain('Popüler Etiketler');
    expect(document.querySelector('.article-preview')).not.toBeNull();
  },
);

test('[add-discussed-articles#2.5] the tag page neither requests nor shows the section', async () => {
  await open('/tag/dragons');
  await waitFor(() => {
    expect(document.querySelector('.article-preview')).not.toBeNull();
    expect(document.querySelector('.sidebar a')).not.toBeNull();
  });
  expect(discussedRequests()).toHaveLength(0);
  expect(sectionOrNull()).toBeNull();

  const tab = Array.from(document.querySelectorAll<HTMLAnchorElement>('.feed-toggle a')).find(
    (link) => link.textContent === 'Genel Akış',
  )!;
  fireEvent.click(tab);
  await section();
  const count = discussedRequests().length;

  fireEvent.click(document.querySelector('.sidebar a[href="/tag/dragons"]')!);
  await waitFor(() => expect(sectionOrNull()).toBeNull());
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  expect(sectionOrNull()).toBeNull();
  expect(discussedRequests()).toHaveLength(count);
});
