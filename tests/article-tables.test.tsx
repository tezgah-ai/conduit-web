// add-article-tables unit test'leri. Gösterim <Markdown source="..." /> üzerinden; görünüm ise
// <App /> (BrowserRouter içinde), fetch ve public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır. jsdom yerleşim yapmaz; ölçülen, öğelere uygulanan stil değerleridir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Markdown } from '../src/Markdown';
import { computedStyles, contrast, rgb, type Side } from './css-cascade';

const body = [
  'Bir paragraf ve `kod`.',
  '',
  '- madde `kod`',
  '  - iç madde',
  '    - en içteki madde',
  '',
  '1. numaralı madde',
  '',
  '> alıntı satırı',
  '>',
  '> - alıntıdaki madde',
  '',
  '| Alan | Uzunluk |',
  '|---|---|',
  '| ad | 20 |',
  '| soyad | 30 |',
  '| unvan | 40 |',
].join('\n');

const article = {
  slug: 'tablolu-yazi',
  title: 'Tablolu yazı',
  description: 'Açıklama',
  body,
  tagList: [],
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anah', bio: null, image: null, following: false },
};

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
  if (path === `/api/articles/${article.slug}`) return json(200, { article });
  if (path === `/api/articles/${article.slug}/comments`) return json(200, { comments: [] });
  return json(404, { errors: { article: ['not found'] } });
}

function resetDocument() {
  const root = document.documentElement;
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
}

beforeEach(() => {
  localStorage.clear();
  resetDocument();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDocument();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const find = (selector: string) => {
  const element = document.querySelector(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const findAll = (selector: string) => {
  const elements = Array.from(document.querySelectorAll(selector));
  expect(elements.length, selector).toBeGreaterThan(0);
  return elements;
};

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
  await waitFor(() => find('.article-content p'));
}

function choose(group: 'Yazı boyutu' | 'Yazı tipi' | 'Zemin', name: string) {
  if (!screen.queryByRole('group', { name: group })) {
    fireEvent.click(screen.getByRole('button', { name: 'Okuma ayarları' }));
  }
  fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));
}

type Styles = ReturnType<typeof computedStyles>;

// Öğede ya da en yakın atasında bildirilen değer (kalıtılan özellikler için).
function inherited(styles: Styles, element: Element, property: string): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = styles.value(node, property);
    if (value !== undefined) return value;
  }
  return undefined;
}

const show = (...blocks: string[]) => render(<Markdown source={blocks.join('\n\n')} />).container;

const texts = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll(selector), (element) => element.textContent?.trim());

// --- 1.1: tablo gösterimi ---

test('[add-article-tables#1.1] every table is wrapped in its own .table-scroll element', () => {
  const table = '| a | b |\n|---|---|\n| c | d |';
  const container = show(table, 'Ara paragraf.', table, '> | e |\n> |---|\n> | f |');

  const tables = Array.from(container.querySelectorAll('table'));
  expect(tables).toHaveLength(3);
  const wrappers = tables.map((item) => item.closest('.table-scroll'));
  for (const wrapper of wrappers) expect(wrapper).not.toBeNull();
  expect(new Set(wrappers).size).toBe(3);
  expect(container.querySelectorAll('.table-scroll')).toHaveLength(3);
  expect(texts(container, '.table-scroll p')).toEqual([]);
});

// --- 1.2: hücrede güvenli gösterim ve hizalama ---

test('[add-article-tables#1.2] raw HTML in a cell stays plain text', () => {
  const container = show('| a | b |\n|---|---|\n| <b>ham</b> | <img src=x onerror=alert(1)> |');

  expect(texts(container, 'td')).toEqual(['<b>ham</b>', '<img src=x onerror=alert(1)>']);
  expect(container.querySelector('table b, table img')).toBeNull();
});

test('[add-article-tables#1.2] only safe addresses become links in cells', () => {
  const container = show(
    '| [başlık](javascript:x) | b |\n|---|---|\n' +
      '| [tıkla](javascript:window.__xss=3) | [belge](https://example.com/docs) |',
  );

  expect(texts(container, 'th')).toEqual(['başlık', 'b']);
  expect(texts(container, 'td')).toEqual(['tıkla', 'belge']);
  const links = Array.from(container.querySelectorAll('table a'));
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['https://example.com/docs']);
});

test('[add-article-tables#1.2] the alignment syntax aligns the header and body cells', () => {
  const container = show('| sol | orta | sağ |\n|:---|:---:|---:|\n| a | b | c |');
  const styles = computedStyles();

  for (const selector of ['th', 'td']) {
    const cells = Array.from(container.querySelectorAll(selector));
    expect(cells).toHaveLength(3);
    const alignment = cells.map(
      (cell) => styles.value(cell, 'text-align') ?? cell.getAttribute('align'),
    );
    expect(alignment.slice(1), selector).toEqual(['center', 'right']);
  }
});

// --- 1.3: çizgiler, dolgu ve yana kaydırma ---

