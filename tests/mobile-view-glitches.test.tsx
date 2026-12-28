// fix-mobile-view-glitches unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade,
// ./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, type Rgba } from './css-cascade';
import { styleOf } from './styles-cascade';

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

const LONG_TITLE = 'a'.repeat(100);

const article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const makeComment = (liked: boolean, likesCount: number) => ({
  id: 1,
  body: 'jake yorumu',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  likesCount,
  liked,
  author: article.author,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let seriesNames: string[];
let comment: ReturnType<typeof makeComment>;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const { pathname } = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const commentsPath = `/api/articles/${article.slug}/comments`;
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user: anna });
  if (pathname === '/api/tags') return json({ tags: [] });
  if (pathname === '/api/user/series') return json({ series: seriesNames });
  if (pathname === '/api/user/article-stats') {
    const row = {
      slug: 'uzun-baslik',
      title: LONG_TITLE,
      readCount: 12,
      favoritesCount: 3,
      commentsCount: 4,
    };
    return json({ articles: [row], articlesCount: 1 });
  }
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (pathname === `/api/articles/${article.slug}`) return json({ article });
  if (pathname === commentsPath) return json({ comments: [comment] });
  if (pathname === `${commentsPath}/1/like`) {
    const liked = method === 'POST';
    comment = makeComment(liked, liked ? 1 : 0);
    return json({ comment });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

// Testin değiştirdiği tarayıcı özellikleri; test bitince eski hâline döner.
let restores: (() => void)[] = [];

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const previous = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (previous) Object.defineProperty(target, name, previous);
    else Reflect.deleteProperty(target, name);
  });
}

