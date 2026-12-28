// add-article-print-view unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// navigator.clipboard ve public/styles.css üzerinden erişir. jsdom yazdırma yapmadığı için `print`
// medyası, stil dosyasının sayfanın öğelerine `print` olarak uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, rgb } from './css-cascade';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const profile = (username: string) => ({ username, bio: null, image: null, following: false });

const body = [
  'Ejderha eğitmek sabır ister.',
  '## Hazırlık',
  'Ayrıntılar [burada](https://example.com/rehber) ve `satır içi kod` ile.',
  '### Alt adım',
  '- liste maddesi',
  '> alıntı satırı',
  '```\nconst ejderha = egit();\n```',
  '![resim](https://example.com/a.png)',
  'Son paragraf.',
].join('\n\n');

// Makalenin yazarı jake'tir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body,
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 3,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null as string | null,
  commentsClosed: false,
  readingProgress: 0,
  author: profile('jake'),
};

const comment = {
  id: 1,
  body: 'Harika bir yazı',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  author: profile('anna'),
};

const nextArticle = {
  ...dragon,
  slug: 'next-one',
  title: 'Sonraki makale başlığı',
  description: 'Sonraki açıklama',
  author: profile('zed'),
};

// A4 kâğıdın CSS px genişliği.
const PAPER_WIDTH = 794;
const WHITE = 'rgb(255, 255, 255)';

type Handler = () => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, Handler>;
let navigateTo: (path: string) => unknown;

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

function withArticle(changes: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...changes };
  const path = `/api/articles/${encodeURIComponent(article.slug)}`;
  on(`GET ${path}`, () => json(200, { article }));
  on(`GET ${path}/comments`, () => json(200, { comments: [comment] }));
  on(`GET ${path}/next`, () => json(200, { article: nextArticle }));
  on(`GET ${path}/reads`, () => json(200, { readCount: 7 }));
}

const originalInnerWidth = window.innerWidth;

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [dragon], articlesCount: 1 }));
  withArticle();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: /min-width/.test(query),
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  // Gövde ekrandan uzun sayılır; böylece okuma çizgisi çizilir.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 660,
    bottom: 5000,
    width: 660,
    height: 5000,
    toJSON: () => ({}),
  });
  // jsdom <dialog> yöntemlerini sağlamayabilir.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  for (const name of ['data-theme', 'data-paper', 'data-reading-size', 'data-reading-font']) {
    document.documentElement.removeAttribute(name);
  }
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

async function renderApp(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    navigateTo = useNavigate();
    return null;
  }

  render(
    <BrowserRouter>
      <App />
      <Probe />
    </BrowserRouter>,
  );
}

async function openArticle(slug = dragon.slug) {
  await renderApp(`/article/${encodeURIComponent(slug)}`);
  await waitFor(() => {
    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
    expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0');
  });
}

// Yayımlanmış makalenin bütün bölümleri gelene kadar bekler.
async function openFullArticle() {
  await openArticle();
  await waitFor(() => {
    const text = document.body.textContent;
    expect(text).toContain(comment.body);
    expect(text).toContain(nextArticle.title);
    expect(text).toContain('İçindekiler');
    expect(document.querySelector('.reading-line')).not.toBeNull();
  });
}

const button = (name: string | RegExp) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function find(name: string | RegExp) {
  await waitFor(() => expect(button(name)).not.toBeNull());
  return button(name)!;
}

const addressOf = (slug: string) =>
  `${window.location.origin}/article/${encodeURIComponent(slug)}`;

// Metni içeren en içteki öğeler.
const holders = (text: string) =>
  Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter(
    (element) =>
      element.textContent!.includes(text) &&
      !Array.from(element.children).some((child) => child.textContent!.includes(text)),
  );

function addressLine(slug = dragon.slug): HTMLElement {
  const found = holders(addressOf(slug));
  expect(found, 'adres satırı').toHaveLength(1);
  return found[0];
}

type Styles = ReturnType<typeof computedStyles>;

const printStyles = (width = PAPER_WIDTH) => computedStyles(width, 'print');

// `display` atalardan birinde `none` ise ya da geçerli `visibility` gizliyse öğe görünmez.
// Yazar stilindeki `display`, `hidden` attribute'unu ezer.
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

function visibleTexts(styles: Styles) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const found: { text: string; element: Element }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent!.trim();
    const element = node.parentElement!;
    if (text && !element.matches('script, style') && shown(styles, element)) {
      found.push({ text, element });
    }
  }
  return found;
}

