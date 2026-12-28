// add-reading-line unit test'leri. Uygulamaya <App /> (BrowserRouter içinde), fetch, window ve
// document olayları üzerinden erişir. jsdom yerleşim yapmadığı için `.article-content` konumu,
// ekran boyutu, kaydırma ve ResizeObserver taklit edilir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { computedStyles, rgb } from './css-cascade';

const article = (slug: string, title: string) => ({
  slug,
  title,
  description: 'Ever wonder how?',
  body: 'A long story.',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anah', bio: null, image: null, following: false },
});

const dragon = article('how-to-train-your-dragon', 'How to train your dragon');
const phoenix = article('how-to-feed-your-phoenix', 'How to feed your phoenix');
const egg = article('how-to-boil-an-egg', 'How to boil an egg');

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const path = url.pathname;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  for (const item of [dragon, phoenix, egg]) {
    if (path === `/api/articles/${item.slug}`) return json(200, { article: item });
    if (path === `/api/articles/${item.slug}/comments`) return json(200, { comments: [] });
  }
  return json(404, { errors: { article: ['not found'] } });
}

// Gövde sayfada 300 px aşağıda başlar; yüksekliği makaleye göre değişir.
const BODY_TOP = 300;
let heights: Record<string, number>;
let scrolled: number;

const title = () => document.querySelector('.banner h1')?.textContent ?? '';
const bodyHeight = (element: Element) =>
  element.matches('.article-content') ? (heights[title()] ?? 0) : 0;
const bodyTop = (element: Element) => (element.matches('.article-content') ? BODY_TOP : 0);

function setViewportHeight(height: number) {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: height,
  });
}

