// fix-article-error-visibility unit test'leri. Uygulamaya <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. jsdom kaydırma ve yazdırma yapmadığı için
// görünüm alanına getirme kaydırma/odak çağrılarından, `print` medyası da stil dosyasının sayfanın
// öğelerine `print` olarak uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 3,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  readingProgress: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const FAILED = 'İstek tamamlanamadı';
const articlePath = `/api/articles/${dragon.slug}`;

type Handler = () => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => json(500, {});

let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [] }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

async function renderApp(path: string) {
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

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function find(name: string) {
  await waitFor(() => expect(button(name)).not.toBeNull());
  return button(name)!;
}

async function openArticleAsReader() {
  signedIn();
  await renderApp(`/article/${dragon.slug}`);
  await find('Takip et: jake');
}

const errorList = () => document.querySelector<HTMLElement>('ul.error-messages');

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

// Liste, kaydırılarak ya da odaklanarak (tarayıcı odaklanan öğeye kaydırır) gösterilebilir.
function watchScrolling() {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

  return {
    reset() {
      scrolled.length = 0;
      scrollTo.mockClear();
      scrollBy.mockClear();
    },
    revealed(list: Element) {
      return (
        scrolled.some((element) => element.contains(list) || list.contains(element)) ||
        scrollTo.mock.calls.length > 0 ||
        scrollBy.mock.calls.length > 0 ||
        list.contains(document.activeElement) ||
        document.activeElement?.firstElementChild === list
      );
    },
    untouched() {
      return (
        scrolled.length === 0 &&
        scrollTo.mock.calls.length === 0 &&
        scrollBy.mock.calls.length === 0 &&
        !errorList()?.contains(document.activeElement)
      );
    },
  };
}

// Tarayıcı gibi: tıklanan buton odağı alır.
function press(element: HTMLButtonElement) {
  element.focus();
  fireEvent.click(element);
}

async function expectRevealedError(scrolling: ReturnType<typeof watchScrolling>) {
  await waitFor(() => {
    const list = errorList();
    expect(list?.textContent).toContain(FAILED);
    expect(scrolling.revealed(list!)).toBe(true);
  });
}

const actions = [
  { name: 'Favorilere Ekle (3)', route: `POST ${articlePath}/favorite` },
  { name: 'Sonra Oku', route: `POST ${articlePath}/read-later` },
];

// --- 1.1: hata listesi görünüm alanına gelir ---

test.each(actions)(
  '[fix-article-error-visibility#1.1] a failed $name brings the error list into view',
  async ({ name, route }) => {
    on(route, serverError);
    const scrolling = watchScrolling();
    await openArticleAsReader();
    scrolling.reset();

    press(button(name)!);

    await expectRevealedError(scrolling);
  },
);

test.each(actions)(
  '[fix-article-error-visibility#1.1] the same $name error brings the list into view again',
  async ({ name, route }) => {
    on(route, serverError);
    const scrolling = watchScrolling();
    await openArticleAsReader();
    press(button(name)!);
    await expectRevealedError(scrolling);
    await waitFor(() => expect(button(name)!.disabled).toBe(false));
    await settle();
    scrolling.reset();

    press(button(name)!);

    await expectRevealedError(scrolling);
  },
);

// --- 1.2: başarılı istek kaydırmaz, sonradan gelen başka hatayı da kaydırtmaz ---

test.each([
  {
    ...actions[0],
    done: 'Favorilerden Çıkar (4)',
    article: { ...dragon, favorited: true, favoritesCount: 4 },
  },
  {
    ...actions[1],
    done: 'Okuma Listesinden Çıkar',
    article: { ...dragon, readLater: true },
  },
])(
  '[fix-article-error-visibility#1.2] after a successful $name neither it nor a later follow error scrolls',
  async ({ name, route, done, article }) => {
    on(route, () => json(200, { article }));
    on('POST /api/profiles/jake/follow', serverError);
    const scrolling = watchScrolling();
    await openArticleAsReader();
    scrolling.reset();

    press(button(name)!);
    await find(done);
    await settle();
    expect(scrolling.untouched()).toBe(true);

    press(button('Takip et: jake')!);
    await waitFor(() => expect(errorList()?.textContent).toContain(FAILED));
    await settle();

    expect(scrolling.untouched()).toBe(true);
  },
);

// --- 1.3 ve 1.4: hata ve bulunamadı mesajı kâğıtta ---

// A4 kâğıdın CSS px genişliği.
const PAPER_WIDTH = 794;

type Styles = ReturnType<typeof computedStyles>;

// `display` atalardan birinde `none` ise ya da geçerli `visibility` gizliyse öğe görünmez.
function shown(styles: Styles, element: Element): boolean {
  let visibility: string | undefined;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const display = styles.value(node, 'display');
    if (display === 'none') return false;
    if (node.hasAttribute('hidden') && display === undefined) return false;
    visibility ??= styles.value(node, 'visibility');
  }
  return visibility !== 'hidden' && visibility !== 'collapse';
}

async function openAndFind(path: string, text: string) {
  await renderApp(path);
  const message = await screen.findByText(text);
  await waitFor(() =>
    expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0'),
  );
  return message;
}

test('[fix-article-error-visibility#1.3] the load error is printed without the menu and footer', async () => {
  on(`GET ${articlePath}`, serverError);
  const message = await openAndFind(`/article/${dragon.slug}`, FAILED);

  const print = computedStyles(PAPER_WIDTH, 'print');

  expect(shown(print, message)).toBe(true);
  expect(shown(print, document.querySelector('.navbar')!)).toBe(false);
  expect(shown(print, document.querySelector('footer')!)).toBe(false);
});

test('[fix-article-error-visibility#1.4] the not found message of a missing article is printed', async () => {
  const message = await openAndFind('/article/no-such-article', 'Sayfa bulunamadı');

  expect(shown(computedStyles(PAPER_WIDTH, 'print'), message)).toBe(true);
});
