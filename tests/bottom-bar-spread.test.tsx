// fix-bottom-bar-spread unit test'leri: 1100 px altında `İşlemler` çubuğu tek satır ya da iki
// satırken `Başa dön`ün margin'i, `footer` boşluğu, bildirim ve `Bölüm linki` alanının yeri.
// jsdom yerleşim hesaplamadığı için çubuğun satır kırması burada taklit edilir: çubuğun akıştaki
// öğeleri `itemWidth` genişliğindedir ve ekrana sığmayan alt satıra geçer. Uygulama bunu
// tarayıcının ölçüm API'lerinden okur.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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
const ITEM_HEIGHT = 44;
const GAP = 8;
// Çubuğun yan dolgusu (8 px), üst ve alt dolgusu (6 px) ve üst çizgisi (1 px).
const SIDE = 8;
const PADDING = 6;
const BORDER = 1;

let screenWidth = 360;
let viewport = 740;
// 70 px ile çubuk 360 px'te iki satır, 768 px ve üstünde tek satırdır.
let itemWidth = 70;
let restores: (() => void)[] = [];
let observers: (() => void)[] = [];
let mediaListeners: (() => void)[] = [];

const toolbar = () => document.querySelector<HTMLElement>('[role="toolbar"]');

// Bildirim bölgesi ve link alanı akışın dışındadır; uygulamanın eklediği gizli ya da akış dışı
// ölçüm öğeleri de satır kırmaya katılmaz.
function flowItems(bar: Element): Element[] {
  return Array.from(bar.children).filter(
    (item) => !item.matches('[role="status"], .article-toolbar-link') && inFlow(item),
  );
}

// Stil dosyasını her ölçümde yeniden okumamak için sonuç genişlik başına saklanır.
const flowCache = new WeakMap<Element, Map<number, boolean>>();

function inFlow(item: Element): boolean {
  const known = flowCache.get(item) ?? new Map<number, boolean>();
  flowCache.set(item, known);
  let result = known.get(screenWidth);
  if (result === undefined) {
    const styles = computedStyles(screenWidth);
    result =
      !/fixed|absolute/.test(styles.value(item, 'position') ?? '') &&
      styles.value(item, 'display') !== 'none';
    known.set(screenWidth, result);
  }
  return result;
}

type Box = { x: number; y: number; width: number; height: number };

function layout() {
  const bar = toolbar();
  const boxes = new Map<Element, Box>();
  if (!bar || screenWidth >= 1100) return { bar, boxes, rows: 0, height: 0 };
  let x = SIDE;
  let row = 0;
  const placed = flowItems(bar).map((item) => {
    if (x > SIDE && x + itemWidth > screenWidth - SIDE) {
      row += 1;
      x = SIDE;
    }
    const position = { item, x, row };
    x += itemWidth + GAP;
    return position;
  });
  const rows = row + 1;
  const height = rows * ITEM_HEIGHT + (rows - 1) * GAP + 2 * PADDING + BORDER;
  for (const { item, x: left, row: line } of placed) {
    boxes.set(item, {
      x: left,
      y: viewport - height + BORDER + PADDING + line * (ITEM_HEIGHT + GAP),
      width: itemWidth,
      height: ITEM_HEIGHT,
    });
  }
  return { bar, boxes, rows, height };
}

// Öğenin görünümdeki kutusu; çubuğun içindeki öğe, bulunduğu çubuk öğesinin kutusunu alır.
function box(element: Element): Box {
  const empty = { x: 0, y: 0, width: 0, height: 0 };
  if (!element.closest('[role="toolbar"]')) return empty;
  const { bar, boxes, height } = layout();
  if (!bar || !height) return empty;
  if (element === bar) return { x: 0, y: viewport - height, width: screenWidth, height };
  let item = element;
  while (item.parentElement && item.parentElement !== bar) item = item.parentElement;
  return boxes.get(item) ?? empty;
}

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

const domRect = ({ x, y, width, height }: Box) => ({
  x,
  y,
  width,
  height,
  top: y,
  bottom: y + height,
  left: x,
  right: x + width,
});

function entry(target: Element) {
  const { width, height } = box(target);
  const isBar = target === toolbar() && height > 0;
  const content = {
    inlineSize: isBar ? width - 2 * SIDE : width,
    blockSize: isBar ? height - 2 * PADDING - BORDER : height,
  };
  return {
    target,
    contentRect: domRect({ x: 0, y: 0, width: content.inlineSize, height: content.blockSize }),
    borderBoxSize: [{ inlineSize: width, blockSize: height }],
    contentBoxSize: [content],
  };
}