// Gövde, başlık, yazar adı ve adres dışında görünen her şey.
function extras(styles: Styles): string[] {
  const address = holders(addressOf(dragon.slug))[0];
  const inBody = (element: Element) => element.closest('.article-content') !== null;
  const texts = visibleTexts(styles)
    .filter(
      ({ text, element }) =>
        !inBody(element) &&
        !address?.contains(element) &&
        text !== dragon.title &&
        text !== dragon.author.username,
    )
    .map(({ text }) => text);
  const others = Array.from(
    document.body.querySelectorAll(
      'img, svg, hr, button, input, textarea, select, dialog, [role="progressbar"]',
    ),
  )
    .filter((element) => !inBody(element) && shown(styles, element))
    .map((element) => `<${element.tagName.toLowerCase()} class="${element.getAttribute('class')}">`);
  return [...texts, ...others];
}

function expectArticleShown(styles: Styles) {
  const texts = visibleTexts(styles).map(({ text }) => text);
  expect(texts.filter((text) => text === dragon.title)).toHaveLength(1);
  expect(texts.filter((text) => text === dragon.author.username)).toHaveLength(1);
  const parts = document.querySelectorAll(
    '.article-content :is(p, h2, h3, li, blockquote, pre code, img)',
  );
  expect(parts.length).toBeGreaterThan(0);
  for (const part of parts) expect(shown(styles, part), part.outerHTML).toBe(true);
}

// --- 1.1: adres satırı ---

test.each([dragon.slug, 'ejderha-eğitimi'])(
  '[add-article-print-view#1.1] the address of %s is printed once below the body',
  async (slug) => {
    withArticle({ slug });
    await openArticle(slug);

    const line = addressLine(slug);
    expect(document.body.textContent!.split(addressOf(slug))).toHaveLength(2);
    const print = printStyles();
    expect(shown(print, line)).toBe(true);
    const paragraphs = document.querySelectorAll('.article-content p');
    const last = paragraphs[paragraphs.length - 1];
    expect(last.textContent).toBe('Son paragraf.');
    expect(last.compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // Sabit ya da mutlak konum adresi gövdenin altından koparır.
    for (let node: Element | null = line; node; node = node.parentElement) {
      expect(print.value(node, 'position') ?? 'static').not.toMatch(/fixed|absolute/);
    }
  },
);

test('[add-article-print-view#1.1] the address is not shown on screen', async () => {
  await openArticle();

  const line = addressLine();
  for (const width of [390, 1280]) {
    expect(shown(computedStyles(width), line), `${width}`).toBe(false);
  }
});

// --- 1.2: yazdırmada yalnızca yazı ---

test('[add-article-print-view#1.2] a visitor prints only the title, author, body and address', async () => {
  await openFullArticle();
  await find('Takip et: jake');

  const print = printStyles();

  expectArticleShown(print);
  expect(shown(print, addressLine())).toBe(true);
  expect(extras(print)).toEqual([]);
  expect(shown(print, document.querySelector('.navbar')!)).toBe(false);
  expect(shown(print, document.querySelector('footer')!)).toBe(false);
});

test('[add-article-print-view#1.2] the open settings panel and link field are not printed', async () => {
  await openFullArticle();
  fireEvent.click(await find('Okuma ayarları'));
  fireEvent.click(await find('Linki Kopyala'));
  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: 'Makale linki' })).not.toBeNull(),
  );

  expect(extras(printStyles())).toEqual([]);
});

test('[add-article-print-view#1.2] the author menu, errors and counts are not printed', async () => {
  signedIn();
  on(`POST /api/articles/${dragon.slug}/pin`, () =>
    json(403, { errors: { article: ['forbidden'] } }),
  );
  await openFullArticle();
  await waitFor(() => expect(document.body.textContent).toContain('7 okuyucu'));
  fireEvent.click(await find('Diğer işlemler'));
  fireEvent.click(await find('Makaleyi Sabitle'));
  await waitFor(() => expect(document.querySelector('ul.error-messages li')).not.toBeNull());
  fireEvent.click(await find('Diğer işlemler'));
  await find('Makaleyi Sil');

  const print = printStyles();

  expectArticleShown(print);
  expect(extras(print)).toEqual([]);
});

