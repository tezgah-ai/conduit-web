// add-next-article unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage
// ve pencerenin kaydırma API'si üzerinden erişir. Tarayıcıda geri dönme de sınansın diye
// BrowserRouter kullanılır. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, rgb } from './css-cascade';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const makeArticle = (slug: string, title: string, description: string, username: string) => ({
  slug,
  title,
  description,
  body: `${title} metni`,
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
  author: { username, bio: null, image: null, following: false },
});

type Article = ReturnType<typeof makeArticle>;

const first = makeArticle('first-story', 'First story', 'About the first', 'nora');
const second = makeArticle('second-story', 'Second story', 'About the second', 'alice');
const third = makeArticle('third-story', 'Third story', 'About the third', 'bruno');
const fourth = makeArticle('fourth-story', 'Fourth story', 'About the fourth', 'jake');

// API'nin liste öğesi biçimi: `body` yoktur.
const preview = ({ body: _body, ...rest }: Article) => rest;

const comment = {
  id: 1,
  body: 'Great read, thank you',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  author: { username: 'carol', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// `/api/articles/<slug>/next` adresine giden bir istek.
type NextRequest = {
  slug: string;
  method: string;
  query: URLSearchParams;
  authorization: string | null;
};

let articles: Article[];
let user: User | null;
let nextRequests: NextRequest[];
// Testler sıradaki makale cevabını bununla değiştirir.
let answerNext: (slug: string) => Response;

// Her makalenin sıradaki yazısı; `first` için aday yoktur.
const nextOf = new Map([
  [fourth.slug, third],
  [third.slug, second],
  [second.slug, first],
]);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const authorization = new Headers(init?.headers ?? request?.headers).get('Authorization');

  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && user) return json(200, { user });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === '/api/articles') {
    return json(200, { articles: articles.map(preview), articlesCount: articles.length });
  }
  const match = /^\/api\/articles\/([^/]+)(\/next|\/comments)?$/.exec(url.pathname);
  const article = match && articles.find((item) => item.slug === match[1]);
  if (match && article) {
    if (match[2] === '/next') {
      nextRequests.push({ slug: article.slug, method, query: url.searchParams, authorization });
      return answerNext(article.slug);
    }
    if (match[2] === '/comments') return json(200, { comments: [comment] });
    return json(200, { article });
  }
  return json(404, { errors: { article: ['not found'] } });
}

// jsdom sayfayı kaydırmaz: kaydırma konumu burada tutulur.
let scrollPosition = 0;

function fakeScrolling() {
  const move = (x?: number | ScrollToOptions, y?: number) => {
    const top = typeof x === 'object' ? x.top : y;
    if (top !== undefined) scrollPosition = top;
  };
  vi.stubGlobal('scrollTo', move);
  vi.stubGlobal('scroll', move);
  vi.stubGlobal('scrollBy', (x?: number | ScrollToOptions, y?: number) => {
    scrollPosition = Math.max(0, scrollPosition + ((typeof x === 'object' ? x.top : y) ?? 0));
  });
  for (const name of ['scrollY', 'pageYOffset']) {
    Object.defineProperty(window, name, { configurable: true, get: () => scrollPosition });
  }
  for (const element of [document.documentElement, document.body]) {
    Object.defineProperty(element, 'scrollTop', {
      configurable: true,
      get: () => scrollPosition,
      set: (top: number) => {
        scrollPosition = top;
      },
    });
  }
  Object.defineProperty(document, 'scrollingElement', {
    configurable: true,
    get: () => document.documentElement,
  });
}

