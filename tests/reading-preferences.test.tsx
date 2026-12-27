// add-reading-preferences unit test'leri. Uygulamaya index.html'deki ilk çizim öncesi script'ler,
// <App /> (BrowserRouter içinde), fetch, localStorage ve window.matchMedia üzerinden erişir.
// Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade) doğrulanır.
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, luminance, rgb } from './css-cascade';

const PAPER = 'rgb(246, 239, 223)';
const WHITE = 'rgb(255, 255, 255)';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const body = [
  'A paragraph with `inline code`.',
  '',
  '- bullet item',
  '',
  '1. numbered item',
  '',
  '# Heading one',
  '## Heading two',
  '### Heading three',
  '#### Heading four',
  '##### Heading five',
  '###### Heading six',
  '',
  '```',
  'block code',
  '```',
].join('\n');

const article = (slug: string, title: string) => ({
  slug,
  title,
  description: 'Ever wonder how?',
  body,
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anah', bio: null, image: null, following: false },
});

const dragon = article('how-to-train-your-dragon', 'How to train your dragon');
const phoenix = article('how-to-feed-your-phoenix', 'How to feed your phoenix');

const comment = {
  id: 1,
  body: 'Thank you so much!',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  author: { username: 'anah', bio: null, image: null, following: false },
};

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// Verilirse makalenin altında `Sıradaki yazı` bölümü görünür.
let nextArticle: ReturnType<typeof article> | null = null;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const path = url.pathname;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/user') return json(200, { user: jake });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  for (const item of [dragon, phoenix]) {
    if (path === `/api/articles/${item.slug}`) return json(200, { article: item });
    if (path === `/api/articles/${item.slug}/comments`) return json(200, { comments: [comment] });
    if (path === `/api/articles/${item.slug}/next` && nextArticle) {
      return json(200, { article: nextArticle });
    }
  }
  return json(404, { errors: { article: ['not found'] } });
}