class FakeResizeObserver {
  static all = new Set<FakeResizeObserver>();
  targets = new Set<Element>();
  constructor(private callback: ResizeObserverCallback) {
    FakeResizeObserver.all.add(this);
  }
  observe(target: Element) {
    this.targets.add(target);
    // Tarayıcı gibi: gözlem başlayınca bir kez haber verir.
    queueMicrotask(() => {
      if (this.targets.has(target)) this.notify(target);
    });
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
  }
  notify(target: Element) {
    const contentRect = target.getBoundingClientRect();
    const size = [{ blockSize: contentRect.height, inlineSize: contentRect.width }];
    const entry = { target, contentRect, borderBoxSize: size, contentBoxSize: size };
    this.callback([entry as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

// Gövde yüksekliği değişir; gövdeyi (kendisini, içini ya da onu saran öğeyi) gözleyenler haber alır.
function resizeBody(height: number) {
  heights[title()] = height;
  const content = document.querySelector('.article-content')!;
  act(() => {
    for (const observer of FakeResizeObserver.all) {
      for (const target of observer.targets) {
        if (target.contains(content) || content.contains(target)) observer.notify(target);
      }
    }
  });
}

function scrollTo(position: number) {
  scrolled = position;
  act(() => {
    // Tarayıcıda sayfa kaydırması document'ta oluşur ve window'a yükselir.
    document.dispatchEvent(new Event('scroll', { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  heights = { [dragon.title]: 1700, [phoenix.title]: 2900, [egg.title]: 100 };
  scrolled = 0;
  setViewportHeight(800);
  for (const name of ['scrollY', 'pageYOffset']) {
    Object.defineProperty(window, name, { configurable: true, get: () => scrolled });
  }
  Object.defineProperty(document.documentElement, 'scrollTop', {
    configurable: true,
    get: () => scrolled,
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      return bodyTop(this);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return bodyHeight(this);
    },
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const height = bodyHeight(this);
    const top = this.matches('.article-content') ? BODY_TOP - scrolled : 0;
    return {
      x: 0,
      y: top,
      top,
      left: 0,
      right: 1024,
      bottom: top + height,
      width: 1024,
      height,
      toJSON: () => ({}),
    } as DOMRect;
  });
  FakeResizeObserver.all.clear();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
  Reflect.deleteProperty(document.documentElement, 'scrollTop');
  Reflect.deleteProperty(document.documentElement, 'clientHeight');
  document.documentElement.removeAttribute('data-theme');
  window.history.replaceState(null, '', '/');
});

function openApp(path: string) {
  window.history.replaceState(null, '', path);
  return render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

// Uygulama içi gezinme: sayfa yenilenmeden adres değişir.
function goTo(path: string) {
  act(() => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

async function openArticle(item = dragon) {
  const view = openApp(`/article/${item.slug}`);
  await screen.findByRole('heading', { level: 1, name: item.title });
  return view;
}

const line = () => document.querySelector('.reading-line');
const bar = () => screen.getByRole('progressbar', { name: 'Okuma ilerlemesi' });
const expectValue = (value: number) =>
  waitFor(() => expect(bar().getAttribute('aria-valuenow')).toBe(String(value)));
const expectNoLine = () => waitFor(() => expect(line()).toBeNull());

// 1.2: öğe

test('[add-reading-line#1.2] the article page has a named progressbar with a fill', async () => {
  await openArticle();

  await expectValue(0);
  expect(bar()).toBe(line());
  expect(bar().getAttribute('aria-valuemin')).toBe('0');
  expect(bar().getAttribute('aria-valuemax')).toBe('100');
  expect(bar().querySelector('.reading-line-fill')).not.toBeNull();
});

test('[add-reading-line#1.2] there is no line while the article is loading', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      String(input).includes(`/api/articles/${dragon.slug}`)
        ? new Promise<Response>(() => {})
        : fakeFetch(input),
    ),
  );
  openApp(`/article/${dragon.slug}`);
  await screen.findByText('API 0.1.0');

  expect(line()).toBeNull();

  // Aynı uygulamada yüklenen bir makaleye geçince çizgi gelir.
  goTo(`/article/${phoenix.slug}`);
  await expectValue(0);
});

// 1.3: görünüm

test.each([
  ['light', 'rgb(13, 92, 58)'],
  ['dark', 'rgb(127, 220, 169)'],
])(
  '[add-reading-line#1.3] the line is fixed on top, 3px, brand coloured and click-through (%s)',
  async (theme, brand) => {
    await openArticle();
    await expectValue(0);
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles();
    const element = line()!;
    const fill = element.querySelector('.reading-line-fill')!;
    const top = styles.value(element, 'top') ?? styles.value(element, 'inset')?.split(/\s+/)[0];

    expect(styles.value(element, 'position')).toBe('fixed');
    expect(parseFloat(top ?? '')).toBe(0);
    expect(styles.value(element, 'height')).toBe('3px');
    expect(styles.value(element, 'pointer-events')).toBe('none');
    expect(styles.background(element)[3]).toBe(0);
    expect(rgb(styles.background(fill))).toBe(brand);
    expect(styles.background(fill)[3]).toBe(1);
    expect(styles.displayed(fill)).toBe(true);
  },
);

// 1.4: güncelleme

test('[add-reading-line#1.4] the value follows scrolling down and up', async () => {
  await openArticle();
  await expectValue(0);

  scrollTo(600);
  await expectValue(50);
  scrollTo(2500);
  await expectValue(100);
  scrollTo(0);
  await expectValue(0);
});

test('[add-reading-line#1.4] a window resize adds, updates and removes the line', async () => {
  heights[dragon.title] = 400;
  await openArticle();
  await expectNoLine();

  setViewportHeight(400);
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
  await expectValue(0);

  scrollTo(150);
  await expectValue(50);

  setViewportHeight(800);
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
  await expectNoLine();
});

test('[add-reading-line#1.4] leaving the page removes the line, listeners and observers', async () => {
  const added: { type: string; listener: unknown; signal?: AbortSignal; removed: boolean }[] = [];
  for (const target of [window, document] as EventTarget[]) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' || type === 'resize') {
        const signal = typeof options === 'object' ? options.signal : undefined;
        added.push({ type, listener, signal, removed: false });
      }
      add(type, listener, options);
    });
    vi.spyOn(target, 'removeEventListener').mockImplementation((type, listener, options) => {
      for (const item of added) {
        if (item.type === type && item.listener === listener) item.removed = true;
      }
      remove(type, listener, options);
    });
  }
  await openArticle();
  await expectValue(0);
  scrollTo(600);
  await expectValue(50);

  fireEvent.click(document.querySelector('.navbar-brand')!);

  await waitFor(() => expect(document.querySelector('.article-page')).toBeNull());
  expect(line()).toBeNull();
  expect(added.filter((item) => !item.removed && !item.signal?.aborted)).toEqual([]);
  expect([...FakeResizeObserver.all].flatMap((observer) => [...observer.targets])).toEqual([]);
});

// 1.5: görev 1.5'in istediği durumlar

test('[add-reading-line#1.5] a change of body height updates the line without scrolling', async () => {
  await openArticle();
  await expectValue(0);
  scrollTo(600);
  await expectValue(50);

  resizeBody(2900);
  await expectValue(25);

  resizeBody(100);
  await expectNoLine();

  resizeBody(1700);
  await expectValue(50);
});

test('[add-reading-line#1.5] another article gets its own value', async () => {
  await openArticle();
  await expectValue(0);
  scrollTo(600);
  await expectValue(50);

  goTo(`/article/${phoenix.slug}`);

  await screen.findByRole('heading', { level: 1, name: phoenix.title });
  await expectValue(25);

  goTo(`/article/${egg.slug}`);

  await screen.findByRole('heading', { level: 1, name: egg.title });
  await expectNoLine();
});

test('[add-reading-line#1.5] a missing article has no line', async () => {
  await openArticle();
  await expectValue(0);

  goTo('/article/no-such-article');

  await screen.findByText('Makale bulunamadı');
  expect(line()).toBeNull();
});
