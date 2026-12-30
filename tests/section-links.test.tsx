// add-section-links unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// navigator.clipboard, DOM olayları, public/styles.css ve tarayıcının ölçüm/kaydırma API'leri
// üzerinden erişir. jsdom yerleşim hesaplamadığı için başlıkların yeri ve kaydırma burada taklit
// edilir. Adres çubuğu da sınansın diye BrowserRouter kullanılır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const twoSections = '## Kurulum\n\nBirinci metin\n\n## İkinci Bölüm\n\nİkinci metin';
const withImage = `![resim](https://example.com/uzun.png)\n\n${twoSections}`;

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: twoSections,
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
  series: null as unknown,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// --- Yerleşim taklidi ---------------------------------------------------------------------------
// Ekran 720 px. n. `##` başlığı sayfa başından 1000 + n * 2000 px aşağıdadır. Başlıkların üstüne
// sonradan gelen içerik (resim, seri bölümü) hepsini aşağı iter.
const VIEWPORT = 720;
const HEADING_HEIGHT = 40;
// `public/styles.css` içindeki `h2` kaydırma boşluğu; jsdom `scrollIntoView` için uygulamaz.
const SCROLL_MARGIN = 24;
const SERIES_HEIGHT = 600;

let screenWidth = 1280;
let scrollTop = 0;
let imageHeight = 0;
let imagesLoaded = true;
// Başlıkların üstüne gelen içerik dışındaki sayfa boyu.
let pageLength = 8000;
let restores: (() => void)[] = [];
let resizeListeners: (() => void)[] = [];

const shift = () =>
  imageHeight + (document.querySelector('[aria-label="Seri"]') ? SERIES_HEIGHT : 0);
const pageHeight = () => pageLength + shift();
const headingTop = (index: number) => 1000 + index * 2000 + shift();

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

// Öğe bir `h2`, onun içindeki bir öğe ya da yalnızca onu saran bir kutu ise o `h2`.
function headingOf(element: Element): Element | null {
  if (!element.closest('.article-content')) return null;
  const own = element.closest('h2');
  if (own) return own;
  const inner = element.querySelectorAll('h2');
  return inner.length === 1 && element.textContent?.trim() === inner[0].textContent?.trim()
    ? inner[0]
    : null;
}

// Öğenin sayfa başına göre konumu.
function box(element: Element): { top: number; height: number } {
  const heading = headingOf(element);
  if (heading) {
    const all = Array.from(document.querySelectorAll('.article-content h2'));
    return { top: headingTop(all.indexOf(heading)), height: HEADING_HEIGHT };
  }
  if (element.closest('.article-content')) return { top: 600, height: 5000 + shift() };
  if (element === document.body || element === document.documentElement) {
    return { top: 0, height: pageHeight() };
  }
  return { top: 0, height: 0 };
}

function moveTo(top: number) {
  const next = Math.max(0, Math.min(top, pageHeight() - VIEWPORT));
  if (next === scrollTop) return;
  scrollTop = next;
  // Tarayıcıdaki gibi olay kaydırmadan sonra gelir.
  setTimeout(() => document.dispatchEvent(new Event('scroll', { bubbles: true })), 0);
}

function targetTop(first: unknown, second: unknown): number | undefined {
  if (typeof first === 'object' && first !== null) return (first as ScrollToOptions).top;
  return second as number | undefined;
}