function installLayout() {
  override(window, 'innerWidth', { get: () => screenWidth });
  override(window, 'innerHeight', { get: () => viewport });
  override(document, 'fonts', {
    value: Object.assign(new EventTarget(), { ready: Promise.resolve(), status: 'loaded' }),
  });
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*([\d.]+)/.exec(query);
    const max = /max-width:\s*([\d.]+)/.exec(query);
    const matches = () =>
      Boolean(min || max) &&
      (!min || screenWidth >= Number(min[1])) &&
      (!max || screenWidth <= Number(max[1]));
    const listeners = new Set<(event: unknown) => void>();
    let last = matches();
    mediaListeners.push(() => {
      if (matches() === last) return;
      last = matches();
      listeners.forEach((listener) => listener({ matches: last, media: query }));
    });
    return {
      media: query,
      get matches() {
        return matches();
      },
      addEventListener: (_: string, listener: (event: unknown) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: unknown) => void) =>
        listeners.delete(listener),
      addListener: (listener: (event: unknown) => void) => listeners.add(listener),
      removeListener: (listener: (event: unknown) => void) => listeners.delete(listener),
    };
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private targets = new Set<Element>();
      private notify: () => void;
      constructor(callback: (entries: unknown[], observer: unknown) => void) {
        this.notify = () => {
          if (this.targets.size > 0) callback(Array.from(this.targets, entry), this);
        };
        observers.push(this.notify);
      }
      observe(item: Element) {
        this.targets.add(item);
        // Tarayıcı gibi gözlem başlayınca bir kez bildirir.
        setTimeout(this.notify, 0);
      }
      unobserve(item: Element) {
        this.targets.delete(item);
      }
      disconnect() {
        this.targets.clear();
      }
    },
  );

  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      return domRect(box(this));
    },
  });
  override(Element.prototype, 'getClientRects', {
    writable: true,
    value(this: Element) {
      return [domRect(box(this))];
    },
  });
  const sizes: [string, (element: Element) => number][] = [
    ['offsetWidth', (element) => box(element).width],
    ['offsetHeight', (element) => box(element).height],
    ['offsetLeft', (element) => box(element).x],
    // Çubuğun içindeki öğeler için çubuğun üstüne göredir.
    [
      'offsetTop',
      (element) => {
        const bar = toolbar();
        if (!bar || !bar.contains(element)) return 0;
        if (element === bar) return box(element).y;
        return box(element).height ? box(element).y - box(bar).y - BORDER : 0;
      },
    ],
  ];
  for (const [name, read] of sizes) {
    override(HTMLElement.prototype, name, {
      get(this: HTMLElement) {
        return read(this);
      },
    });
  }
  const inner: [string, (element: Element) => number][] = [
    ['clientWidth', (element) => box(element).width],
    ['scrollWidth', (element) => box(element).width],
    [
      'clientHeight',
      (element) => Math.max(0, box(element).height - (element === toolbar() ? BORDER : 0)),
    ],
    [
      'scrollHeight',
      (element) => Math.max(0, box(element).height - (element === toolbar() ? BORDER : 0)),
    ],
  ];
  for (const [name, read] of inner) {
    override(Element.prototype, name, {
      get(this: Element) {
        return read(this);
      },
    });
  }
}

// --- API taklidi ve uygulama --------------------------------------------------------------------

let signedInUser: typeof jake | null = null;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && signedInUser) return json(200, { user: signedInUser });
  if (url.pathname === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === `/api/articles/${article.slug}`) return json(200, { article });
  if (url.pathname === `/api/articles/${article.slug}/comments`) {
    return json(200, { comments: [] });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  signedInUser = null;
  screenWidth = 360;
  viewport = 740;
  itemWidth = 70;
  observers = [];
  mediaListeners = [];
  localStorage.clear();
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

function signedIn() {
  signedInUser = { ...jake };
  localStorage.setItem('jwtToken', jake.token);
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 150)));

async function openArticle() {
  window.history.replaceState(null, '', `/article/${article.slug}`);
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
  if (signedInUser) await screen.findByRole('button', { name: 'Öner' });
  await settle();
  act(() => observers.forEach((notify) => notify()));
  await settle();
}

// Ekran genişliği değişir: tarayıcı `resize`, medya sorgusu ve boyut bildirimlerini gönderir.
async function resizeTo(width: number, height: number) {
  act(() => {
    screenWidth = width;
    viewport = height;
    mediaListeners.forEach((notify) => notify());
    window.dispatchEvent(new Event('resize'));
    observers.forEach((notify) => notify());
  });
  await settle();
}