test('[add-article-print-view#1.2] the delete dialog is not printed', async () => {
  signedIn();
  await openFullArticle();
  fireEvent.click(await find('Diğer işlemler'));
  fireEvent.click(await find('Makaleyi Sil'));
  await waitFor(() => expect(document.querySelector('dialog[open]')).not.toBeNull());

  expect(extras(printStyles())).toEqual([]);
});

test('[add-article-print-view#1.2] the draft tag and schedule are not printed', async () => {
  signedIn();
  withArticle({ draft: true, publishAt: '2027-01-15T10:00:00.000Z' });
  await openArticle();
  await find('Diğer işlemler');

  const print = printStyles();

  expectArticleShown(print);
  expect(extras(print)).toEqual([]);
});

test('[add-article-print-view#1.2] the screen view keeps its parts', async () => {
  await openFullArticle();

  const styles = computedStyles(1280);

  for (const selector of ['.navbar', 'footer', '.article-toolbar', '.article-toc', '.tag-list']) {
    expect(shown(styles, document.querySelector(selector)!), selector).toBe(true);
  }
  for (const text of [dragon.description, comment.body, nextArticle.title]) {
    expect(shown(styles, holders(text)[0]), text).toBe(true);
  }
});

test('[add-article-print-view#1.2] other pages print as before, also after an article', async () => {
  const expectHomePrinted = async () => {
    await waitFor(() => {
      expect(document.querySelector('.article-preview h1')?.textContent).toBe(dragon.title);
      expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0');
    });
    const print = printStyles();
    for (const selector of ['.navbar', 'footer', '.article-preview h1', '.article-preview p']) {
      expect(shown(print, document.querySelector(selector)!), selector).toBe(true);
    }
    expect(shown(print, document.querySelector('.article-preview button')!)).toBe(true);
  };

  await renderApp('/');
  await expectHomePrinted();

  await act(async () => {
    await navigateTo(`/article/${dragon.slug}`);
  });
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
  await act(async () => {
    await navigateTo('/');
  });
  await expectHomePrinted();
});

// --- 1.3: tek kolon ---

// `grid-template-columns` değerindeki kolon sayısı.
function trackCount(value: string): number {
  const repeated = /^repeat\(\s*(\d+)\s*,/.exec(value);
  if (repeated) return Number(repeated[1]);
  return value.replace(/\([^()]*(\([^()]*\))*[^()]*\)/g, '()').split(/\s+/).length;
}

test.each([PAPER_WIDTH, 1280])(
  '[add-article-print-view#1.3] at %i px the printed layout is a single column',
  async (width) => {
    await openFullArticle();

    const print = printStyles(width);
    const layout = document.querySelector('.article-layout')!;
    const main = document.querySelector('.article-content')!.closest('.article-main')!;

    // Gizlenen çubuklar yer de kaplamaz: `visibility` yetmez.
    for (const selector of ['.article-toolbar', '.article-toc', 'footer']) {
      let removed = false;
      for (let node = document.querySelector(selector); node; node = node.parentElement) {
        removed ||= print.value(node, 'display') === 'none';
      }
      expect(removed, selector).toBe(true);
    }
    const display = print.value(layout, 'display') ?? 'block';
    if (/grid/.test(display)) {
      expect(trackCount(print.value(layout, 'grid-template-columns') ?? 'none')).toBe(1);
      expect(print.value(main, 'grid-column') ?? 'auto').toMatch(/^(auto|1|1\s*\/\s*-1)$/);
    } else if (/flex/.test(display)) {
      expect(print.value(layout, 'flex-direction') ?? 'row').toBe('column');
    } else {
      expect(display).toMatch(/^(block|flow-root|contents)$/);
    }
  },
);

// --- 1.4: beyaz zemin, koyu yazı ---

// Koyu `color-scheme` altında zemini hiç boyanmayan sayfa beyaz olmaz.
function paintedBackground(styles: Styles, element: Element): string {
  let painted = false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    painted ||= styles.background(node)[3] > 0;
  }
  const dark = styles.value(document.documentElement, 'color-scheme') === 'dark';
  return !painted && dark ? 'koyu tuval' : rgb(styles.visibleBackground(element));
}

