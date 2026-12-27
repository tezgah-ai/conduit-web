// add-article-print unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom yazdırma yapmadığı için baskı görünümü, stil
// dosyasının `print` media'da sayfanın öğelerine uygulanan kurallarından hesaplanır.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, luminance, rgb, type Rgba } from './css-cascade';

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

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

const longLine = 'x'.repeat(300);

// Makalenin yazarı jake'tir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: [
    'Giriş paragrafı.',
    '## Nefes ateşi',
    '- Birinci madde',
    '> Bir alıntı',
    'Satır içi `kod` örneği.',
    '```\n' + longLine + '\n```',
    'Son paragraf.',
  ].join('\n\n'),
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = {
  id: 1,
  body: 'Harika bir yazı',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const nextArticle = {
  ...dragon,
  slug: 'next-dragon',
  title: 'Sonraki ejderha',
  description: 'Sonraki açıklama',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article = dragon;
let user: User | null = null;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const path = `/api/articles/${article.slug}`;
  if (method !== 'GET') return json(500, {});
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && user) return json(200, { user });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (url.pathname === '/api/articles/feed') return json(200, { articles: [], articlesCount: 0 });
  if (url.pathname === path) return json(200, { article });
  if (url.pathname === `${path}/comments`) return json(200, { comments: [comment] });
  if (url.pathname === `${path}/next`) return json(200, { article: nextArticle });
  if (url.pathname === `${path}/reads`) return json(200, { readCount: 7 });
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  user = null;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  // 1280 px genişliğinde bir görünüm: İçindekiler açık durur.
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)/.exec(query);
    return {
      media: query,
      matches: Boolean(min) && 1280 >= Number(min![1]),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
  // Okuma çizgisi çizilsin diye gövdeye ekrandan uzun bir ölçü verilir.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 700,
    bottom: 5000,
    width: 700,
    height: 5000,
    toJSON: () => ({}),
  });
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function signedIn(account: User) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

let navigateTo: (path: string) => unknown;

const find = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector)!;

async function openArticle() {
  window.history.replaceState(null, '', `/article/${article.slug}`);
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
  // Sayfanın tamamı yüklenene kadar beklenir.
  await waitFor(() => {
    const text = document.body.textContent ?? '';
    expect(text).toContain('Son paragraf.');
    expect(text).toContain('API 0.1.0');
    expect(document.querySelector('.article-toc')).not.toBeNull();
    if (!article.draft) {
      expect(text).toContain(comment.body);
      expect(text).toContain(nextArticle.title);
    }
    if (user) {
      expect(document.querySelector(`.navbar a[href="/profile/${user.username}"]`)).not.toBeNull();
    }
  });
}

type Styles = ReturnType<typeof computedStyles>;

// `display: none` alt öğeleri de gizler; `visibility` ise en yakın bildirimden miras alınır.
function shown(styles: Styles, element: Element): boolean {
  let visibility: string | undefined;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || styles.value(node, 'display') === 'none') return false;
    visibility ??= styles.value(node, 'visibility');
  }
  return visibility !== 'hidden' && visibility !== 'collapse';
}

const squash = (text: string) => text.replace(/\s+/g, '');

// Kâğıda çıkan bütün yazı, sayfadaki sırasıyla.
function printedText(styles: Styles) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement!;
    if (!parent.closest('script, style') && shown(styles, parent)) text += node.textContent;
  }
  return squash(text);
}

const onlyTitleAuthorBody = () =>
  squash(`${article.title}${article.author.username}${find('.article-content').textContent}`);

// Gövde dışında yazısı olmadan da kâğıtta yer kaplayan öğeler.
const printedExtras = (styles: Styles) =>
  Array.from(
    document.querySelectorAll(
      'img, input, textarea, button, hr, svg, dialog[open], [role="progressbar"], footer, .navbar',
    ),
  )
    .filter((element) => !element.closest('.article-content') && shown(styles, element))
    .map((element) => element.outerHTML.slice(0, 80));