function installLayout() {
  const scrollTo = (first?: unknown, second?: unknown) =>
    moveTo(targetTop(first, second) ?? scrollTop);
  const scrollBy = (first?: unknown, second?: unknown) =>
    moveTo(scrollTop + (targetTop(first, second) ?? 0));

  override(window, 'innerWidth', { get: () => screenWidth });
  override(window, 'innerHeight', { get: () => VIEWPORT });
  override(window, 'scrollY', { get: () => scrollTop });
  override(window, 'pageYOffset', { get: () => scrollTop });
  for (const name of ['scrollTo', 'scroll']) {
    override(window, name, { value: scrollTo, writable: true });
  }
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
        resizeListeners.push(() => {
          if (this.targets.size === 0) return;
          const entries = Array.from(this.targets, (target) => ({
            target,
            contentRect: target.getBoundingClientRect(),
          }));
          callback(entries, this);
        });
      }
      observe(target: Element) {
        this.targets.add(target);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        this.targets.clear();
      }
    },
  );

  for (const root of [document.documentElement, document.body]) {
    override(root, 'scrollTop', { get: () => scrollTop, set: (top: number) => moveTo(top) });
    override(root, 'clientHeight', { get: () => VIEWPORT });
    override(root, 'scrollHeight', { get: () => pageHeight() });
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
      const { top, height } = box(this);
      const block =
        options === false ? 'end' : typeof options === 'object' ? (options.block ?? 'start') : 'start';
      if (block === 'end') moveTo(top + height - VIEWPORT);
      else if (block === 'center') moveTo(top + height / 2 - VIEWPORT / 2);
      else moveTo(headingOf(this) ? top - SCROLL_MARGIN : top);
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
  override(HTMLImageElement.prototype, 'complete', {
    get(this: HTMLImageElement) {
      return imagesLoaded || this.closest('.article-content') === null;
    },
  });
}

// --- API taklidi --------------------------------------------------------------------------------

let article = dragon;
let signedInUser: typeof jake | null = null;
let oldSlugs: string[] = [];
let answerSeries: Promise<Response>;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && signedInUser) return json(200, { user: signedInUser });
  if (url.pathname === '/api/draft-links/gizli') return json(200, { article });
  for (const slug of [article.slug, ...oldSlugs]) {
    if (url.pathname === `/api/articles/${slug}`) return json(200, { article });
    if (url.pathname === `/api/articles/${slug}/comments`) return json(200, { comments: [] });
    if (url.pathname === `/api/articles/${slug}/series`) return answerSeries;
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  signedInUser = null;
  oldSlugs = [];
  answerSeries = Promise.resolve(json(404, {}));
  screenWidth = 1280;
  scrollTop = 0;
  imageHeight = 0;
  imagesLoaded = true;
  pageLength = 8000;
  resizeListeners = [];
  localStorage.clear();
  installLayout();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  for (const restore of restores.reverse()) restore();
  restores = [];
  vi.unstubAllGlobals();
});

function signedIn() {
  signedInUser = jake;
  localStorage.setItem('jwtToken', jake.token);
}