// Öğenin verilen kenarında ekranda görünen çizginin kalınlığı; çizgi yoksa 0.
function lineWidth(styles: Styles, element: Element, side: Side): number {
  const style = styles.value(element, `border-${side}-style`);
  if (!style || /^(none|hidden|initial|unset)$/.test(style)) return 0;
  if (styles.borderColor(element, side)[3] === 0) return 0;
  const width = styles.value(element, `border-${side}-width`) ?? 'medium';
  const named: Record<string, number> = { thin: 1, medium: 3, thick: 5 };
  return named[width] ?? styles.length(element, `border-${side}-width`);
}

// Satırın üst ya da alt kenarını çizebilecek öğeler. Hücre dışındakilerin çizgisi yalnızca
// `border-collapse: collapse` iken görünür.
function edge(styles: Styles, row: Element, side: 'top' | 'bottom') {
  const table = row.closest('table')!;
  const owners: Element[] = Array.from(row.children);
  if (styles.value(table, 'border-collapse') === 'collapse') {
    owners.push(row);
    const section = row.parentElement!;
    const outer = side === 'top' ? section.firstElementChild : section.lastElementChild;
    if (section !== table && outer === row) owners.push(section);
  }
  return owners
    .map((element) => ({ element, side, width: lineWidth(styles, element, side) }))
    .filter((line) => line.width > 0);
}

// İki satır arasında görünen çizgiler.
const between = (styles: Styles, upper: Element, lower: Element) => [
  ...edge(styles, upper, 'bottom'),
  ...edge(styles, lower, 'top'),
];

test.each(['Beyaz', 'Gece'])(
  '[add-article-tables#1.3] on %s rows are separated only by visible horizontal lines',
  async (ground) => {
    await openArticle();
    choose('Zemin', ground);
    const theme = ground === 'Gece' ? 'dark' : 'light';
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-theme')).toBe(theme),
    );

    const styles = computedStyles(1280);
    const table = find('.article-content table');
    const rows = findAll('.article-content tr');
    expect(rows).toHaveLength(4);
    const ground_ = rgb(styles.visibleBackground(table));

    rows.slice(1).forEach((row, index) => {
      const lines = between(styles, rows[index], row);
      const label = `çizgi ${index + 1}`;
      expect(lines.length, label).toBeGreaterThan(0);
      // Başlığın altındaki çizgi 2 px, gövde satırlarının arasındakiler 1 px'tir.
      expect(Math.max(...lines.map((line) => line.width)), label).toBe(index === 0 ? 2 : 1);
      for (const line of lines) {
        expect(rgb(styles.borderColor(line.element, line.side)), label).not.toBe(ground_);
      }
    });

    // Dış çerçeve ve dikey çizgi yoktur.
    expect(edge(styles, rows[0], 'top')).toEqual([]);
    expect(edge(styles, rows[rows.length - 1], 'bottom')).toEqual([]);
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      expect(lineWidth(styles, table, side), side).toBe(0);
    }
    for (const element of findAll('.article-content :is(thead, tbody, tr, th, td)')) {
      expect(lineWidth(styles, element, 'left'), element.outerHTML).toBe(0);
      expect(lineWidth(styles, element, 'right'), element.outerHTML).toBe(0);
    }

    for (const cell of findAll('.article-content :is(th, td)')) {
      expect(
        contrast(styles.color(cell), styles.visibleBackground(cell)),
        cell.outerHTML,
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-article-tables#1.3] the header row is bold and cells are padded', async () => {
  await openArticle();
  const styles = computedStyles(1280);

  for (const cell of findAll('.article-content th')) {
    // Bildirilmemişse tarayıcının `th` varsayılanı kalındır.
    expect(styles.value(cell, 'font-weight') ?? 'bold').toMatch(/^(bold|bolder|[7-9]00)$/);
  }
  for (const cell of findAll('.article-content td')) {
    expect(inherited(styles, cell, 'font-weight') ?? 'normal').toMatch(/^(normal|400)$/);
  }
  for (const cell of findAll('.article-content :is(th, td)')) {
    expect(styles.length(cell, 'padding-top'), cell.outerHTML).toBeGreaterThan(0);
    expect(styles.length(cell, 'padding-bottom'), cell.outerHTML).toBeGreaterThan(0);
    expect(
      styles.length(cell, 'padding-left') + styles.length(cell, 'padding-right'),
      cell.outerHTML,
    ).toBeGreaterThan(0);
  }
});

test('[add-article-tables#1.3] a wide table scrolls in .table-scroll without breaking words', async () => {
  await openArticle();
  const styles = computedStyles(360);

  const wrapper = find('.article-content .table-scroll');
  const overflow = styles.value(wrapper, 'overflow-x') ?? styles.value(wrapper, 'overflow');
  expect(overflow ?? 'visible').toMatch(/^(auto|scroll)/);
  for (const cell of findAll('.article-content :is(th, td)')) {
    expect(inherited(styles, cell, 'overflow-wrap') ?? 'normal', cell.outerHTML).not.toBe(
      'anywhere',
    );
    expect(inherited(styles, cell, 'word-break') ?? 'normal', cell.outerHTML).not.toMatch(
      /break-all|break-word/,
    );
  }
});

// --- 1.4: yazı boyutu ve yazı tipi ---