function expectOnlyTitleAuthorBodyPrinted() {
  for (const width of [700, 1280]) {
    const styles = computedStyles(width, 'print');
    expect(printedText(styles)).toBe(onlyTitleAuthorBody());
    expect(printedExtras(styles)).toEqual([]);
  }
}

// 1.1: gizlenen ve görünür kalan öğeler

test('[add-article-print#1.1] a visitor prints only the title, the author and the body', async () => {
  await openArticle();
  expect(screen.queryByRole('progressbar')).not.toBeNull();

  expectOnlyTitleAuthorBodyPrinted();
});

test('[add-article-print#1.1] the reading panel and the copy notice of a reader are not printed', async () => {
  signedIn(anna);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  });
  await openArticle();
  fireEvent.click(screen.getByRole('button', { name: 'Linki Kopyala' }));
  await waitFor(() => expect(document.querySelector('.article-toast')).not.toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Okuma ayarları' }));
  expect(screen.queryByRole('group', { name: 'Yazı boyutu' })).not.toBeNull();

  expectOnlyTitleAuthorBodyPrinted();
});

test('[add-article-print#1.1] the author tools, errors and dialog are not printed', async () => {
  signedIn(jake);
  await openArticle();
  await waitFor(() => expect(document.body.textContent).toContain('7 okuyucu'));
  // Sabitleme isteği başarısız olur ve hata listesi çıkar.
  fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
  fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Sabitle' }));
  await waitFor(() => expect(document.querySelector('.error-messages')).not.toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
  fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Sil' }));
  expect(document.querySelector('dialog[open]')).not.toBeNull();

  expectOnlyTitleAuthorBodyPrinted();
});

test('[add-article-print#1.1] the draft label and the publish time are not printed', async () => {
  article = { ...dragon, draft: true, publishAt: '2027-01-15T09:00:00.000Z' };
  signedIn(jake);
  await openArticle();
  expect(document.querySelector('.article-page .banner')!.textContent).toContain('Taslak');

  expectOnlyTitleAuthorBodyPrinted();
});

test('[add-article-print#1.1] the print rules apply only to the article page', async () => {
  await openArticle();
  expect(shown(computedStyles(700, 'print'), find('.navbar'))).toBe(false);

  navigateTo('/');
  await waitFor(() => expect(document.querySelector('.home-page')).not.toBeNull());

  const styles = computedStyles(700, 'print');
  expect(shown(styles, find('.navbar'))).toBe(true);
  expect(shown(styles, find('footer'))).toBe(true);
  expect(shown(styles, find('.home-page'))).toBe(true);
});

// 1.2: baskının zemin ve yazı renkleri

const WHITE = 'rgb(255, 255, 255)';
const ON_WHITE = [
  '.article-page h1',
  '.article-page .banner a.author',
  '.article-content p',
  '.article-content h2',
  '.article-content li',
  '.article-content blockquote p',
];
const CODE = ['.article-content p code', '.article-content pre code'];
const PAPER_WHITE: Rgba = [255, 255, 255, 1];

function expectDarkTextOnWhite() {
  const styles = computedStyles(700, 'print');
  for (const selector of ON_WHITE) {
    const element = find(selector);
    expect(rgb(styles.visibleBackground(element)), selector).toBe(WHITE);
    expect(contrast(styles.color(element), PAPER_WHITE), selector).toBeGreaterThanOrEqual(4.5);
  }
  for (const selector of CODE) {
    const element = find(selector);
    const background = styles.visibleBackground(element);
    expect(luminance(background), selector).toBeGreaterThan(0.7);
    expect(contrast(styles.color(element), background), selector).toBeGreaterThanOrEqual(4.5);
  }
  // Zemini boyanmamış sayfada koyu `color-scheme` tuvali koyu çizdirir.
  const painted = [document.body, document.documentElement].some(
    (element) => styles.background(element)[3] > 0,
  );
  if (!painted) {
    expect(styles.value(document.documentElement, 'color-scheme') ?? 'light').not.toBe('dark');
  }
}

test.each([
  ['the dark theme', 'dark', 'off'],
  ['the dark theme with the paper choice stored', 'dark', 'on'],
  ['the paper background', 'light', 'on'],
])('[add-article-print#1.2] %s prints dark text on white', async (_case, theme, paper) => {
  localStorage.setItem('theme', theme);
  localStorage.setItem('paper', paper);
  await openArticle();
  expect(rgb(computedStyles(700).visibleBackground(find('.article-content p')))).not.toBe(WHITE);

  expectDarkTextOnWhite();
});

// 1.3: uzun satır ve sayfa genişliği

// Öğeden köke doğru ilk bildirilen değer.
function inherited(styles: Styles, element: Element, properties: string[]) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

test('[add-article-print#1.3] a long code line wraps in print', async () => {
  await openArticle();
  const code = find('.article-content pre code');
  const pre = find('.article-content pre');
  const styles = computedStyles(700, 'print');

  // Bildirilmemiş `white-space`, `pre` öğesinde tarayıcının varsayılanı olan `pre`dir.
  const whiteSpace =
    styles.value(code, 'white-space') ?? styles.value(pre, 'white-space') ?? 'pre';
  expect(['pre-wrap', 'break-spaces']).toContain(whiteSpace);
  const breaksWords =
    ['anywhere', 'break-word'].includes(
      inherited(styles, code, ['overflow-wrap', 'word-wrap']) ?? '',
    ) || ['break-all', 'break-word'].includes(inherited(styles, code, ['word-break']) ?? '');
  expect(breaksWords).toBe(true);
});

test.each([700, 1280])(
  '[add-article-print#1.3] nothing printed stays fixed, sticky or scrollable at %i px',
  async (width) => {
    await openArticle();
    const styles = computedStyles(width, 'print');

    const boxes = Array.from(document.querySelectorAll('html, body, body *'))
      .filter((element) => shown(styles, element))
      .filter(
        (element) =>
          ['fixed', 'sticky'].includes(styles.value(element, 'position') ?? '') ||
          ['overflow-x', 'overflow-y'].some((property) =>
            ['auto', 'scroll'].includes(styles.value(element, property) ?? ''),
          ),
      )
      .map((element) => `${element.tagName} ${element.getAttribute('class') ?? ''}`);

    expect(boxes).toEqual([]);
  },
);

test('[add-article-print#1.3] the body uses the page width in print', async () => {
  await openArticle();
  const styles = computedStyles(700, 'print');
  const full = [undefined, 'none', 'auto', '100%', 'initial'];

  for (let node: Element | null = find('.article-content'); node; node = node.parentElement) {
    const name = `${node.tagName} ${node.getAttribute('class') ?? ''}`;
    expect(full, `${name} width`).toContain(styles.value(node, 'width'));
    expect(full, `${name} max-width`).toContain(styles.value(node, 'max-width'));
  }
});

// 1.4: baskı görünümü ile ekran görünümü birlikte

test('[add-article-print#1.4] print hides the page chrome and the screen stays as before', async () => {
  localStorage.setItem('theme', 'dark');
  await openArticle();
  const chrome = [
    '.navbar',
    '.article-toolbar',
    '.article-toc',
    '.article-description',
    '.tag-list',
    '.next-article',
    '.card-text',
    'footer',
  ];
  const content = ['.article-page h1', '.article-page .banner a.author', '.article-content p'];

  const print = computedStyles(700, 'print');
  for (const selector of chrome) expect(shown(print, find(selector)), selector).toBe(false);
  for (const selector of content) expect(shown(print, find(selector)), selector).toBe(true);

  for (const width of [700, 1280]) {
    const styles = computedStyles(width);
    for (const selector of [...chrome, ...content]) {
      expect(shown(styles, find(selector)), selector).toBe(true);
    }
    expect(rgb(styles.visibleBackground(find('.article-content p')))).toBe('rgb(23, 24, 26)');
    expect(styles.value(find('.article-content pre'), 'overflow-x')).toBe('auto');
    expect(styles.value(find('.article-content pre'), 'white-space')).toBeUndefined();
  }
  expect(computedStyles(700).value(find('.article-toolbar'), 'position')).toBe('fixed');
});