beforeEach(() => {
  articles = [fourth, third, second, first];
  user = null;
  nextRequests = [];
  answerNext = (slug) => {
    const next = nextOf.get(slug);
    return json(200, { article: next ? preview(next) : null });
  };
  localStorage.clear();
  scrollPosition = 0;
  fakeScrolling();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  // Tema ve zemin seçimi <html> attribute'larında kalır; sonraki teste taşınmasın.
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(document.documentElement, 'scrollTop');
  Reflect.deleteProperty(document.body, 'scrollTop');
  Reflect.deleteProperty(document, 'scrollingElement');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(account: User) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

async function openPath(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

const bannerTitle = () => document.querySelector('.article-page .banner h1')?.textContent;
const section = () => document.querySelector<HTMLElement>('.next-article');

async function onArticlePage(article: Article) {
  await waitFor(() => expect(bannerTitle()).toBe(article.title));
  expect(window.location.pathname).toBe(`/article/${article.slug}`);
}

async function openArticle(article: Article) {
  await openPath(`/article/${article.slug}`);
  await onArticlePage(article);
  // Oturumlu kullanıcıda oturumun da yüklenmesini bekler.
  if (user) {
    const profile = `.navbar a[href="/profile/${user.username}"]`;
    await waitFor(() => expect(document.querySelector(profile)).not.toBeNull());
  }
}

// Bölümde verilen makalenin başlık bağlantısı görünene kadar bekler.
async function sectionShowing(article: Article) {
  await waitFor(() => {
    const link = section()?.querySelector(`a[href="/article/${article.slug}"]`);
    expect(link?.textContent).toContain(article.title);
  });
  return section()!;
}

async function followNext(article: Article) {
  const shown = await sectionShowing(article);
  fireEvent.click(within(shown).getByText(article.title));
  await onArticlePage(article);
}

// Bekleyen istekleri ve state güncellemelerini işler; bir şeyin olmadığını sınamadan önce.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const requestsFor = (article: Article) =>
  nextRequests.filter((request) => request.slug === article.slug);

// Sayfanın bu açılışında gönderilen `previous` değerleri.
async function previousSentFor(article: Article) {
  await waitFor(() => expect(requestsFor(article).length).toBeGreaterThan(0));
  await settle();
  return [...new Set(requestsFor(article).map((request) => request.query.get('previous')))];
}

const comesBefore = (earlier: Node, later: Node) =>
  Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

async function commentElement() {
  const find = () =>
    Array.from(document.querySelectorAll('.card-text')).find(
      (element) => element.textContent === comment.body,
    );
  await waitFor(() => expect(find()).toBeDefined());
  return find()!;
}

// 2.1: makale sayfasındaki bölüm

test('[add-next-article#2.1] a visitor sees the next article between the tags and the comments', async () => {
  await openArticle(third);

  const shown = await sectionShowing(second);
  const commentText = await commentElement();

  expect(shown.textContent).toContain('Sıradaki yazı');
  expect(shown.textContent).toContain(second.description);
  expect(shown.textContent).toContain(second.author.username);
  const tags = document.querySelector('.article-page ul.tag-list')!;
  expect(comesBefore(tags, shown)).toBe(true);
  expect(comesBefore(shown, commentText)).toBe(true);
  expect(shown.contains(tags)).toBe(false);
  expect(shown.contains(commentText)).toBe(false);
  for (const request of requestsFor(third)) {
    expect(request.method).toBe('GET');
    expect(request.authorization).toBeNull();
  }
});

test('[add-next-article#2.1] a signed in reader asks for the next article with the token', async () => {
  signedIn(anna);
  await openArticle(third);

  await sectionShowing(second);
  await settle();

  expect(requestsFor(third).length).toBeGreaterThan(0);
  for (const request of requestsFor(third)) {
    expect(request.authorization).toBe(`Token ${anna.token}`);
  }
});

test('[add-next-article#2.1] a draft page has no next article section', async () => {
  // Önce yayımlanmış makalede bölümün göründüğünü doğrularız.
  signedIn({ ...anna, username: third.author.username });
  await openArticle(third);
  await sectionShowing(second);

  cleanup();
  articles = [{ ...third, draft: true }, second, first];
  await openArticle(third);
  await settle();

  expect(section()).toBeNull();
  expect(document.body.textContent).not.toContain('Sıradaki yazı');
});

// 2.2: sıradaki makaleye geçiş

test('[add-next-article#2.2] following the title opens the next article at the top', async () => {
  await openArticle(fourth);
  await sectionShowing(third);
  scrollPosition = 800;

  await followNext(third);

  await waitFor(() => expect(window.scrollY).toBe(0));
});

test('[add-next-article#2.2] the opened page sends the left article as previous', async () => {
  await openArticle(fourth);

  await followNext(third);

  expect(await previousSentFor(third)).toEqual([fourth.slug]);
  await sectionShowing(second);

  await followNext(second);

  expect(await previousSentFor(second)).toEqual([third.slug]);
  await sectionShowing(first);
});

// 2.3: bölümün görünmediği durumlar

test.each([
  ['the article is null', () => json(200, { article: null })],
  [
    'the network fails',
    (): Response => {
      throw new TypeError('Failed to fetch');
    },
  ],
  ['the API answers 500', () => new Response('Internal Server Error', { status: 500 })],
  ['the API answers 404', () => json(404, { errors: { article: ['not found'] } })],
  ['the body has no article', () => json(200, {})],
  ['the body is not JSON', () => new Response('<html></html>', { status: 200 })],
])('[add-next-article#2.3] the page works without the section when %s', async (_case, answer) => {
  answerNext = answer;
  await openArticle(third);

  await waitFor(() => expect(requestsFor(third).length).toBeGreaterThan(0));
  await commentElement();
  await settle();

  expect(section()).toBeNull();
  expect(document.body.textContent).not.toContain('Sıradaki yazı');
  expect(bannerTitle()).toBe(third.title);
  expect(document.querySelector('.article-content')?.textContent).toContain(third.body);
  expect(document.querySelector('.article-page ul.tag-list')?.textContent).toContain('dragons');
  expect(document.querySelector('.error-messages')).toBeNull();
  expect(document.body.textContent).not.toContain('İstek tamamlanamadı');
});

// 2.5: kâğıt zemin

// `root` içinde verilen metni taşıyan en içteki öğe.
function textElement(root: Element, text: string) {
  const found = [root, ...root.querySelectorAll('*')]
    .reverse()
    .find((element) => element.textContent?.includes(text));
  expect(found, text).toBeDefined();
  return found!;
}

test('[add-next-article#2.5] on paper the section is not white and its texts are readable', async () => {
  await openArticle(third);
  await sectionShowing(second);
  fireEvent.click(screen.getByRole('button', { name: 'Okuma ayarları' }));

  const background = within(screen.getByRole('group', { name: 'Zemin' }));
  fireEvent.click(background.getByRole('button', { name: 'Kâğıt' }));

  // Kâğıt zemin uygulanmıştır.
  await waitFor(() =>
    expect(rgb(computedStyles().visibleBackground(document.body))).toBe('rgb(246, 239, 223)'),
  );
  const shown = await sectionShowing(second);
  const styles = computedStyles();
  const white = 'rgb(255, 255, 255)';
  expect(rgb(styles.visibleBackground(shown))).not.toBe(white);
  for (const text of [second.title, second.description, second.author.username]) {
    const element = textElement(shown, text);
    const behind = styles.visibleBackground(element);
    expect(rgb(behind), text).not.toBe(white);
    expect(contrast(styles.color(element), behind), text).toBeGreaterThanOrEqual(4.5);
  }
});

// 2.4: `previous` değerinin ne zaman gönderildiği

test('[add-next-article#2.4] an article opened directly sends no previous', async () => {
  await openArticle(third);

  expect(await previousSentFor(third)).toEqual([null]);
});

test('[add-next-article#2.4] an article opened from the list sends no previous', async () => {
  await openPath('/');
  const title = () =>
    Array.from(document.querySelectorAll('.article-preview h1')).find(
      (element) => element.textContent === third.title,
    );
  await waitFor(() => expect(title()).toBeDefined());

  fireEvent.click(title()!);
  await onArticlePage(third);

  expect(await previousSentFor(third)).toEqual([null]);
});

test('[add-next-article#2.4] going back uses the previous value of the first visit', async () => {
  await openArticle(fourth);
  await followNext(third);
  await sectionShowing(second);
  await followNext(second);
  await sectionShowing(first);

  nextRequests = [];
  act(() => window.history.back());
  await onArticlePage(third);

  expect(await previousSentFor(third)).toEqual([fourth.slug]);
  await sectionShowing(second);

  nextRequests = [];
  act(() => window.history.back());
  await onArticlePage(fourth);

  expect(await previousSentFor(fourth)).toEqual([null]);
  await sectionShowing(third);
});
