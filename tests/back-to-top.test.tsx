// add-back-to-top unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// navigator.clipboard, DOM olayları, public/styles.css ve tarayıcının ölçüm/kaydırma API'leri
// üzerinden erişir. jsdom yerleşim hesaplamadığı için kaydırma ve görünüm boyutu burada taklit
// edilir. Adres çubuğu da sınansın diye BrowserRouter kullanılır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sectionNames } from '../src/sectionNames';
import { computedStyles } from './css-cascade';
// Yüklü makinede `findBy` ve `waitFor` süresini uzatır.
import './page-ready';

vi.setConfig({ testTimeout: 20000 });

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const article = {
  slug: 'uzun-makale',
  title: 'Uzun bir makale',
  description: 'Kısa açıklama',
  body: '## Kurulum\n\nBirinci metin\n\n## İkinci Bölüm\n\nİkinci metin',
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
  readingProgress: 0,
  series: null,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// --- Yerleşim taklidi ---------------------------------------------------------------------------
const PAGE_HEIGHT = 8000;
const HEADING_HEIGHT = 40;
// `public/styles.css` içindeki `h2` kaydırma boşluğu; jsdom `scrollIntoView` için uygulamaz.
const SCROLL_MARGIN = 24;

let screenWidth = 1280;
let viewport = 720;
let scrollTop = 0;
let behaviors: (string | undefined)[] = [];
let restores: (() => void)[] = [];
let resizeObservers: (() => void)[] = [];

// Bildirilen uzunluk (px, rem, vh, calc(), min(), max()); `env()` yerine yedek değeri kullanılır.
function pixels(element: Element, property: string): number | undefined {
  const text = computedStyles(screenWidth).value(element, property);
  if (!text || /^(auto|none|normal)$/.test(text)) return undefined;
  const units: Record<string, number> = {
    px: 1,
    rem: 16,
    vh: viewport / 100,
    dvh: viewport / 100,
    svh: viewport / 100,
    lvh: viewport / 100,
    vw: screenWidth / 100,
  };
  const expression = text
    .replace(/env\([^,()]*(?:,\s*([^()]*))?\)/g, (_, fallback) => fallback ?? '0px')
    .replace(
      /(\d*\.?\d+)(px|rem|dvh|svh|lvh|vh|vw)/g,
      (_, number, unit) => ` ${Number(number) * units[unit]} `,
    )
    .replace(/calc\(/g, '(');
  return Function('min', 'max', `return (${expression});`)(Math.min, Math.max) as number;
}

const px = (element: Element, property: string) => pixels(element, property) ?? 0;

const toolbar = () => document.querySelector<HTMLElement>('[role="toolbar"]')!;

// Telefonda iki satırlı alt çubuğun yüksekliği: iki 44 px düğme, aradaki boşluk, dolgu ve çizgi.
const twoRowHeight = () =>
  2 * 44 +
  px(toolbar(), 'row-gap') +
  px(toolbar(), 'padding-top') +
  px(toolbar(), 'padding-bottom') +
  px(toolbar(), 'border-top-width');

// Öğenin sayfa başına göre konumu.
function box(element: Element): { top: number; height: number } {
  if (element.matches('.article-content h2')) {
    const all = Array.from(document.querySelectorAll('.article-content h2'));
    return { top: 1000 + all.indexOf(element) * 2000, height: HEADING_HEIGHT };
  }
  if (element.matches('.article-content')) return { top: 600, height: 5000 };
  if (element === document.body || element === document.documentElement) {
    return { top: 0, height: PAGE_HEIGHT };
  }
  if (screenWidth < 1100 && element.matches('[role="toolbar"]')) {
    const height = twoRowHeight();
    return { top: scrollTop + viewport - height, height };
  }
  return { top: 0, height: 0 };
}

function moveTo(top: number) {
  const next = Math.max(0, Math.min(top, PAGE_HEIGHT - viewport));
  if (next === scrollTop) return;
  scrollTop = next;
  // Tarayıcıdaki gibi olay kaydırmadan sonra gelir.
  setTimeout(() => document.dispatchEvent(new Event('scroll', { bubbles: true })), 0);
}

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

function installLayout() {
  const target = (first: unknown, second: unknown): number | undefined => {
    if (typeof first !== 'object' || first === null) return second as number | undefined;
    behaviors.push((first as ScrollToOptions).behavior);
    return (first as ScrollToOptions).top;
  };
  const scrollTo = (first?: unknown, second?: unknown) =>
    moveTo(target(first, second) ?? scrollTop);
  const scrollBy = (first?: unknown, second?: unknown) =>
    moveTo(scrollTop + (target(first, second) ?? 0));

  override(window, 'innerWidth', { get: () => screenWidth });
  override(window, 'innerHeight', { get: () => viewport });
  override(window, 'scrollY', { get: () => scrollTop });
  override(window, 'pageYOffset', { get: () => scrollTop });
  override(window, 'scrollTo', { value: scrollTo, writable: true });
  override(window, 'scroll', { value: scrollTo, writable: true });
  override(window, 'scrollBy', { value: scrollBy, writable: true });
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*([\d.]+)/.exec(query);
    const max = /max-width:\s*([\d.]+)/.exec(query);
    return {
      media: query,
      get matches() {
        return (
          Boolean(min || max) &&
          (!min || screenWidth >= Number(min[1])) &&
          (!max || screenWidth <= Number(max[1]))
        );
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private targets = new Set<Element>();
      constructor(callback: (entries: unknown[], observer: unknown) => void) {
        resizeObservers.push(() => {
          if (this.targets.size === 0) return;
          const entries = Array.from(this.targets, (item) => ({
            target: item,
            contentRect: item.getBoundingClientRect(),
            borderBoxSize: [{ blockSize: box(item).height, inlineSize: screenWidth }],
          }));
          callback(entries, this);
        });
      }
      observe(item: Element) {
        this.targets.add(item);
      }
      unobserve(item: Element) {
        this.targets.delete(item);
      }
      disconnect() {
        this.targets.clear();
      }
    },
  );

  for (const root of [document.documentElement, document.body]) {
    override(root, 'scrollTop', { get: () => scrollTop, set: (top: number) => moveTo(top) });
    override(root, 'clientHeight', { get: () => viewport });
    override(root, 'scrollHeight', { get: () => PAGE_HEIGHT });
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
      if (typeof options === 'object') behaviors.push(options.behavior);
      const { top } = box(this);
      moveTo(this.matches('.article-content h2') ? top - SCROLL_MARGIN : top);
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

// --- API taklidi ve uygulama --------------------------------------------------------------------

let signedInUser: typeof jake | null = null;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && signedInUser) return json(200, { user: signedInUser });
  if (url.pathname === `/api/articles/${article.slug}`) return json(200, { article });
  if (url.pathname === `/api/articles/${article.slug}/comments`) {
    return json(200, { comments: [] });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  signedInUser = null;
  screenWidth = 1280;
  viewport = 720;
  scrollTop = 0;
  behaviors = [];
  resizeObservers = [];
  localStorage.clear();
  installLayout();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'clipboard');
  for (const restore of restores.reverse()) restore();
  restores = [];
  vi.unstubAllGlobals();
});

function signedIn(username = jake.username) {
  signedInUser = { ...jake, username };
  localStorage.setItem('jwtToken', jake.token);
}

const sleep = (milliseconds: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

const settle = () => sleep(150);

async function openArticle(path = `/article/${article.slug}`) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
  await waitFor(() => expect(document.querySelector('.article-content h2')).not.toBeNull(), {
    timeout: 5000,
  });
  if (signedInUser) {
    const own = signedInUser.username === article.author.username;
    await screen.findByRole('button', { name: own ? 'Diğer işlemler' : 'Öner' });
  }
  await settle();
  act(() => resizeObservers.forEach((notify) => notify()));
}

// Okuyanın kendi kaydırması.
async function scrollPage(top: number) {
  act(() => {
    fireEvent.wheel(window);
    moveTo(top);
  });
  await settle();
}

// --- Düğme --------------------------------------------------------------------------------------

const backButtons = () =>
  Array.from(document.querySelectorAll('button')).filter(
    (button) => (button.getAttribute('aria-label') ?? button.textContent)?.trim() === 'Başa dön',
  );

// Gizli sayılan: DOM'da yok, `display: none`, `hidden` ya da `visibility: hidden`. Bu durumlarda
// düğme odak almaz ve erişilebilirlik ağacında yer almaz.
const shownButtons = () => {
  const styles = computedStyles(screenWidth);
  return backButtons().filter((button) => styles.displayed(button));
};

async function findShownButton() {
  await waitFor(() => expect(shownButtons()).toHaveLength(1));
  return shownButtons()[0];
}

const expectNoButton = () => waitFor(() => expect(shownButtons()).toHaveLength(0));

const title = () => document.querySelector<HTMLElement>('.banner h1')!;

// --- 1.1: görünme eşiği -------------------------------------------------------------------------

test('[add-back-to-top#1.1] the button is shown only below one viewport height', async () => {
  await openArticle();

  expect(shownButtons()).toHaveLength(0);
  await scrollPage(600);
  expect(shownButtons()).toHaveLength(0);
  await scrollPage(720);
  expect(shownButtons()).toHaveLength(0);

  await scrollPage(721);
  const button = await findShownButton();
  expect(screen.getByRole('button', { name: 'Başa dön' })).toBe(button);
  expect(button.getAttribute('type')).toBe('button');
  expect(button.tabIndex).toBe(0);
  expect(button.disabled).toBe(false);

  await scrollPage(0);
  await expectNoButton();
});

test('[add-back-to-top#1.1] resizing the viewport updates the button without scrolling', async () => {
  await openArticle();
  await scrollPage(800);
  await findShownButton();

  viewport = 900;
  act(() => void window.dispatchEvent(new Event('resize')));
  await expectNoButton();

  viewport = 600;
  act(() => void window.dispatchEvent(new Event('resize')));
  expect(await findShownButton()).toBeDefined();
});

// --- 1.2: başa dönme ve odak --------------------------------------------------------------------

test('[add-back-to-top#1.2] pressing it jumps to the top, keeps the address and focuses the title', async () => {
  await openArticle(`/article/${article.slug}?kaynak=test`);
  await scrollPage(PAGE_HEIGHT);
  const button = await findShownButton();
  const address = window.location.href;
  const entries = window.history.length;
  behaviors = [];

  button.focus();
  act(() => void fireEvent.click(button));
  await settle();

  expect(window.scrollY).toBe(0);
  expect(behaviors).not.toContain('smooth');
  expect(window.location.href).toBe(address);
  expect(window.history.length).toBe(entries);
  expect(document.activeElement).toBe(title());
  expect(title().tabIndex).toBe(-1);
  await expectNoButton();
});

test('[add-back-to-top#1.2] section alignment of a `#` address does not pull the page back', async () => {
  const name = sectionNames(['Kurulum', 'İkinci Bölüm'])[1];
  await openArticle(`/article/${article.slug}#${encodeURIComponent(name)}`);
  await waitFor(() => expect(window.scrollY).toBe(3000 - SCROLL_MARGIN));
  const button = await findShownButton();
  const address = window.location.href;

  // Yalnızca `click`: hizalamayı durduran `pointerdown` ya da `keydown` olayı gelmeden.
  act(() => void fireEvent.click(button));
  await settle();
  act(() => resizeObservers.forEach((notify) => notify()));
  fireEvent.load(document.querySelector('.article-content')!);
  await settle();

  expect(window.scrollY).toBe(0);
  expect(window.location.href).toBe(address);
  expect(document.activeElement).toBe(title());
});

// --- 1.3: geniş ekran ---------------------------------------------------------------------------

// Öğeyi içeren yığınlama bağlamları, dıştan içe.
function stacking(element: Element) {
  const styles = computedStyles(screenWidth);
  const contexts: { node: Element; z: number }[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const position = styles.value(node, 'position') ?? 'static';
    const z = styles.value(node, 'z-index') ?? 'auto';
    if (/^(fixed|sticky)$/.test(position) || (position !== 'static' && z !== 'auto')) {
      contexts.unshift({ node, z: z === 'auto' ? 0 : Number(z) });
    }
  }
  return contexts;
}

function expectBelow(lower: Element, upper: Element) {
  const a = stacking(lower);
  const b = stacking(upper);
  let index = 0;
  while (a[index] && b[index] && a[index].node === b[index].node) index += 1;
  const first = a[index];
  const second = b[index];
  expect(second, 'panel düğmenin üstünde bir katmandadır').toBeDefined();
  if (!first) return;
  const later = first.node.compareDocumentPosition(second.node) & Node.DOCUMENT_POSITION_FOLLOWING;
  expect(first.z < second.z || (first.z === second.z && later !== 0)).toBe(true);
}

test.each([1100, 1280])(
  '[add-back-to-top#1.3] at %i px the button is fixed to the bottom right',
  async (width) => {
    screenWidth = width;
    await openArticle();
    await scrollPage(1500);
    const button = await findShownButton();
    const styles = computedStyles(width);

    let fixed: Element | null = button;
    while (fixed && styles.value(fixed, 'position') !== 'fixed') fixed = fixed.parentElement;
    expect(fixed).not.toBeNull();
    expect(pixels(fixed!, 'right')).toBeGreaterThanOrEqual(0);
    expect(pixels(fixed!, 'bottom')).toBeGreaterThanOrEqual(0);
    expect(pixels(fixed!, 'left')).toBeUndefined();
    expect(pixels(fixed!, 'top')).toBeUndefined();
  },
);

test.each([
  ['Okuma ayarları', '.reading-panel', 'jake'],
  ['Listeye Ekle', '.list-picker-panel', 'jake'],
  ['Öner', '.recommend-panel', 'jake'],
  ['Diğer işlemler', '.article-menu-panel', 'anna'],
])(
  '[add-back-to-top#1.3] the button stays under the panel opened by %s',
  async (toggle, panel, username) => {
    signedIn(username);
    await openArticle();
    await scrollPage(1500);
    const button = await findShownButton();

    act(() => void fireEvent.click(screen.getByRole('button', { name: toggle })));
    await settle();

    expectBelow(button, document.querySelector(panel)!);
  },
);

// --- 1.4: 1100 px altında çubuğun içinde --------------------------------------------------------

test.each([360, 1099])(
  '[add-back-to-top#1.4] at %i px the button keeps its place at the end of the toolbar',
  async (width) => {
    screenWidth = width;
    signedIn();
    await openArticle();
    const styles = computedStyles(width);

    // Gizliyken de çubukta yer kaplar: `display: none` değildir.
    expect(backButtons()).toHaveLength(1);
    const [hidden] = backButtons();
    expect(toolbar().contains(hidden)).toBe(true);
    for (let node: Element = hidden; node !== toolbar(); node = node.parentElement!) {
      expect(styles.value(node, 'display')).not.toBe('none');
      expect(node.hasAttribute('hidden')).toBe(false);
    }
    expect(shownButtons()).toHaveLength(0);

    await scrollPage(1500);
    const button = await findShownButton();
    expect(toolbar().contains(button)).toBe(true);
    const shown = computedStyles(width);
    expect(shown.value(button, 'position') ?? 'static').not.toMatch(/fixed|absolute/);

    // Çubuğun akıştaki öğeleri arasında sonuncudur.
    const items = Array.from(toolbar().children).filter(
      (item) =>
        !/fixed|absolute/.test(shown.value(item, 'position') ?? '') &&
        shown.value(item, 'display') !== 'none',
    );
    const order = (item: Element) => Number(shown.value(item, 'order') ?? 0);
    const last = [...items].sort((a, b) => order(a) - order(b)).pop()!;
    expect(last.contains(button)).toBe(true);

    expect(
      shown.value(toolbar(), 'flex-wrap') === 'wrap' || shown.value(toolbar(), 'display') === 'grid',
    ).toBe(true);
    expect(px(button, 'min-height')).toBeGreaterThanOrEqual(44);
    expect(px(toolbar(), 'row-gap')).toBeGreaterThanOrEqual(8);
    expect(px(toolbar(), 'column-gap')).toBeGreaterThanOrEqual(8);
  },
);

// --- 1.5: iki satırlı çubuğa uyan ölçüler -------------------------------------------------------

test('[add-back-to-top#1.5] the footer leaves room for the two-row toolbar', async () => {
  screenWidth = 360;
  signedIn();
  await openArticle();

  expect(px(document.querySelector('footer')!, 'margin-bottom')).toBeGreaterThanOrEqual(
    twoRowHeight(),
  );
});

test.each([
  ['Okuma ayarları', '.reading-panel'],
  ['Listeye Ekle', '.list-picker-panel'],
  ['Öner', '.recommend-panel'],
])(
  '[add-back-to-top#1.5] the panel opened by %s fits above the two-row toolbar',
  async (toggle, selector) => {
    screenWidth = 360;
    signedIn();
    await openArticle();

    act(() => void fireEvent.click(screen.getByRole('button', { name: toggle })));
    await settle();

    const height = pixels(document.querySelector(selector)!, 'max-height');
    // Panel çubuğun 8 px üstünde açılır.
    expect(height).toBeLessThanOrEqual(viewport - twoRowHeight() - 8);
  },
);

test('[add-back-to-top#1.5] the author menu has a maximum height and scrolls inside', async () => {
  screenWidth = 360;
  signedIn('anna');
  await openArticle();

  act(() => void fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' })));
  await settle();

  const menu = document.querySelector('.article-menu-panel')!;
  // Yazarın çubuğu en az bir satırdır: 44 px düğme, dolgu ve çizgi.
  const oneRow = twoRowHeight() - 44 - px(toolbar(), 'row-gap');
  expect(pixels(menu, 'max-height')).toBeLessThanOrEqual(viewport - oneRow - 8);
  expect(computedStyles(screenWidth).value(menu, 'overflow-y')).toMatch(/auto|scroll/);
});

test('[add-back-to-top#1.5] the copy notice is shown above the two-row toolbar', async () => {
  screenWidth = 360;
  signedIn();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  });
  await openArticle();

  act(() => void fireEvent.click(screen.getByRole('button', { name: 'Linki Kopyala' })));
  const notice = await screen.findByText('Link Kopyalandı', { selector: '[role="status"] *' });

  expect(pixels(notice, 'bottom')).toBeGreaterThanOrEqual(twoRowHeight());
});