// Cihazın renk tercihi (jsdom'da window.matchMedia yoktur).
function deviceScheme(scheme: 'light' | 'dark') {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: new RegExp(`prefers-color-scheme\\s*:\\s*${scheme}`).test(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

function resetDocument() {
  const root = document.documentElement;
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
}

// Tarayıcının sayfayı ilk çizmeden önce yaptığını yapar: index.html'deki <html> attribute'larını
// alır ve #root'tan önce gelen, render'ı bekleten script'leri `path` adresinde çalıştırır.
function beforeFirstPaint(path: string) {
  window.history.replaceState(null, '', path);
  const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
  const root = page.getElementById('root')!;
  resetDocument();
  for (const name of page.documentElement.getAttributeNames()) {
    document.documentElement.setAttribute(name, page.documentElement.getAttribute(name)!);
  }

  for (const script of Array.from(page.querySelectorAll('script'))) {
    const type = script.getAttribute('type');
    const blocking =
      (type === null || type === '' || type === 'text/javascript') &&
      !(script.hasAttribute('src') && (script.hasAttribute('defer') || script.hasAttribute('async')));
    const beforeRoot = Boolean(
      script.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    if (!blocking || !beforeRoot) continue;
    const src = script.getAttribute('src');
    const code = src
      ? readFileSync(`public/${src.replace(/^\//, '')}`, 'utf8')
      : (script.textContent ?? '');
    new Function(code)();
  }
}

const find = (selector: string) => {
  const element = document.querySelector(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const paragraph = '.article-content p';

// Sayfayı yükler; yeniden çağrılması sayfayı yenilemek gibidir (localStorage korunur).
async function openApp(path: string) {
  cleanup();
  vi.resetModules();
  beforeFirstPaint(path);
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

async function articleLoaded() {
  await waitFor(() => {
    find(paragraph);
    find('.card-text');
  });
}

async function openArticle(slug = dragon.slug) {
  await openApp(`/article/${slug}`);
  await articleLoaded();
}

const settingsButton = () => screen.getByRole('button', { name: 'Okuma ayarları' });
const openPanel = () => fireEvent.click(settingsButton());

type GroupName = 'Yazı boyutu' | 'Yazı tipi' | 'Zemin';
const group = (name: GroupName) => screen.getByRole('group', { name });
const option = (groupName: GroupName, name: string) =>
  within(group(groupName)).getByRole('button', { name });
const choose = (groupName: GroupName, name: string) => fireEvent.click(option(groupName, name));

const options: Record<GroupName, string[]> = {
  'Yazı boyutu': ['Küçük', 'Normal', 'Büyük', 'En büyük'],
  'Yazı tipi': ['Tırnaklı', 'Düz'],
  Zemin: ['Beyaz', 'Kâğıt', 'Gece'],
};

// Grupta yalnızca verilen butonun basılı olduğunu doğrular.
function expectPressed(groupName: GroupName, name: string) {
  for (const item of options[groupName]) {
    expect(option(groupName, item).getAttribute('aria-pressed'), item).toBe(String(item === name));
  }
}

const themeToggle = () => screen.getByRole('button', { name: 'Koyu tema' });
const theme = () => document.documentElement.getAttribute('data-theme');

const fontSize = (selector: string) => computedStyles().fontSize(find(selector));
const lastFamily = (selector: string) =>
  computedStyles()
    .fontFamily(find(selector))
    .split(',')
    .pop()!
    .trim()
    .replace(/["']/g, '');
const background = (selector: string) => rgb(computedStyles().visibleBackground(find(selector)));

// Makale sayfasının `.banner` alanı her zeminde kapak rengindedir (article-covers.test.tsx).
const pageSurfaces = ['body', 'nav.navbar', 'footer'];
const cardSurfaces = [
  '.card:not(.comment-form)',
  '.card:not(.comment-form) .card-footer',
  '.comment-form textarea',
];

beforeEach(() => {
  nextArticle = null;
  localStorage.clear();
  resetDocument();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  deviceScheme('light');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDocument();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

// 1.1: seçimleri okuma, saklama ve uygulama

test('[add-reading-preferences#1.1] each choice is stored under its key', async () => {
  await openArticle();
  openPanel();

  for (const [name, value] of [
    ['Küçük', 'small'],
    ['Büyük', 'large'],
    ['En büyük', 'xlarge'],
    ['Normal', 'normal'],
  ]) {
    choose('Yazı boyutu', name);
    expect(localStorage.getItem('reading-size')).toBe(value);
  }
  choose('Yazı tipi', 'Düz');
  expect(localStorage.getItem('reading-font')).toBe('sans');
  choose('Yazı tipi', 'Tırnaklı');
  expect(localStorage.getItem('reading-font')).toBe('serif');
  choose('Zemin', 'Kâğıt');
  expect(localStorage.getItem('paper')).toBe('on');
  expect(localStorage.getItem('theme')).toBe('light');
  choose('Zemin', 'Gece');
  expect(localStorage.getItem('theme')).toBe('dark');
  choose('Zemin', 'Beyaz');
  expect(localStorage.getItem('paper')).toBe('off');
  expect(localStorage.getItem('theme')).toBe('light');
});

test('[add-reading-preferences#1.1] stored choices are applied and shown in the panel', async () => {
  localStorage.setItem('reading-size', 'xlarge');
  localStorage.setItem('reading-font', 'sans');
  localStorage.setItem('paper', 'on');

  await openArticle();
  openPanel();

  expectPressed('Yazı boyutu', 'En büyük');
  expectPressed('Yazı tipi', 'Düz');
  expectPressed('Zemin', 'Kâğıt');
  expect(fontSize(paragraph)).toBeCloseTo(24, 1);
  expect(lastFamily(paragraph)).toBe('sans-serif');
  expect(background('body')).toBe(PAPER);
});

test('[add-reading-preferences#1.1] unknown stored values count as the defaults', async () => {
  localStorage.setItem('reading-size', 'dev');
  localStorage.setItem('reading-font', 'el-yazisi');
  localStorage.setItem('paper', 'mavi');

  await openArticle();
  openPanel();

  expectPressed('Yazı boyutu', 'Normal');
  expectPressed('Yazı tipi', 'Tırnaklı');
  expectPressed('Zemin', 'Beyaz');
  expect(fontSize(paragraph)).toBeCloseTo(20, 1);
  expect(lastFamily(paragraph)).toBe('serif');
  expect(background('body')).toBe(WHITE);
});

// 1.2: ilk çizimden önce uygulama

// React çalışmadan önce, makale sayfasının iskeleti üzerinde görünüm ölçülür.
function firstPaint(path: string) {
  beforeFirstPaint(path);
  document.body.innerHTML = `
    <div id="root">
      <nav class="navbar navbar-light"></nav>
      <div class="article-page">
        <div class="banner"><div class="container"><h1>Title</h1></div></div>
        <div class="container page">
          <div class="row article-content"><div class="col-md-12"><div>
            <p>Text</p><ul><li>Item</li></ul>
          </div></div></div>
        </div>
      </div>
      <footer></footer>
    </div>`;
}

test('[add-reading-preferences#1.2] index.html applies size, font and paper on an article address', () => {
  localStorage.setItem('reading-size', 'large');
  localStorage.setItem('reading-font', 'sans');
  localStorage.setItem('paper', 'on');

  firstPaint(`/article/${dragon.slug}`);

  expect(fontSize(paragraph)).toBeCloseTo(22, 1);
  expect(fontSize('.article-content li')).toBeCloseTo(18, 1);
  expect(lastFamily(paragraph)).toBe('sans-serif');
  for (const surface of pageSurfaces) expect(background(surface), surface).toBe(PAPER);
});

test.each(['/', '/login', '/settings'])(
  '[add-reading-preferences#1.2] index.html does not apply paper on %s',
  (path) => {
    localStorage.setItem('reading-size', 'large');
    localStorage.setItem('paper', 'on');

    firstPaint(path);
    // Script çalıştı: boyut seçimi uygulanmış, kâğıt zemin uygulanmamıştır.
    expect(fontSize(paragraph)).toBeCloseTo(22, 1);
    expect(background('body')).toBe(WHITE);
  },
);

test('[add-reading-preferences#1.2] index.html keeps the dark theme over stored paper', () => {
  localStorage.setItem('theme', 'dark');
  localStorage.setItem('paper', 'on');
  localStorage.setItem('reading-size', 'large');

  firstPaint(`/article/${dragon.slug}`);

  expect(fontSize(paragraph)).toBeCloseTo(22, 1);
  expect(theme()).toBe('dark');
  expect(luminance(computedStyles().visibleBackground(find('body')))).toBeLessThan(0.2);
});

// 1.3: buton ve panel

test('[add-reading-preferences#1.3] a visitor opens and closes the panel', async () => {
  await openArticle();
  expect(settingsButton().getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('group', { name: 'Yazı boyutu' })).toBeNull();

  openPanel();

  expect(settingsButton().getAttribute('aria-expanded')).toBe('true');
  for (const [name, items] of Object.entries(options) as [GroupName, string[]][]) {
    expect(computedStyles().displayed(group(name))).toBe(true);
    for (const item of items) expect(option(name, item).getAttribute('type')).toBe('button');
  }
  expectPressed('Yazı boyutu', 'Normal');
  expectPressed('Yazı tipi', 'Tırnaklı');
  expectPressed('Zemin', 'Beyaz');

  openPanel();

  expect(settingsButton().getAttribute('aria-expanded')).toBe('false');
  const closed = screen.queryByRole('group', { name: 'Yazı boyutu' });
  expect(closed === null || !computedStyles().displayed(closed)).toBe(true);
});

// 1.4: zemin ve tema aynı durumdur

test('[add-reading-preferences#1.4] Gece turns the navbar button on and Beyaz turns it off', async () => {
  await openArticle();
  openPanel();

  choose('Zemin', 'Gece');

  await waitFor(() => expect(theme()).toBe('dark'));
  expect(themeToggle().getAttribute('aria-pressed')).toBe('true');
  expectPressed('Zemin', 'Gece');

  choose('Zemin', 'Beyaz');

  await waitFor(() => expect(theme()).toBe('light'));
  expect(themeToggle().getAttribute('aria-pressed')).toBe('false');
  expectPressed('Zemin', 'Beyaz');
});

test('[add-reading-preferences#1.4] the navbar button updates the panel and paper comes back', async () => {
  await openArticle();
  openPanel();
  choose('Zemin', 'Kâğıt');

  fireEvent.click(themeToggle());

  await waitFor(() => expectPressed('Zemin', 'Gece'));
  expect(luminance(computedStyles().visibleBackground(find('body')))).toBeLessThan(0.2);

  fireEvent.click(themeToggle());

  await waitFor(() => expectPressed('Zemin', 'Kâğıt'));
  expect(background('body')).toBe(PAPER);
});

test('[add-reading-preferences#1.4] Kâğıt leaves the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  await openArticle();
  openPanel();
  expectPressed('Zemin', 'Gece');

  choose('Zemin', 'Kâğıt');

  await waitFor(() => expect(theme()).toBe('light'));
  expect(themeToggle().getAttribute('aria-pressed')).toBe('false');
  expectPressed('Zemin', 'Kâğıt');
  expect(background('body')).toBe(PAPER);
});

test('[add-reading-preferences#1.4] a dark device without a stored choice shows Gece', async () => {
  deviceScheme('dark');
  await openArticle();

  openPanel();

  expectPressed('Zemin', 'Gece');
});

// 1.5: yazı boyutu kademeleri

const sized = {
  paragraph,
  bullet: '.article-content ul li',
  numbered: '.article-content ol li',
  h1: '.article-content h1',
  h2: '.article-content h2',
  h3: '.article-content h3',
  h4: '.article-content h4',
  h5: '.article-content h5',
  h6: '.article-content h6',
  inlineCode: '.article-content p code',
  codeBlock: '.article-content pre code',
};

function measure() {
  const styles = computedStyles();
  return Object.entries(sized).map(([name, selector]) => ({
    name,
    size: styles.fontSize(find(selector)),
    line: styles.lineHeight(find(selector)),
  }));
}

test.each([
  ['Küçük', -2],
  ['Büyük', 2],
  ['En büyük', 4],
])(
  '[add-reading-preferences#1.5] %s changes every body text size by %i px',
  async (name, step) => {
    await openArticle();
    openPanel();
    const normal = measure();

    choose('Yazı boyutu', name);

    measure().forEach((item, index) => {
      expect(item.size, item.name).toBeCloseTo(normal[index].size + step, 1);
      // Satır yüksekliği yazıyla aynı yönde değişir.
      expect(Math.sign(item.line - normal[index].line), item.name).toBe(Math.sign(step));
    });
    expectPressed('Yazı boyutu', name);
  },
);

test('[add-reading-preferences#1.5] Normal is the default size, also after another step', async () => {
  await openArticle();
  openPanel();
  choose('Yazı boyutu', 'Küçük');
  expect(fontSize(paragraph)).toBeCloseTo(18, 1);

  choose('Yazı boyutu', 'Normal');

  expect(fontSize(paragraph)).toBeCloseTo(20, 1);
  expect(computedStyles().lineHeight(find(paragraph))).toBeCloseTo(32.4, 1);
  expect(fontSize('.article-content li')).toBeCloseTo(16, 1);
  expect(fontSize('.article-content h2')).toBeCloseTo(32, 1);
});

test('[add-reading-preferences#1.5] the largest step keeps a line height of at least 1.4', async () => {
  await openArticle();
  openPanel();

  choose('Yazı boyutu', 'En büyük');

  expect(fontSize(paragraph)).toBeCloseTo(24, 1);
  expect(computedStyles().lineHeight(find(paragraph))).toBeGreaterThanOrEqual(24 * 1.4);
});

test('[add-reading-preferences#1.5] the title and comments keep their size', async () => {
  await openArticle();
  openPanel();
  const title = fontSize('.banner h1');
  const commentText = fontSize('.card-text');

  choose('Yazı boyutu', 'En büyük');

  expect(fontSize(paragraph)).toBeCloseTo(24, 1);
  expect(fontSize('.banner h1')).toBe(title);
  expect(fontSize('.card-text')).toBe(commentText);
});

// 1.6: yazı tipi

test('[add-reading-preferences#1.6] Düz uses the page font in the body and Tırnaklı restores it', async () => {
  await openArticle();
  openPanel();
  const styles = computedStyles();
  const texts = [paragraph, '.article-content ul li', '.article-content ol li'];
  const before = texts.map((selector) => styles.fontFamily(find(selector)));
  const title = styles.fontFamily(find('.banner h1'));
  const commentText = styles.fontFamily(find('.card-text'));
  const pageFont = styles.fontFamily(document.body);

  choose('Yazı tipi', 'Düz');

  const sans = computedStyles();
  for (const selector of texts) {
    expect(sans.fontFamily(find(selector)), selector).toBe(pageFont);
  }
  expect(sans.fontFamily(find('.banner h1'))).toBe(title);
  expect(sans.fontFamily(find('.card-text'))).toBe(commentText);
  expectPressed('Yazı tipi', 'Düz');

  choose('Yazı tipi', 'Tırnaklı');

  const serif = computedStyles();
  expect(texts.map((selector) => serif.fontFamily(find(selector)))).toEqual(before);
  expect(lastFamily(paragraph)).toBe('serif');
  expectPressed('Yazı tipi', 'Tırnaklı');
});

// 1.7: kâğıt zemin

test('[add-reading-preferences#1.7] paper colours page, cards and form fields with readable text', async () => {
  localStorage.setItem('jwtToken', jake.token);
  await openArticle();
  await waitFor(() => find('.comment-form textarea'));
  openPanel();

  choose('Zemin', 'Kâğıt');

  const styles = computedStyles();
  for (const surface of pageSurfaces) expect(background(surface), surface).toBe(PAPER);
  for (const surface of cardSurfaces) {
    const color = styles.visibleBackground(find(surface));
    expect(rgb(color), surface).not.toBe(WHITE);
    expect(luminance(color), surface).toBeGreaterThan(0.5);
  }
  for (const text of ['.banner h1', paragraph, '.card-text']) {
    const element = find(text);
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      text,
    ).toBeGreaterThanOrEqual(4.5);
  }
  expect(theme()).toBe('light');
  expectPressed('Zemin', 'Kâğıt');

  choose('Zemin', 'Beyaz');

  expect(background('body')).toBe(WHITE);
});

test.each([
  ['Ana Sayfa', '/'],
  ['Giriş Yap', '/login'],
])(
  '[add-reading-preferences#1.7] following %s from a paper article removes the paper',
  async (link, path) => {
    await openArticle();
    openPanel();
    choose('Zemin', 'Kâğıt');
    expect(background('body')).toBe(PAPER);

    const navbar = within(find('nav.navbar') as HTMLElement);
    fireEvent.click(navbar.getByRole('link', { name: link }));

    await waitFor(() => {
      expect(window.location.pathname).toBe(path);
      expect(document.querySelector('.article-page')).toBeNull();
      expect(background('body')).toBe(WHITE);
    });
    for (const surface of pageSurfaces.filter((item) => document.querySelector(item))) {
      expect(background(surface), surface).not.toBe(PAPER);
    }
    expect(localStorage.getItem('paper')).toBe('on');
  },
);

test('[add-reading-preferences#1.7] an article opened after another page is on paper', async () => {
  localStorage.setItem('paper', 'on');
  localStorage.setItem('theme', 'light');

  await openApp('/login');
  await screen.findByRole('button', { name: 'Giriş Yap' });
  expect(background('body')).toBe(WHITE);

  // Sayfa yenilenmeden, uygulama içi gezinmeyle makaleye geçilir.
  window.history.pushState(null, '', `/article/${dragon.slug}`);
  fireEvent.popState(window);
  await articleLoaded();

  await waitFor(() => expect(background('body')).toBe(PAPER));
});

// 1.8: dar ekran. jsdom yerleşim yapmaz; panelde 360 px'i aşan sabit genişlik olmadığı doğrulanır.

test('[add-reading-preferences#1.8] nothing in the panel has a fixed width above 360 px', async () => {
  await openArticle();
  openPanel();

  let panel: Element = group('Yazı boyutu');
  while (!(panel.contains(group('Yazı tipi')) && panel.contains(group('Zemin')))) {
    panel = panel.parentElement!;
  }

  const styles = computedStyles(360);
  for (const element of [panel, ...Array.from(panel.querySelectorAll('*'))]) {
    expect(styles.fixedWidth(element, 'width'), element.outerHTML).toBeLessThanOrEqual(360);
    expect(styles.fixedWidth(element, 'min-width'), element.outerHTML).toBeLessThanOrEqual(360);
  }
});

// 1.9: seçimlerin yenileme ve sayfa değişimi boyunca korunması

test('[add-reading-preferences#1.9] size and font survive a reload and apply to another article', async () => {
  await openArticle();
  openPanel();
  choose('Yazı boyutu', 'Büyük');
  choose('Yazı tipi', 'Düz');

  await openArticle();
  await openArticle(phoenix.slug);

  expect(find('.banner h1').textContent).toBe(phoenix.title);
  expect(fontSize(paragraph)).toBeCloseTo(22, 1);
  expect(lastFamily(paragraph)).toBe('sans-serif');
  openPanel();
  expectPressed('Yazı boyutu', 'Büyük');
  expectPressed('Yazı tipi', 'Düz');
});

// fix-paper-border-visibility: kâğıt zeminde kenarlık ve ayraçlar

const PAPER_LINE = 'rgb(227, 217, 192)';

// Oturumlu kullanıcı; yorumu ve `Sıradaki yazı` bölümü olan makalede paneli açar.
async function openPanelWithAllLines() {
  localStorage.setItem('jwtToken', jake.token);
  nextArticle = phoenix;
  await openArticle();
  await waitFor(() => {
    find('.comment-form textarea');
    find('.next-article hr');
  });
  openPanel();
}

function settingsPanel() {
  let panel: Element = group('Yazı boyutu');
  while (!(panel.contains(group('Yazı tipi')) && panel.contains(group('Zemin')))) {
    panel = panel.parentElement!;
  }
  return panel;
}

// Ayraçların rengi ve kalınlığı, `öğe kenar` adıyla.
function lines() {
  const commentsRule = Array.from(document.querySelectorAll('.article-page hr')).filter(
    (element) => !element.closest('.next-article, .article-content'),
  );
  expect(commentsRule).toHaveLength(1);
  const card = '.card:not(.comment-form)';
  const targets: [string, Element, 'top' | 'bottom'][] = [
    ['panel top', settingsPanel(), 'top'],
    ['banner top', find('.banner'), 'top'],
    ['banner bottom', find('.banner'), 'bottom'],
    ['footer top', find('footer'), 'top'],
    ['next article hr', find('.next-article hr'), 'top'],
    ['comments hr', commentsRule[0], 'top'],
    ['comment card top', find(card), 'top'],
    ['comment card footer top', find(`${card} .card-footer`), 'top'],
  ];
  const styles = computedStyles();
  return targets.map(([name, element, side]) => ({
    name,
    color: rgb(styles.borderColor(element, side)),
    width: styles.value(element, `border-${side}-width`),
  }));
}

const onPaper = (before: ReturnType<typeof lines>) =>
  before.map((line) => ({ ...line, color: PAPER_LINE }));

test('[fix-paper-border-visibility#1.1] paper sets the darker --border tone for article page lines', async () => {
  await openArticle();
  openPanel();

  choose('Zemin', 'Kâğıt');

  const styles = computedStyles();
  expect(rgb(styles.borderColor(settingsPanel(), 'top'))).toBe(PAPER_LINE);
  // `--border` kullanan öteki çizgiler: etiket ve işlem çubuğu butonu.
  expect(rgb(styles.borderColor(find('.tag-list .tag-outline'), 'top'))).toBe(PAPER_LINE);
  expect(rgb(styles.borderColor(settingsButton(), 'top'))).toBe(PAPER_LINE);
});

test('[fix-paper-border-visibility#1.2] on paper the separators take the paper tone and keep their width', async () => {
  await openPanelWithAllLines();
  const white = lines();

  choose('Zemin', 'Kâğıt');

  expect(lines()).toEqual(onPaper(white));
});

test('[fix-paper-border-visibility#1.3] Beyaz and Gece keep their own line colours after paper', async () => {
  await openPanelWithAllLines();
  choose('Zemin', 'Gece');
  await waitFor(() => expect(theme()).toBe('dark'));
  const night = lines();
  choose('Zemin', 'Beyaz');
  await waitFor(() => expect(theme()).toBe('light'));
  const white = lines();
  for (const line of [...white, ...night]) expect(line.color, line.name).not.toBe(PAPER_LINE);

  choose('Zemin', 'Kâğıt');
  expect(lines()).toEqual(onPaper(white));

  choose('Zemin', 'Beyaz');
  expect(lines()).toEqual(white);

  choose('Zemin', 'Kâğıt');
  choose('Zemin', 'Gece');
  await waitFor(() => expect(theme()).toBe('dark'));
  expect(lines()).toEqual(night);
});