beforeEach(() => {
  seriesNames = ['Go dersleri', 'Rust notları', 'Python günlüğü'];
  comment = makeComment(false, 0);
  localStorage.clear();
  localStorage.setItem('jwtToken', anna.token);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  for (const restore of restores.reverse()) restore();
  restores = [];
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function find<T extends Element = HTMLElement>(selector: string): Promise<T> {
  return waitFor(() => {
    const element = document.querySelector<T>(selector);
    expect(element, selector).not.toBeNull();
    return element!;
  });
}

// --- 1.1: istatistik tablosu --------------------------------------------------------------------

test('[fix-mobile-view-glitches#1.1] at 360 px header and number cells do not break words while the long title still wraps', async () => {
  await openApp('/stats');
  const table = (await screen.findByRole('table', {}, { timeout: 3000 })) as HTMLTableElement;
  const style = (element: Element, property: string) => styleOf(element, property, { width: 360 });
  const breaksWords = (element: Element) =>
    style(element, 'white-space') !== 'nowrap' &&
    (style(element, 'overflow-wrap') === 'anywhere' ||
      /^(break-all|break-word)$/.test(style(element, 'word-break') ?? ''));

  const headers = within(table).getAllByRole('columnheader');
  expect(headers.map((header) => header.textContent?.trim())).toEqual([
    'Yazı',
    'Okunma',
    'Beğeni',
    'Yorum',
  ]);
  for (const header of headers) {
    expect(breaksWords(header), header.textContent ?? '').toBe(false);
  }
  const numbers = Array.from(table.querySelectorAll('tbody td')).slice(1);
  expect(numbers.map((cell) => cell.textContent?.trim())).toEqual(['12', '3', '4']);
  for (const cell of numbers) {
    expect(breaksWords(cell), cell.textContent ?? '').toBe(false);
  }

  const link = within(table).getByRole('link', { name: LONG_TITLE });
  expect(style(link, 'white-space') ?? 'normal').not.toMatch(/^(nowrap|pre)$/);
  expect(breaksWords(link)).toBe(true);
});

// --- 1.2: seri önerileri ------------------------------------------------------------------------

// jsdom yerleşim yapmaz. 360x740 px ekran modeli: seri alanı 44 px'tir, yayımla çubuğu ekranın
// altındaki 125 px'e yapışıktır, her öneri 44 px'tir. Sayfayı kaydırmak (scrollIntoView, scrollTo,
// scrollBy, scrollTop), listeyi yukarı açmak ya da yüksekliğini sınırlamak modele yansır.
const SCREEN = 740;
const BAR_TOP = 615;
const ROW = 44;

type Box = { top: number; bottom: number; height: number };

const box = (top: number, height: number): Box => ({ top, bottom: top + height, height });

// px, rem, vh, %, calc(), min(), max() içeren uzunluk; bildirilmemiş, `auto` ya da `none` ise
// undefined.
function pixels(value: string | undefined, percentBase: number): number | undefined {
  if (!value || /^(auto|none|initial|unset)$/.test(value)) return undefined;
  const expression = value
    .replace(/env\([^()]*\)/g, '0px')
    .replace(/(\d*\.?\d+)[dsl]?vh/g, (_, n) => String((Number(n) * SCREEN) / 100))
    .replace(/(\d*\.?\d+)rem/g, (_, n) => String(Number(n) * 16))
    .replace(/(\d*\.?\d+)%/g, (_, n) => String((Number(n) * percentBase) / 100))
    .replace(/px/g, '')
    .replace(/calc\(/g, '(')
    .replace(/(min|max)\(/g, 'Math.$1(');
  if (!/^(Math\.min|Math\.max|[\d\s.+\-*/(),])+$/.test(expression)) return undefined;
  return Function(`return (${expression});`)() as number;
}

function installEditorScreen(inputTop: number) {
  const start = 600;
  let scrollY = start;
  const documentTop = start + inputTop;
  const move = (next: number) => {
    scrollY = Math.max(0, next);
  };
  const css = (element: Element, property: string) => styleOf(element, property, { width: 360 });

  const fieldBox = () => box(documentTop - scrollY, ROW);

  function listBox(list: Element): Box {
    const field = fieldBox();
    const natural = list.querySelectorAll('[role="option"]').length * ROW + 2;
    const limit = (property: string) => pixels(css(list, property), SCREEN) ?? Infinity;
    const top = css(list, 'top');
    const bottom = css(list, 'bottom');
    const position = css(list, 'position') ?? 'static';
    const fixed = position === 'fixed';
    const base = fixed ? SCREEN : field.height;
    const from = pixels(top, base);
    const to = pixels(bottom, base);
    const height = Math.max(
      0,
      Math.min(
        natural,
        limit('max-height'),
        limit('height'),
        from !== undefined && to !== undefined ? base - from - to : Infinity,
      ),
    );
    const marginTop = pixels(css(list, 'margin-top'), 0) ?? 0;
    const marginBottom = pixels(css(list, 'margin-bottom'), 0) ?? 0;
    if (position === 'static' || position === 'relative') {
      return box(field.bottom + marginTop, height);
    }
    const origin = fixed ? box(0, SCREEN) : field;
    if (from !== undefined) return box(origin.top + from + marginTop, height);
    if (to !== undefined) return box(origin.bottom - to - marginBottom - height, height);
    return box(field.bottom + marginTop, height);
  }

  function boxOf(element: Element): Box | null {
    if (element.matches('input[name="series"], .series-field')) return fieldBox();
    if (element.matches('.series-suggestions')) return listBox(element);
    if (element.closest('.publish-bar')) return box(BAR_TOP, SCREEN - BAR_TOP);
    const list = element.closest('.series-suggestions');
    if (list) {
      const option = element.closest('[role="option"]')!;
      const index = Array.from(list.querySelectorAll('[role="option"]')).indexOf(option);
      return box(listBox(list).top + index * ROW - list.scrollTop, ROW);
    }
    return null;
  }

  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      const { top, bottom, height } = boxOf(this) ?? box(0, 0);
      return { x: 12, y: top, top, bottom, left: 12, right: 348, width: 336, height };
    },
  });
  override(HTMLElement.prototype, 'offsetHeight', {
    get(this: HTMLElement) {
      return boxOf(this)?.height ?? 0;
    },
  });
  override(Element.prototype, 'clientHeight', {
    get(this: Element) {
      return this === document.documentElement ? SCREEN : (boxOf(this)?.height ?? 0);
    },
  });
  override(Element.prototype, 'scrollHeight', {
    get(this: Element) {
      if (this.matches('.series-suggestions')) {
        return this.querySelectorAll('[role="option"]').length * ROW;
      }
      return boxOf(this)?.height ?? 0;
    },
  });
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value(this: Element, options?: boolean | ScrollIntoViewOptions) {
      // Listenin içindeki öneriler listenin kendi kaydırmasıdır.
      if (this.matches('.series-suggestions *')) return;
      const rect = boxOf(this);
      if (!rect) return;
      const margin = (element: Element, name: string, side: 'top' | 'bottom') => {
        const short = css(element, name)?.split(/\s+/);
        const block = css(element, `${name}-block`)?.split(/\s+/);
        const value =
          css(element, `${name}-${side}`) ??
          (side === 'top' ? block?.[0] : (block?.[1] ?? block?.[0])) ??
          (side === 'top' ? short?.[0] : (short?.[2] ?? short?.[0]));
        return pixels(value, SCREEN) ?? 0;
      };
      const upper = margin(document.documentElement, 'scroll-padding', 'top');
      const lower = SCREEN - margin(document.documentElement, 'scroll-padding', 'bottom');
      const top = rect.top - margin(this, 'scroll-margin', 'top');
      const bottom = rect.bottom + margin(this, 'scroll-margin', 'bottom');
      const block =
        typeof options === 'object' ? (options.block ?? 'start') : options === false ? 'end' : 'start';
      let delta = 0;
      if (block === 'start') delta = top - upper;
      else if (block === 'end') delta = bottom - lower;
      else if (block === 'center') delta = (top + bottom - upper - lower) / 2;
      else if (top < upper) delta = top - upper;
      else if (bottom > lower) delta = Math.min(top - upper, bottom - lower);
      move(scrollY + delta);
    },
  });
  const requested = (first: unknown, second: unknown) =>
    typeof first === 'object' && first !== null
      ? (first as ScrollToOptions).top
      : (second as number | undefined);
  for (const name of ['scrollTo', 'scroll', 'scrollBy']) {
    override(window, name, {
      writable: true,
      value(first?: unknown, second?: unknown) {
        const top = requested(first, second);
        if (top !== undefined) move(name === 'scrollBy' ? scrollY + top : top);
      },
    });
  }
  for (const name of ['scrollY', 'pageYOffset']) override(window, name, { get: () => scrollY });
  for (const element of [document.documentElement, document.body]) {
    override(element, 'scrollTop', { get: () => scrollY, set: move });
  }
  override(window, 'innerHeight', { writable: true, value: SCREEN });
  override(window, 'innerWidth', { writable: true, value: 360 });
  override(window, 'visualViewport', {
    value: {
      width: 360,
      height: SCREEN,
      offsetTop: 0,
      offsetLeft: 0,
      scale: 1,
      addEventListener() {},
      removeEventListener() {},
    },
  });
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: /max-width/.test(media),
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));

  return { fieldBox, listBox };
}

