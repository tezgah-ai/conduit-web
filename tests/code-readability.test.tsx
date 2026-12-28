// improve-code-readability unit test'leri. Uygulamaya <App /> (BrowserRouter içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır. jsdom yerleşim yapmaz; ölçülen, öğelere uygulanan stil değerleridir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, rgb } from './css-cascade';

const LIGHT = 'rgb(241, 243, 240)';
const DARK = 'rgb(29, 33, 31)';
const PAPER = 'rgb(235, 226, 205)';

const body = [
  'Bir paragraf ve `satır içi kod`.',
  '',
  '## Başlıkta `kod`',
  '',
  '- maddede `kod`',
  '',
  '> alıntıda `kod`',
  '',
  '| Alan |',
  '|---|',
  '| `kod` |',
  '',
  `Uzun: \`${'x'.repeat(200)}\``,
  '',
  '```',
  'y'.repeat(300),
  '```',
].join('\n');

const article = {
  slug: 'kodlu-yazi',
  title: 'Kodlu yazı',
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
  await waitFor(() => find('.article-content pre code'));
}

function choose(group: 'Yazı boyutu' | 'Zemin', name: string) {
  if (!screen.queryByRole('group', { name: group })) {
    fireEvent.click(screen.getByRole('button', { name: 'Okuma ayarları' }));
  }
  fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));
}

async function chooseGround(name: 'Beyaz' | 'Kâğıt' | 'Gece') {
  choose('Zemin', name);
  const theme = name === 'Gece' ? 'dark' : 'light';
  await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe(theme));
}

type Styles = ReturnType<typeof computedStyles>;

// `code` dışındaki öğeler için: `pre` blokları ve `pre` içinde olmayan `code` öğeleri.
const blocks = () => findAll('.article-content pre');
const inlineCodes = () => findAll('.article-content code').filter((code) => !code.closest('pre'));

function expectCodeGround(color: string) {
  const styles = computedStyles(1280);
  for (const element of [...blocks(), ...inlineCodes()]) {
    const label = element.outerHTML.slice(0, 80);
    const background = styles.background(element);
    expect(background[3], label).toBe(1);
    expect(rgb(background), label).toBe(color);
    expect(contrast(styles.color(element), background), label).toBeGreaterThanOrEqual(4.5);
  }
  for (const code of findAll('.article-content pre code')) {
    expect(styles.background(code)[3], 'pre code').toBe(0);
    expect(contrast(styles.color(code), styles.visibleBackground(code))).toBeGreaterThanOrEqual(4.5);
  }
}

// --- 1.1: zemin, iç boşluk ve köşe ---

test.each([
  ['Beyaz', LIGHT],
  ['Gece', DARK],
  ['Kâğıt', PAPER],
] as const)(
  '[improve-code-readability#1.1] on %s code blocks and inline code have their own ground',
  async (ground, color) => {
    await openArticle();

    await chooseGround(ground);

    expectCodeGround(color);
  },
);

test('[improve-code-readability#1.1] a stored paper choice does not override the dark code ground', async () => {
  localStorage.setItem('theme', 'dark');
  localStorage.setItem('paper', 'on');
  await openArticle();
  await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));

  expectCodeGround(DARK);
});

test('[improve-code-readability#1.1] code is padded and rounded, pre code adds no padding', async () => {
  await openArticle();
  const styles = computedStyles(1280);
  const padding = (element: Element, side: string) => styles.length(element, `padding-${side}`);

  for (const element of [...blocks(), ...inlineCodes()]) {
    const label = element.outerHTML.slice(0, 80);
    expect(padding(element, 'left'), label).toBeGreaterThan(0);
    expect(padding(element, 'right'), label).toBeGreaterThan(0);
    expect(styles.length(element, 'border-top-left-radius'), label).toBeGreaterThan(0);
  }
  for (const pre of blocks()) {
    expect(padding(pre, 'top')).toBeGreaterThan(0);
    expect(padding(pre, 'bottom')).toBeGreaterThan(0);
  }
  for (const code of findAll('.article-content pre code')) {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(padding(code, side), side).toBe(0);
    }
  }
});