test.each([
  { theme: 'light', paper: 'off' },
  { theme: 'light', paper: 'on' },
  { theme: 'dark', paper: 'off' },
  { theme: 'dark', paper: 'on' },
])(
  '[add-article-print-view#1.4] $theme theme with paper $paper prints dark text on white',
  async ({ theme, paper }) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('paper', paper);
    await openArticle();
    document.documentElement.setAttribute('data-theme', theme);
    expect(document.documentElement.getAttribute('data-paper')).toBe(paper);

    const print = printStyles();
    const printed = visibleTexts(print)
      .filter(({ text }) => text === dragon.title || text === dragon.author.username)
      .map(({ element }) => element);
    expect(printed).toHaveLength(2);
    const parts = [
      'p',
      'h2',
      'h3',
      'a',
      'p code',
      'li',
      'blockquote p',
      'pre code',
    ].map((selector) => document.querySelector(`.article-content ${selector}`)!);

    for (const element of [...printed, ...parts, addressLine()]) {
      const label = element.outerHTML;
      expect(paintedBackground(print, element), label).toBe(WHITE);
      expect(
        contrast(print.color(element), print.visibleBackground(element)),
        label,
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-article-print-view#1.4] the dark theme stays dark on screen', async () => {
  await openArticle();
  document.documentElement.setAttribute('data-theme', 'dark');

  const styles = computedStyles(1280);

  expect(rgb(styles.visibleBackground(document.querySelector('.article-content p')!))).not.toBe(
    WHITE,
  );
});

// --- 1.5: satır sarma ---

// Öğede ya da en yakın atasında bildirilen değer (kalıtılan özellikler için).
function inherited(styles: Styles, element: Element, ...properties: string[]): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    // Tarayıcının `pre` için varsayılanı.
    if (properties.includes('white-space') && node.tagName === 'PRE') return 'pre';
  }
  return undefined;
}

const breaksWords = (styles: Styles, element: Element) =>
  /anywhere|break-word/.test(inherited(styles, element, 'overflow-wrap', 'word-wrap') ?? '') ||
  /break-all|break-word/.test(inherited(styles, element, 'word-break') ?? '');

test('[add-article-print-view#1.5] code, long words and the address wrap in print', async () => {
  const word = 'a'.repeat(300);
  withArticle({ body: `${word}\n\n\`\`\`\n${'b'.repeat(300)}\n\`\`\`\n\n![resim](/a.png)` });
  await openArticle();

  const print = printStyles();
  const code = document.querySelector('.article-content pre code')!;

  expect(inherited(print, code, 'white-space')).toMatch(/pre-wrap|pre-line|break-spaces/);
  for (const element of [
    code,
    document.querySelector('.article-content p')!,
    document.querySelector('.article-page h1')!,
    addressLine(),
  ]) {
    expect(breaksWords(print, element), element.tagName).toBe(true);
  }
  expect(inherited(print, addressLine(), 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  expect(print.value(document.querySelector('.article-content img')!, 'max-width')).toBe('100%');
});

// --- 1.6: adres doğru `slug` ile, kurallar yalnızca yazdırmada ---

test('[add-article-print-view#1.6] the address follows the slug of the article on screen', async () => {
  withArticle({ slug: 'other-article' });
  await openArticle();
  expect(shown(printStyles(), addressLine())).toBe(true);

  await act(async () => {
    await navigateTo('/article/other-article');
  });

  await waitFor(() => expect(holders(addressOf('other-article'))).toHaveLength(1));
  expect(holders(addressOf(dragon.slug))).toHaveLength(0);
  expect(shown(printStyles(), addressLine('other-article'))).toBe(true);
  expect(shown(computedStyles(1280), addressLine('other-article'))).toBe(false);
});

// --- 1.7: devam butonu ---

test('[add-article-print-view#1.7] the resume button on screen is not printed', async () => {
  signedIn({ ...jake, username: 'anna', email: 'anna@anna.anna', token: 'anna.payload.signature' });
  const paragraphs = Array.from({ length: 10 }, (_, index) => `Paragraf ${index + 1}`);
  withArticle({ body: paragraphs.join('\n\n'), readingProgress: 50 });
  on(`PUT /api/articles/${dragon.slug}/progress`, () => new Response(null, { status: 204 }));
  // Gövde 5000 px'tir, kalınan yer ekranın altındadır; `İşlemler` çubuğu yandadır ve alt kenarı
  // örtmez.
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
  await openArticle();

  const resume = await find('Kaldığın yerden devam et');
  expect(shown(computedStyles(1280), resume)).toBe(true);

  const print = printStyles();

  expect(shown(print, resume)).toBe(false);
  expectArticleShown(print);
});