async function openSeriesField(inputTop: number) {
  const view = installEditorScreen(inputTop);
  await openApp('/editor');
  await find('.publish-bar');
  const input = await find<HTMLInputElement>('input[name="series"]');
  return { view, input };
}

// Alan ve liste ekranın içinde, yayımla çubuğunun üstünde ve birbirini örtmeden durur.
async function expectVisible(view: ReturnType<typeof installEditorScreen>, minListHeight: number) {
  const list = await find('.series-suggestions');
  await waitFor(() => {
    const field = view.fieldBox();
    const shown = view.listBox(list);
    expect(field.top, 'alanın üstü').toBeGreaterThanOrEqual(0);
    expect(field.bottom, 'alanın altı').toBeLessThanOrEqual(BAR_TOP);
    expect(shown.top, 'listenin üstü').toBeGreaterThanOrEqual(0);
    expect(shown.bottom, 'listenin altı').toBeLessThanOrEqual(BAR_TOP);
    expect(
      shown.top >= field.bottom || shown.bottom <= field.top,
      'liste alanı örtmez',
    ).toBe(true);
    expect(shown.height, 'listenin yüksekliği').toBeGreaterThanOrEqual(minListHeight);
  });
  return list;
}

test('[fix-mobile-view-glitches#1.2] clicking the field just above the publish bar keeps the field and all suggestions visible', async () => {
  const { view, input } = await openSeriesField(BAR_TOP - ROW);

  act(() => input.focus());
  fireEvent.click(input);

  await expectVisible(view, 3 * ROW);
});

test('[fix-mobile-view-glitches#1.2] focusing the field behind the publish bar brings it and the suggestions into view', async () => {
  const { view, input } = await openSeriesField(640);

  act(() => input.focus());

  await expectVisible(view, 3 * ROW);
});

test('[fix-mobile-view-glitches#1.2] a long list fits above the bar, scrolls in itself and keeps keyboard selection', async () => {
  seriesNames = Array.from({ length: 40 }, (_, index) => `Seri ${index + 1}`);
  const { view, input } = await openSeriesField(BAR_TOP - ROW);

  act(() => input.focus());

  const list = await expectVisible(view, ROW);
  expect(styleOf(list, 'overflow-y', { width: 360 })).toMatch(/^(auto|scroll)$/);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  await waitFor(() =>
    expect(list.querySelector('[aria-selected="true"]')?.textContent?.trim()).toBe('Seri 2'),
  );
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(input.value).toBe('Seri 2');
});

// --- 1.3: yorum beğenisi düğmesi ----------------------------------------------------------------