const sized = [
  '.article-content li',
  '.article-content th',
  '.article-content td',
  '.article-content blockquote p',
  '.article-content blockquote li',
];

test.each([
  ['Küçük', -2],
  ['Normal', 0],
  ['Büyük', 2],
  ['En büyük', 4],
])(
  '[add-article-tables#1.4] %s gives lists, tables and quotes the paragraph size',
  async (name, step) => {
    await openArticle();
    choose('Yazı boyutu', name);

    for (const [width, base] of [
      [1280, 20],
      [900, 20],
      [899, 18],
      [390, 18],
    ]) {
      const styles = computedStyles(width);
      for (const element of sized.flatMap(findAll)) {
        const label = `${width} ${element.outerHTML}`;
        expect(styles.fontSize(element), label).toBeCloseTo(base + step, 1);
        expect(styles.lineHeight(element), label).toBeGreaterThanOrEqual((base + step) * 1.4);
      }
    }
  },
);

test('[add-article-tables#1.4] inline code is as large in a list as in a paragraph', async () => {
  await openArticle();

  for (const width of [1280, 390]) {
    const styles = computedStyles(width);
    expect(styles.fontSize(find('.article-content li code')), `${width}`).toBeCloseTo(
      styles.fontSize(find('.article-content p code')),
      1,
    );
  }
});

test('[add-article-tables#1.4] Düz also applies to the table and Tırnaklı restores it', async () => {
  await openArticle();
  const lastFamilies = () => {
    const styles = computedStyles();
    return findAll('.article-content :is(th, td)').map((cell) =>
      styles.fontFamily(cell).split(',').pop()!.trim().replace(/["']/g, ''),
    );
  };
  expect(new Set(lastFamilies())).toEqual(new Set(['serif']));

  choose('Yazı tipi', 'Düz');

  expect(new Set(lastFamilies())).toEqual(new Set(['sans-serif']));

  choose('Yazı tipi', 'Tırnaklı');

  expect(new Set(lastFamilies())).toEqual(new Set(['serif']));
});

// --- 1.5: yazdırma ---

// A4 kâğıdın CSS px genişliği.
const PAPER_WIDTH = 794;

test('[add-article-tables#1.5] cell text wraps so that the table fits the printed page', async () => {
  await openArticle();
  const print = computedStyles(PAPER_WIDTH, 'print');
  const table = find('.article-content table');
  const fixed = print.value(table, 'table-layout') === 'fixed';

  for (const cell of findAll('.article-content :is(th, td)')) {
    const label = cell.outerHTML;
    expect(inherited(print, cell, 'white-space') ?? 'normal', label).not.toMatch(/^(pre|nowrap)$/);
    // Uzun sözcük de sarılmalıdır; `break-word` sütunu yalnızca sabit tablo düzeninde daraltır.
    const wrap = inherited(print, cell, 'overflow-wrap') ?? 'normal';
    const wordBreak = inherited(print, cell, 'word-break') ?? 'normal';
    expect(
      wrap === 'anywhere' ||
        /break-all|break-word/.test(wordBreak) ||
        (fixed && wrap === 'break-word'),
      label,
    ).toBe(true);
    expect(print.fixedWidth(cell, 'min-width'), label).toBe(0);
  }
  expect(print.fixedWidth(table, 'min-width')).toBeLessThanOrEqual(PAPER_WIDTH);
});

// --- 1.6: büyük tablo ---

const LIMIT_MS = 10_000;
// Süre aşımı test timeout'una değil, süre assertion'ına takılsın.
const TIMEOUT_MS = 120_000;

// `columns` sütunlu başlık, ayırıcı satır ve `rows` tane `|a|` satırı.
const hugeTable = (columns: number, rows: number) =>
  [`${'|h'.repeat(columns)}|`, `${'|-'.repeat(columns)}|`, ...Array(rows).fill('|a|')].join('\n');

test.each([
  ['one 200 x 5000 table', [hugeTable(200, 5000)]],
  ['twenty 200 x 330 tables', Array<string>(20).fill(hugeTable(200, 330))],
  // Yaklaşık 200 KB, 6,5 milyondan çok hücre: sınır ayrıştırmadan sonra uygulanırsa yetişmez.
  ['a hundred 256 x 256 tables', Array<string>(100).fill(hugeTable(256, 256))],
])(
  '[add-article-tables#1.6] %s is rendered quickly with a bounded number of cells',
  (_name, blocks) => {
    const start = performance.now();
    const container = show(...blocks);
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(LIMIT_MS);
    expect(container.querySelector('table')).not.toBeNull();
    expect(container.querySelectorAll('th, td').length).toBeLessThan(200_000);
  },
  TIMEOUT_MS,
);

test('[add-article-tables#1.6] an ordinary long table is shown completely', () => {
  const row = (cell: string) => `|${Array(8).fill(cell).join('|')}|`;
  const container = show([row('h'), row('---'), ...Array(200).fill(row('a'))].join('\n'));

  expect(container.querySelectorAll('th')).toHaveLength(8);
  expect(container.querySelectorAll('td')).toHaveLength(1600);
});