const sleep = (milliseconds: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

const settle = () => sleep(200);

async function openApp(path: string) {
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

async function openArticle(path = `/article/${article.slug}`) {
  await openApp(path);
  await waitFor(() => expect(document.querySelector('.article-content h2')).not.toBeNull());
  await settle();
}

const headings = () => Array.from(document.querySelectorAll<HTMLElement>('.article-content h2'));
const heading = (title: string) => headings().find((item) => item.textContent === title)!;

const sectionButtonName = (title: string) => `${title} bölümünün linkini kopyala`;
const sectionButton = (title: string) =>
  screen.queryByRole('button', { name: sectionButtonName(title) });
const anySectionButton = () => screen.queryAllByRole('button', { name: /bölümünün linkini/ });

async function findSectionButton(title: string) {
  await waitFor(() => expect(sectionButton(title)).not.toBeNull());
  return sectionButton(title)!;
}

function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

function workingClipboard() {
  const writeText = vi.fn(async (_text: string) => {});
  setClipboard({ writeText });
  return writeText;
}

const linkTo = (name: string, slug = dragon.slug) =>
  `${window.location.origin}/article/${slug}#${name}`;

const copied = () => screen.queryAllByText('Link Kopyalandı');

// Ekranda görünür: CSS ile gizlenmemiştir ve kendisi ya da bir atası tam saydam değildir.
function shown(element: Element) {
  const styles = computedStyles(screenWidth);
  if (!styles.displayed(element)) return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (Number.parseFloat(styles.value(node, 'opacity') ?? '1') === 0) return false;
  }
  return true;
}

// Başlığın üst kenarı ekranın üst kenarının 20-32 px altında.
async function expectAtTop(title: string) {
  await waitFor(() => {
    const { top } = heading(title).getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(20);
    expect(top).toBeLessThanOrEqual(32);
  });
}

// --- 1.2: başlıktaki düğme ----------------------------------------------------------------------

test('[add-section-links#1.2] every h2 of a published article gets a button and keeps its text', async () => {
  article = {
    ...dragon,
    body: '# Ana\n\n## Kurulum\n\nBirinci\n\n### Ayrıntı\n\n## `npm` **ayarı**\n\nİkinci',
  };
  await openArticle();

  const first = await findSectionButton('Kurulum');
  const second = await findSectionButton('npm ayarı');

  expect(anySectionButton()).toHaveLength(2);
  expect(headings().map((item) => item.textContent)).toEqual(['Kurulum', 'npm ayarı']);
  const contents = screen.getByRole('navigation', { name: 'İçindekiler', hidden: true });
  expect(Array.from(contents.querySelectorAll('a'), (link) => link.textContent)).toEqual([
    'Kurulum',
    'npm ayarı',
  ]);
  for (const button of [first, second]) {
    expect(button.querySelector('svg')).not.toBeNull();
  }
  // Her düğme kendi başlığının yanındadır: sonraki paragraftan öncedir.
  const paragraph = (text: string) =>
    Array.from(document.querySelectorAll('.article-content p')).find(
      (item) => item.textContent === text,
    )!;
  const before = (a: Node, b: Node) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(before(first, paragraph('Birinci'))).toBe(true);
  expect(before(paragraph('Birinci'), second)).toBe(true);
  expect(before(second, paragraph('İkinci'))).toBe(true);
});

test('[add-section-links#1.2] the button is at least 44x44 px, visible without hover and hidden on paper', async () => {
  screenWidth = 360;
  await openArticle();
  const button = await findSectionButton('Kurulum');

  expect(shown(button)).toBe(true);
  const phone = computedStyles(360);
  for (const side of ['width', 'height']) {
    const size = Math.max(phone.length(button, side), phone.length(button, `min-${side}`));
    expect(size, side).toBeGreaterThanOrEqual(44);
  }
  expect(computedStyles(794, 'print').displayed(button)).toBe(false);
});

test('[add-section-links#1.2] a draft and a shared draft have no section button', async () => {
  // Önce düğmenin yayımlanmış makalede göründüğünü doğrularız.
  signedIn();
  await openArticle();
  await findSectionButton('Kurulum');

  cleanup();
  article = { ...dragon, draft: true };
  await openArticle();
  expect(anySectionButton()).toEqual([]);

  cleanup();
  await openArticle('/draft/gizli');
  expect(anySectionButton()).toEqual([]);
});

// --- 1.3: kopyalama -----------------------------------------------------------------------------

test('[add-section-links#1.3] the full section address is copied without moving the page', async () => {
  const writeText = workingClipboard();
  await openArticle(`/article/${dragon.slug}?ref=x`);
  const button = await findSectionButton('İkinci Bölüm');
  const address = window.location.href;

  fireEvent.click(button);

  await waitFor(() => expect(copied().some(shown)).toBe(true));
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(linkTo('ikinci-bolum'));
  await settle();
  expect(window.location.href).toBe(address);
  expect(scrollTop).toBe(0);
});

test('[add-section-links#1.3] headings with the same title copy different addresses', async () => {
  const writeText = workingClipboard();
  article = { ...dragon, body: '## Sonuç\n\nBir\n\n## Sonuç\n\nİki' };
  await openArticle();
  await waitFor(() => expect(anySectionButton()).toHaveLength(2));

  fireEvent.click(anySectionButton()[1]);
  await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(linkTo('sonuc-2')));

  fireEvent.click(anySectionButton()[0]);
  await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(linkTo('sonuc')));
});

test.each([
  ['there is no Clipboard API', () => setClipboard(undefined)],
  [
    'writing is rejected',
    () =>
      setClipboard({
        writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      }),
  ],
])('[add-section-links#1.3] the address is shown in a read-only field when %s', async (_case, arrange) => {
  arrange();
  await openArticle();

  fireEvent.click(await findSectionButton('Kurulum'));

  const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Bölüm linki' });
  await waitFor(() => expect(shown(field)).toBe(true));
  expect(field.value).toBe(linkTo('kurulum'));
  expect(field.readOnly).toBe(true);
  expect(copied()).toEqual([]);
});