type State = 'hover' | 'focus' | 'focus-visible';

// Öğe verilen durumlardaymış gibi stil hesaplar. jsdom fare üstünü ve klavye odağını bilmez;
// `:hover`, `:focus` ve `:focus-visible` aynı özgüllükteki birer attribute'a çevrilir.
function inState<T>(element: Element, states: State[], read: () => T): T {
  const original = Element.prototype.matches;
  const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    return original.call(
      this,
      selector.replace(/:(hover|focus-visible|focus)(?![-\w])/g, '[data-state-$1]'),
    );
  });
  for (const state of states) element.setAttribute(`data-state-${state}`, '');
  try {
    return read();
  } finally {
    for (const state of states) element.removeAttribute(`data-state-${state}`);
    spy.mockRestore();
  }
}

type Styles = ReturnType<typeof computedStyles>;

// Yarı saydam zeminleri alttakilerle karıştırarak ekranda görünen rengi bulur.
function painted(styles: Styles, element: Element): Rgba {
  const below: Rgba = element.parentElement
    ? painted(styles, element.parentElement)
    : [255, 255, 255, 1];
  const [r, g, b, a] = styles.background(element);
  const mix = (top: number, bottom: number) => top * a + bottom * (1 - a);
  return [mix(r, below[0]), mix(g, below[1]), mix(b, below[2]), 1];
}

function look(button: Element, states: State[]) {
  return inState(button, states, () => {
    const styles = computedStyles(360);
    const background = painted(styles, button);
    return {
      fill: contrast(background, painted(styles, button.closest('.card-footer')!)),
      text: contrast(styles.color(button), background),
      outline: styles.value(button, 'outline'),
      outlineStyle: styles.value(button, 'outline-style'),
      outlineWidth: styles.value(button, 'outline-width'),
    };
  });
}

const POINTER_AND_FOCUS: State[][] = [['hover'], ['focus'], ['hover', 'focus']];

async function openComment(theme: string, paper = 'off') {
  localStorage.setItem('theme', theme);
  localStorage.setItem('paper', paper);
  await openApp(`/article/${article.slug}`);
  const button = await find<HTMLButtonElement>('button.comment-like');
  expect(document.documentElement.getAttribute('data-theme')).toBe(theme);
  expect(document.documentElement.getAttribute('data-paper')).toBe(paper);
  return button;
}

test.each([
  ['light', 'off'],
  ['dark', 'off'],
  ['light', 'on'],
])(
  '[fix-mobile-view-glitches#1.3] the not liked button is not filled on hover or focus in the %s theme with paper %s',
  async (theme, paper) => {
    const button = await openComment(theme, paper);

    for (const states of POINTER_AND_FOCUS) {
      const shown = look(button, states);
      expect(shown.fill, `${states.join('+')} zemin`).toBeLessThanOrEqual(1.5);
      expect(shown.text, `${states.join('+')} sayı`).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test.each(['light', 'dark'])(
  '[fix-mobile-view-glitches#1.3] keyboard focus shows an outline without a fill in the %s theme',
  async (theme) => {
    const button = await openComment(theme);

    const shown = look(button, ['focus', 'focus-visible']);

    expect(shown.fill).toBeLessThanOrEqual(1.5);
    expect(shown.text).toBeGreaterThanOrEqual(4.5);
    expect(shown.outline ?? shown.outlineStyle).toBeDefined();
    expect(shown.outline ?? '').not.toMatch(/^(none|0)(\s|$)/);
    expect(shown.outlineStyle ?? '').not.toBe('none');
    expect(shown.outlineWidth ?? '').not.toMatch(/^0(px)?$/);
  },
);

test('[fix-mobile-view-glitches#1.3] other outline primary buttons are still filled on hover', async () => {
  const like = await openComment('light');
  const other = document.createElement('button');
  other.className = 'btn btn-sm btn-outline-primary';
  like.closest('.card-footer')!.appendChild(other);

  const shown = look(other, ['hover']);
  other.remove();

  expect(shown.fill).toBeGreaterThan(1.5);
});

test('[fix-mobile-view-glitches#1.4] after a like is taken back the button under the pointer is not filled', async () => {
  comment = makeComment(true, 1);
  await openComment('light');

  fireEvent.click(await screen.findByRole('button', { name: 'Yorum beğenisini geri al (1)' }));
  const button = await screen.findByRole('button', { name: 'Yorumu beğen (0)' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));

  expect(look(button, ['hover', 'focus']).fill).toBeLessThanOrEqual(1.5);
  expect(look(button, ['focus']).fill).toBeLessThanOrEqual(1.5);
});