// --- 1.2: kod yazısının boyutu ---

const steps: [string, number][] = [
  ['Küçük', -2],
  ['Normal', 0],
  ['Büyük', 2],
  ['En büyük', 4],
];

test.each(steps)(
  '[improve-code-readability#1.2] %s sets the code block size and line height',
  async (name, step) => {
    await openArticle();
    choose('Yazı boyutu', name);

    for (const width of [1280, 390]) {
      const styles = computedStyles(width);
      const code = find('.article-content pre code');
      expect(styles.fontSize(code), `${width}`).toBeCloseTo(15 + step, 1);
      expect(styles.lineHeight(code), `${width}`).toBeGreaterThanOrEqual((15 + step) * 1.4);
    }
  },
);

test.each(steps)(
  '[improve-code-readability#1.2] %s keeps inline code at 0.875 of the surrounding text plus the step',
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
      for (const selector of ['p code', 'li code', 'blockquote code', 'td code']) {
        expect(
          styles.fontSize(find(`.article-content ${selector}`)),
          `${width} ${selector}`,
        ).toBeCloseTo(base * 0.875 + step, 1);
      }
    }
  },
);

// --- 1.3: uzun satır ve yazdırma ---

// Öğede ya da atasında bildirilen değer; `pre` için tarayıcının varsayılanı `white-space: pre`'dir.
function inherited(styles: Styles, element: Element, property: string): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = styles.value(node, property);
    if (value !== undefined) return value;
    if (property === 'white-space' && node.tagName === 'PRE') return 'pre';
  }
  return undefined;
}

test.each([1280, 360])(
  '[improve-code-readability#1.3] at %i px long lines scroll in the block and long inline code wraps',
  async (width) => {
    await openArticle();
    const styles = computedStyles(width);

    const pre = find('.article-content pre');
    expect(styles.value(pre, 'overflow-x') ?? styles.value(pre, 'overflow')).toMatch(
      /^(auto|scroll)/,
    );
    expect(inherited(styles, find('.article-content pre code'), 'white-space')).toMatch(
      /^(pre|nowrap)$/,
    );

    for (const code of inlineCodes().filter((item) => item.textContent!.length === 200)) {
      expect(inherited(styles, code, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
      expect(
        inherited(styles, code, 'overflow-wrap') === 'anywhere' ||
          /break-all|break-word/.test(inherited(styles, code, 'word-break') ?? ''),
      ).toBe(true);
    }
  },
);

test.each(['Beyaz', 'Kâğıt', 'Gece'] as const)(
  '[improve-code-readability#1.3] printing from %s has no code ground and wraps long lines',
  async (ground) => {
    await openArticle();
    await chooseGround(ground);
    // A4 kâğıdın CSS px genişliği.
    const print = computedStyles(794, 'print');

    for (const element of [...blocks(), ...findAll('.article-content code')]) {
      expect(print.background(element)[3], element.outerHTML.slice(0, 80)).toBe(0);
    }
    expect(inherited(print, find('.article-content pre code'), 'white-space')).toMatch(
      /pre-wrap|pre-line|break-spaces/,
    );
  },
);

// --- 1.4: zemin, boyut ve taşma bir arada ---

test('[improve-code-readability#1.4] inline code in a heading is sized and grounded like other code', async () => {
  await openArticle();

  for (const [name, step] of steps) {
    choose('Yazı boyutu', name);
    const styles = computedStyles(1280);
    const code = find('.article-content h2 code');
    // Başlık `Normal`de 32 px'tir.
    expect(styles.fontSize(code), name).toBeCloseTo(32 * 0.875 + step, 1);
    expect(rgb(styles.background(code)), name).toBe(LIGHT);
  }
});