test('[add-back-to-top#1.5] the manual section link field is above the two-row toolbar', async () => {
  screenWidth = 360;
  signedIn();
  await openArticle();

  // Panoya yazılamaz: elle kopyalama alanı çıkar.
  act(
    () =>
      void fireEvent.click(
        screen.getByRole('button', { name: 'Kurulum bölümünün linkini kopyala' }),
      ),
  );
  const field = await screen.findByRole('textbox', { name: 'Bölüm linki' });

  expect(pixels(field, 'bottom')).toBeGreaterThanOrEqual(twoRowHeight());
});

// --- 1.6: yazdırma ------------------------------------------------------------------------------

test.each([360, 1280])(
  '[add-back-to-top#1.6] at %i px the button is not printed',
  async (width) => {
    screenWidth = width;
    await openArticle();
    await scrollPage(1500);
    const button = await findShownButton();

    expect(computedStyles(width, 'print').displayed(button)).toBe(false);
  },
);

// --- 1.7: eşik, başa dönme, odak ve yerleşim bir arada ------------------------------------------

test('[add-back-to-top#1.7] a signed-in reader on a phone goes back to the top and again', async () => {
  screenWidth = 360;
  viewport = 740;
  signedIn();
  await openArticle();

  for (const depth of [1500, 4000]) {
    await scrollPage(depth);
    const button = await findShownButton();
    expect(toolbar().contains(button)).toBe(true);
    button.focus();
    act(() => void fireEvent.click(button));
    await settle();

    expect(window.scrollY).toBe(0);
    expect(document.activeElement).toBe(title());
    await expectNoButton();
  }
});