// Ekran genişliği aynı kalırken düğmelerin genişliği değişir (font ya da düğme metni).
async function changeItemWidth(width: number, fontLoaded: boolean) {
  act(() => {
    itemWidth = width;
    if (fontLoaded) document.fonts?.dispatchEvent(new Event('loadingdone'));
    observers.forEach((notify) => notify());
  });
  await settle();
}

// --- Ölçüler ------------------------------------------------------------------------------------

// Bildirilen uzunluk (px, rem, calc(), min(), max()); `env()` yerine yedek değeri kullanılır.
// Bildirilmemiş ya da `auto` olan undefined döner.
function pixels(element: Element, property: string): number | undefined {
  const text = computedStyles(screenWidth).value(element, property);
  if (!text || /^(auto|none|normal)$/.test(text)) return undefined;
  const units: Record<string, number> = {
    px: 1,
    rem: 16,
    vh: viewport / 100,
    dvh: viewport / 100,
    vw: screenWidth / 100,
  };
  const expression = text
    .replace(/env\([^,()]*(?:,\s*([^()]*))?\)/g, (_, fallback) => fallback ?? '0px')
    .replace(
      /(\d*\.?\d+)(px|rem|dvh|vh|vw)/g,
      (_, number, unit) => ` ${Number(number) * units[unit]} `,
    )
    .replace(/calc\(/g, '(');
  return Function('min', 'max', `return (${expression});`)(Math.min, Math.max) as number;
}

const footerGap = () => pixels(document.querySelector('footer')!, 'margin-bottom') ?? 0;

const backButton = () =>
  Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'Başa dön',
  )!;

const backMargin = () => computedStyles(screenWidth).value(backButton(), 'margin-left') ?? '0';

// Tek satır: `Başa dön` boş alanı soluna toplamaz, `footer` boşluğu çubuğun yüksekliği kadardır.
async function expectOneRow() {
  await waitFor(() => {
    const { rows, height } = layout();
    expect(rows).toBe(1);
    expect(backMargin()).toMatch(/^0(px)?$/);
    expect(footerGap()).toBeGreaterThanOrEqual(height);
    expect(footerGap()).toBeLessThanOrEqual(height + 2);
  });
}

// İki satır: bugünkü ölçüler.
async function expectTwoRows() {
  await waitFor(() => {
    expect(layout().rows).toBe(2);
    expect(backMargin()).toBe('auto');
    expect(footerGap()).toBe(109);
  });
}

async function showCopyNotice() {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  });
  act(() => void fireEvent.click(screen.getByRole('button', { name: 'Linki Kopyala' })));
  return screen.findByText('Link Kopyalandı', { selector: '[role="status"] *' });
}

// Panoya yazılamaz: elle kopyalama alanı çıkar.
async function showSectionLinkField() {
  Reflect.deleteProperty(navigator, 'clipboard');
  act(
    () =>
      void fireEvent.click(
        screen.getByRole('button', { name: 'Kurulum bölümünün linkini kopyala' }),
      ),
  );
  return screen.findByRole('textbox', { name: 'Bölüm linki' });
}

// Öğenin alt kenarı çubuğun üstünde ve ona en çok 32 px uzaktadır.
async function expectJustAboveBar(element: Element) {
  await waitFor(() => {
    const { rows, height } = layout();
    expect(rows).toBe(1);
    expect(pixels(element, 'bottom')).toBeGreaterThanOrEqual(height);
    expect(pixels(element, 'bottom')).toBeLessThanOrEqual(height + 32);
  });
}

// --- 1.1: satır sayısı gerçek yerleşimden belirlenir --------------------------------------------

test('[fix-bottom-bar-spread#1.1] at the same width the row count follows the number of buttons', async () => {
  installLayout();
  screenWidth = 600;
  // Altı düğme (ziyaretçi) tek satıra sığar, yedi düğme (oturumlu okuyucu) sığmaz.
  itemWidth = 84;
  await openArticle();
  await expectOneRow();

  cleanup();
  observers = [];
  signedIn();
  await openArticle();
  await expectTwoRows();
});

test.each([
  ['a font that finishes loading', true],
  ['longer button text', false],
])('[fix-bottom-bar-spread#1.1] the rows are determined again after %s', async (_, fontLoaded) => {
  installLayout();
  signedIn();
  screenWidth = 600;
  itemWidth = 60;
  await openArticle();
  await expectOneRow();

  await changeItemWidth(100, fontLoaded);
  await expectTwoRows();

  await changeItemWidth(60, fontLoaded);
  await expectOneRow();
});