// --- 1.4: bölüm adresiyle açma ------------------------------------------------------------------

test.each([390, 1280])(
  '[add-section-links#1.4] opening a section address at %i px brings the heading into view and focuses it',
  async (width) => {
    screenWidth = width;
    await openArticle(`/article/${dragon.slug}#ikinci-bolum`);

    await expectAtTop('İkinci Bölüm');
    expect(document.activeElement).toBe(heading('İkinci Bölüm'));
  },
);

test('[add-section-links#1.4] a change of the fragment on the open page goes to that heading', async () => {
  await openArticle();
  expect(scrollTop).toBe(0);

  for (const [name, title] of [
    ['ikinci-bolum', 'İkinci Bölüm'],
    ['kurulum', 'Kurulum'],
  ]) {
    // Adres çubuğuna yazılan parça: tarayıcı bu iki olayı gönderir.
    await act(async () => {
      window.history.replaceState(null, '', `/article/${dragon.slug}#${name}`);
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    await expectAtTop(title);
    expect(document.activeElement).toBe(heading(title));
  }
});

test.each(['#yok', '#%E0%A4%A'])(
  '[add-section-links#1.4] the unknown fragment %s leaves the page at the top without an error',
  async (fragment) => {
    const errors: unknown[] = [];
    const record = (event: ErrorEvent) => errors.push(event.error);
    window.addEventListener('error', record);
    restores.push(() => window.removeEventListener('error', record));

    await openArticle(`/article/${dragon.slug}${fragment}`);

    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
    expect(scrollTop).toBe(0);
    expect(errors).toEqual([]);
  },
);

// --- 1.5: sonradan yüklenen içerik --------------------------------------------------------------

// Başlıkların üstündeki resim yüklenir ve sayfayı uzatır.
async function loadImage() {
  await act(async () => {
    imageHeight = 1500;
    imagesLoaded = true;
    fireEvent.load(document.querySelector('.article-content img')!);
    resizeListeners.forEach((notify) => notify());
  });
  await settle();
}

test('[add-section-links#1.5] the heading stays in view after an image above it loads', async () => {
  article = { ...dragon, body: withImage };
  imagesLoaded = false;
  await openArticle(`/article/${dragon.slug}#kurulum`);

  await loadImage();

  await expectAtTop('Kurulum');
});

test('[add-section-links#1.5] the heading stays in view after the series section arrives', async () => {
  let answer!: (response: Response) => void;
  answerSeries = new Promise((resolve) => (answer = resolve));
  article = { ...dragon, series: { name: 'Ejderhalar' } };
  await openArticle(`/article/${dragon.slug}#kurulum`);

  await act(async () => {
    answer(
      json(200, {
        series: {
          name: 'Ejderhalar',
          following: false,
          articles: [{ slug: dragon.slug, title: dragon.title }],
        },
      }),
    );
  });
  await waitFor(() => expect(document.querySelector('[aria-label="Seri"]')).not.toBeNull());
  await act(async () => resizeListeners.forEach((notify) => notify()));

  await expectAtTop('Kurulum');
});

test('[add-section-links#1.5] a reader who scrolled is not moved again when content loads', async () => {
  article = { ...dragon, body: withImage };
  imagesLoaded = false;
  await openArticle(`/article/${dragon.slug}#kurulum`);
  await expectAtTop('Kurulum');

  // Okuyan kendisi kaydırır: tekerlek, dokunma, tuş ya da kaydırma çubuğu.
  await act(async () => {
    fireEvent.wheel(document.body, { deltaY: 2000 });
    fireEvent.touchStart(document.body);
    fireEvent.touchMove(document.body);
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    moveTo(3000);
  });
  await settle();

  await loadImage();

  expect(scrollTop).toBe(3000);
});

// --- fix-link-button-and-section-scroll: girdi olayı olmadan kaydırma ---------------------------

const notifyResize = () => act(async () => resizeListeners.forEach((notify) => notify()));

test.each([
  ['to the top of the page', 0],
  ['a little further down', 1100],
  ['far down', 6000],
  ['to the end of the page', 8000 - VIEWPORT],
])(
  '[fix-link-button-and-section-scroll#1.3] a reader who only scrolls %s stays there when content loads',
  async (_case, target) => {
    article = { ...dragon, body: withImage };
    imagesLoaded = false;
    await openArticle(`/article/${dragon.slug}#kurulum`);
    await expectAtTop('Kurulum');

    // Kaydırma çubuğu: hiçbir girdi olayı gelmez, yalnızca `scroll`.
    await act(async () => moveTo(target));
    await settle();

    await loadImage();

    expect(scrollTop).toBe(target);
  },
);

test('[fix-link-button-and-section-scroll#1.4] the scroll events of its own alignment do not stop the alignment', async () => {
  article = { ...dragon, body: withImage };
  imagesLoaded = false;
  await openArticle(`/article/${dragon.slug}#kurulum`);
  await expectAtTop('Kurulum');

  await loadImage();
  await expectAtTop('Kurulum');

  imageHeight += 700;
  await notifyResize();
  await settle();

  await expectAtTop('Kurulum');
});

test.each(['before', 'after'])(
  '[fix-link-button-and-section-scroll#1.4] scroll anchoring, seen %s the size change, is not the reader scrolling',
  async (order) => {
    article = { ...dragon, body: withImage };
    await openArticle(`/article/${dragon.slug}#kurulum`);
    await expectAtTop('Kurulum');

    // Tarayıcı üstteki içerik büyüyünce konumu kendisi kaydırır: başlık ekranda yerinde kalır.
    imageHeight += 500;
    scrollTop += 500;
    const scrolled = () =>
      act(async () => {
        document.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
    if (order === 'before') await scrolled();
    await notifyResize();
    if (order === 'after') await scrolled();
    await settle();

    // Sonraki büyümede tarayıcı kaydırmaz; başlığı uygulama hizalar.
    imageHeight += 900;
    await notifyResize();
    await settle();

    await expectAtTop('Kurulum');
  },
);

test.each(['before', 'after'])(
  '[fix-link-button-and-section-scroll#1.4] a position clipped by a shorter page, seen %s the size change, is not the reader scrolling',
  async (order) => {
    await openArticle(`/article/${dragon.slug}#ikinci-bolum`);
    await expectAtTop('İkinci Bölüm');

    // Sayfa kısalır; tarayıcı konumu sayfanın sonuna kırpar ve `scroll` gönderir.
    pageLength = 3400;
    await act(async () => moveTo(scrollTop));
    if (order === 'before') await settle();
    await notifyResize();
    await settle();
    expect(scrollTop).toBe(pageLength - VIEWPORT);

    pageLength = 8000;
    await notifyResize();
    await settle();

    await expectAtTop('İkinci Bölüm');
  },
);

test('[fix-link-button-and-section-scroll#1.4] a heading that could not reach the top yet is aligned when the page grows', async () => {
  pageLength = 3400;
  await openArticle(`/article/${dragon.slug}#ikinci-bolum`);
  expect(scrollTop).toBe(pageLength - VIEWPORT);

  pageLength = 8000;
  await notifyResize();
  await settle();

  await expectAtTop('İkinci Bölüm');
});

// --- 1.6: eski `slug` yönlendirmesi -------------------------------------------------------------

test('[add-section-links#1.6] an old address keeps the fragment and goes to the heading', async () => {
  const oldSlug = 'how-to-train-your-old-dragon';
  oldSlugs = [oldSlug];

  await openArticle(`/article/${oldSlug}#kurulum`);

  await waitFor(() => expect(window.location.pathname).toBe(`/article/${dragon.slug}`));
  expect(window.location.hash).toBe('#kurulum');
  await waitFor(() => expect(document.querySelector('.article-content h2')).not.toBeNull());
  await expectAtTop('Kurulum');
});