test('[fix-bottom-bar-spread#1.1] without measurements the two-row sizes are used', async () => {
  signedIn();
  await openArticle();

  expect(backMargin()).toBe('auto');
  expect(footerGap()).toBe(109);
  expect(pixels(await showCopyNotice(), 'bottom')).toBe(117);
  expect(pixels(await showSectionLinkField(), 'bottom')).toBe(117);
});

// --- 1.2: `Başa dön`ün margin'i -----------------------------------------------------------------

test.each([
  ['a signed-in reader', 834, true],
  ['a visitor', 768, false],
  ['a signed-in reader', 1099, true],
])(
  '[fix-bottom-bar-spread#1.2] in one row the buttons of %s are spread evenly at %i px',
  async (_, width, loggedIn) => {
    installLayout();
    screenWidth = width;
    viewport = 1112;
    if (loggedIn) signedIn();
    await openArticle();

    await waitFor(() => {
      expect(layout().rows).toBe(1);
      expect(backMargin()).toMatch(/^0(px)?$/);
    });
    const styles = computedStyles(width);
    expect(styles.value(toolbar()!, 'justify-content')).toMatch(/^space-(around|evenly|between)$/);
    for (const item of flowItems(toolbar()!)) {
      expect(styles.value(item, 'margin-left')).not.toBe('auto');
      expect(styles.value(item, 'margin-right')).not.toBe('auto');
    }
    // Gizli düğmenin yeri korunur.
    expect(styles.value(backButton(), 'visibility')).toBe('hidden');
    expect(styles.value(backButton(), 'display')).not.toBe('none');
  },
);

test('[fix-bottom-bar-spread#1.2] in two rows the button stays at the right end', async () => {
  installLayout();
  signedIn();
  await openArticle();

  await expectTwoRows();
});

// --- 1.3: `footer`, bildirim ve bölüm linki alanı -----------------------------------------------

test('[fix-bottom-bar-spread#1.3] in one row the footer gap equals the toolbar height', async () => {
  installLayout();
  screenWidth = 834;
  viewport = 1112;
  signedIn();
  await openArticle();

  await expectOneRow();
});

test('[fix-bottom-bar-spread#1.3] in one row the copy notice is just above the toolbar', async () => {
  installLayout();
  screenWidth = 768;
  viewport = 1024;
  await openArticle();

  await expectJustAboveBar(await showCopyNotice());
});

test('[fix-bottom-bar-spread#1.3] in one row the section link field is just above the toolbar', async () => {
  installLayout();
  screenWidth = 768;
  viewport = 1024;
  await openArticle();

  await expectJustAboveBar(await showSectionLinkField());
});

test('[fix-bottom-bar-spread#1.3] in two rows the notice and the link field do not move', async () => {
  installLayout();
  signedIn();
  await openArticle();
  await expectTwoRows();

  expect(pixels(await showCopyNotice(), 'bottom')).toBe(117);
  expect(pixels(await showSectionLinkField(), 'bottom')).toBe(117);
});

test('[fix-bottom-bar-spread#1.3] the measured gap does not follow the reader to another page', async () => {
  installLayout();
  screenWidth = 834;
  viewport = 1112;
  await openArticle();

  act(() => {
    window.history.pushState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await waitFor(() => expect(toolbar()).toBeNull());
  await settle();

  expect(footerGap()).toBe(0);
});

// --- 1.4: satır sayısı değişince güncellenir ----------------------------------------------------

test('[fix-bottom-bar-spread#1.4] widening and narrowing the screen updates the layout', async () => {
  installLayout();
  signedIn();
  await openArticle();
  await expectTwoRows();

  await resizeTo(834, 1112);
  await expectOneRow();
  const field = await showSectionLinkField();
  await expectJustAboveBar(field);

  await resizeTo(360, 740);
  await expectTwoRows();
  expect(pixels(field, 'bottom')).toBe(117);
});

test('[fix-bottom-bar-spread#1.4] from 1100 px the wide layout is unchanged', async () => {
  installLayout();
  screenWidth = 834;
  viewport = 1112;
  signedIn();
  await openArticle();
  await expectOneRow();

  await resizeTo(1280, 720);

  await waitFor(() => expect(footerGap()).toBe(0));
  expect(backMargin()).not.toBe('auto');
  expect(pixels(await showCopyNotice(), 'bottom')).toBe(84);
  expect(pixels(await showSectionLinkField(), 'bottom')).toBe(84);
});
