// unify-form-fields unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. jsdom yerleşim yapmaz: ölçüler public/styles.css'in öğeye uyguladığı
// değerlerden hesaplanır (bkz. css-cascade.ts).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { pageReady } from './page-ready';

const WIDTHS = [1280, 360];

// Bazı testler birkaç sayfayı art arda açar.
vi.setConfig({ testTimeout: 20000 });

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: null,
  token: 'header.payload.signature',
};

const author = { username: 'jake', bio: null, image: null, following: false };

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
  author,
};

const comment = {
  id: 1,
  body: 'ilk yorum',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  author,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  return routes[route]?.() ?? json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/tags': () => json(200, { tags: [] }),
    'GET /api/articles': () => json(200, { articles: [], articlesCount: 0 }),
    'GET /api/user': () => json(200, { user: jake }),
    'GET /api/user/deleted-articles': () => json(200, { articles: [], articlesCount: 0 }),
    'GET /api/notifications': () =>
      json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
    [`GET /api/articles/${article.slug}`]: () => json(200, { article }),
    [`GET /api/articles/${article.slug}/comments`]: () => json(200, { comments: [comment] }),
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string, { signedIn = true } = {}) {
  cleanup();
  localStorage.clear();
  if (signedIn) localStorage.setItem('jwtToken', jake.token);
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await pageReady();
}

const find = <T extends HTMLElement = HTMLInputElement>(selector: string) =>
  waitFor(() => {
    const element = document.querySelector<T>(selector);
    expect(element, selector).not.toBeNull();
    return element!;
  });

async function openEditor() {
  await openApp('/editor');
  return [
    await find('input[name="title"]'),
    await find('input[name="description"]'),
    await find('input[placeholder="Etiket girin"]'),
    await find('input[name="publishAt"]'),
  ];
}

async function openSettings() {
  await openApp('/settings');
  await waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe('jake'),
  );
  const boxes: HTMLInputElement[] = [];
  for (const name of ['image', 'username', 'email', 'password', 'currentPassword']) {
    boxes.push(await find(`input[name="${name}"]`));
  }
  return boxes;
}

const authPages = [
  { path: '/login', names: ['email', 'password'] },
  { path: '/register', names: ['username', 'email', 'password'] },
  { path: '/forgot-password', names: ['email'] },
  { path: '/reset-password?token=abc', names: ['password'] },
];

async function openAuth({ path, names }: (typeof authPages)[number]) {
  await openApp(path, { signedIn: false });
  const boxes: HTMLInputElement[] = [];
  for (const name of names) boxes.push(await find(`.auth-page input[name="${name}"]`));
  return boxes;
}

async function openArticle() {
  await openApp(`/article/${article.slug}`);
  const commentBox = await find<HTMLTextAreaElement>('textarea[placeholder="Yorum yazın..."]');
  const card = await find<HTMLElement>('.card:not(.comment-form)');
  return { commentBox, card };
}

type Styles = ReturnType<typeof computedStyles>;

// Kutunun dış yüksekliği (box-sizing: border-box): bildirilen `height`, yoksa satır yüksekliği,
// dolgu ve çerçeve toplamı; ikisinde de `min-height` alt sınırdır.
function boxHeight(styles: Styles, element: Element): number {
  const declared = styles.value(element, 'height');
  const natural =
    declared && declared !== 'auto'
      ? styles.length(element, 'height')
      : styles.lineHeight(element) +
        ['padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'].reduce(
          (total, property) => total + styles.length(element, property),
          0,
        );
  return Math.max(natural, styles.length(element, 'min-height'));
}

const radii = (styles: Styles, element: Element) =>
  ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((corner) =>
    styles.length(element, `border-${corner}-radius`),
  );

const sides = (styles: Styles, element: Element) => [
  styles.length(element, 'padding-left'),
  styles.length(element, 'padding-right'),
];

const label = (element: Element) =>
  element.getAttribute('name') ??
  element.getAttribute('aria-label') ??
  element.getAttribute('placeholder');

// Tek satırlık kutu: 46 px yükseklik, 16 px yazı, 10 px köşe, yanlarda 12 px dolgu.
function expectSingleLine(elements: Element[]) {
  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    for (const element of elements) {
      const where = `"${label(element)}" kutusu, ${width}px`;
      expect(boxHeight(styles, element), `${where}: yükseklik`).toBeCloseTo(46, 0);
      expect(styles.fontSize(element), `${where}: font-size`).toBe(16);
      expect(radii(styles, element), `${where}: border-radius`).toEqual([10, 10, 10, 10]);
      expect(sides(styles, element), `${where}: yan dolgu`).toEqual([12, 12]);
    }
  }
}

function expectMultiLine(element: Element) {
  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    const where = `"${label(element)}" kutusu, ${width}px`;
    expect(styles.fontSize(element), `${where}: font-size`).toBe(16);
    expect(radii(styles, element), `${where}: border-radius`).toEqual([10, 10, 10, 10]);
  }
}

// Yüksekliği `rows` belirler; sabit bir ölçü verilmez.
function expectRowsDecideHeight(element: Element, rows: number) {
  expect(element.getAttribute('rows')).toBe(String(rows));
  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    expect([undefined, 'auto']).toContain(styles.value(element, 'height'));
    expect([undefined, 'none']).toContain(styles.value(element, 'max-height'));
  }
}

// --- 1.1: tek ölçü ---

test('[unify-form-fields#1.1] the editor boxes, including datetime-local, share one size', async () => {
  expectSingleLine(await openEditor());
});

test('[unify-form-fields#1.1] the settings boxes share one size', async () => {
  expectSingleLine(await openSettings());
});

test.each(authPages)('[unify-form-fields#1.1] the boxes of $path share one size', async (page) => {
  expectSingleLine(await openAuth(page));
});

test('[unify-form-fields#1.1] multi-line boxes use 16px text, 10px corners and 12px side padding', async () => {
  await openApp('/editor');
  const body = await find<HTMLTextAreaElement>('textarea[name="body"]');
  expectMultiLine(body);
  expect(sides(computedStyles(360), body)).toEqual([12, 12]);

  await openSettings();
  const bio = await find<HTMLTextAreaElement>('textarea[name="bio"]');
  expectMultiLine(bio);
  expect(sides(computedStyles(360), bio)).toEqual([12, 12]);
});

test('[unify-form-fields#1.1] the "Kapakları gizle" checkbox is not sized like a text box', async () => {
  await openSettings();
  const checkbox = await find('input[name="hideCovers"]');

  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    expect(styles.length(checkbox, 'height')).not.toBe(46);
    expect(styles.length(checkbox, 'min-height')).not.toBe(46);
  }
});

// --- 1.2: büyük kutu kalmaz ---

const largeBoxes = () => document.querySelectorAll('.form-control-lg');

test('[unify-form-fields#1.2] the editor and settings pages have no large boxes', async () => {
  await openEditor();
  expect(largeBoxes()).toHaveLength(0);

  await openSettings();
  expect(largeBoxes()).toHaveLength(0);
});

test.each(authPages)('[unify-form-fields#1.2] $path has no large boxes', async (page) => {
  await openAuth(page);

  expect(largeBoxes()).toHaveLength(0);
});

test('[unify-form-fields#1.2] the stylesheet gives form-control-lg no size of its own', () => {
  document.body.innerHTML =
    '<input id="plain" class="form-control"><input id="large" class="form-control form-control-lg">';
  const styles = computedStyles(1280);
  const measure = (id: string) => {
    const element = document.getElementById(id)!;
    return {
      height: boxHeight(styles, element),
      fontSize: styles.fontSize(element),
      radii: radii(styles, element),
      sides: sides(styles, element),
    };
  };

  expect(measure('large')).toEqual(measure('plain'));
});

// --- 1.3: çok satırlı kutular, yorum kutusu, arama ve link kutusu ---

test('[unify-form-fields#1.3] the article body and biography keep their 8 rows', async () => {
  await openApp('/editor');
  expectRowsDecideHeight(await find<HTMLTextAreaElement>('textarea[name="body"]'), 8);

  await openSettings();
  expectRowsDecideHeight(await find<HTMLTextAreaElement>('textarea[name="bio"]'), 8);
});

test('[unify-form-fields#1.3] the comment box keeps its rows, inner padding and borderless look', async () => {
  const { commentBox } = await openArticle();

  expectRowsDecideHeight(commentBox, 3);
  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    expect(styles.fontSize(commentBox)).toBe(16);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(styles.length(commentBox, `padding-${side}`)).toBe(20);
    }
    expect(styles.length(commentBox, 'border-top-width')).toBe(0);
    expect(styles.length(commentBox, 'border-bottom-width')).toBe(0);
  }
});

test.each([
  { open: 'Cevapla', box: 'textarea[placeholder="Cevap yazın..."]' },
  { open: 'Düzenle', box: 'textarea[aria-label="Yorumu düzenle"]' },
])(
  '[unify-form-fields#1.3] the box opened by "$open" keeps 3 rows and uses the common text size',
  async ({ open, box }) => {
    const { card } = await openArticle();

    fireEvent.click(await within(card).findByRole('button', { name: open }));

    const field = await find<HTMLTextAreaElement>(box);
    expectRowsDecideHeight(field, 3);
    expectMultiLine(field);
  },
);

test('[unify-form-fields#1.3] the search box has the common size', async () => {
  await openApp('/', { signedIn: false });

  expectSingleLine([await screen.findByRole('textbox', { name: 'Makale ara' })]);
});

test('[unify-form-fields#1.3] the fallback box for copying the link has the common size', async () => {
  await openArticle();

  // jsdom'da Clipboard API yoktur; kopyalama başarısız olur ve elle kopyalanacak kutu açılır.
  fireEvent.click(await screen.findByRole('button', { name: 'Linki Kopyala' }));

  expectSingleLine([await screen.findByRole('textbox', { name: 'Makale linki' })]);
});

// --- 1.4: ayarlar başlığı ---

const settingsTitle = () => screen.getByRole('heading', { level: 1, name: 'Ayarlarınız' });

// `clamp()` ve `vw` içeren değeri verilen genişlikte px'e çevirir.
function titleSize(element: Element, width: number): number {
  const value = computedStyles(width).value(element, 'font-size')!;
  const probe = document.createElement('div');
  probe.setAttribute(
    'style',
    `width: ${value.replace(/([\d.]+)vw/g, (_match, n) => `${(Number(n) * width) / 100}px`)}`,
  );
  document.body.append(probe);
  const size = computedStyles(width).length(probe, 'width');
  probe.remove();
  return size;
}

test('[unify-form-fields#1.4] the settings title is left aligned with the section titles', async () => {
  await openSettings();

  const title = settingsTitle();
  const section = screen.getByRole('heading', { level: 2, name: 'Profil' });
  const column = title.parentElement!;
  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    let aligned: Element | null = title;
    while (aligned && !styles.value(aligned, 'text-align')) aligned = aligned.parentElement;
    expect(aligned ? styles.value(aligned, 'text-align') : 'left').toMatch(/^(left|start)$/);

    const indent = (element: Element) => {
      let total = 0;
      for (let node = element; node !== column; node = node.parentElement!) {
        total += styles.length(node, 'margin-left') + styles.length(node, 'padding-left');
      }
      return total;
    };
    expect(Math.abs(indent(title) - indent(section))).toBeLessThanOrEqual(1);
  }
});

test('[unify-form-fields#1.4] the settings title has the weight and size of the notifications title', async () => {
  await openApp('/notifications');
  const notifications = await screen.findByRole('heading', { level: 1, name: 'Bildirimler' });
  const expected = WIDTHS.map((width) => titleSize(notifications, width));

  await openSettings();
  const title = settingsTitle();

  for (const width of WIDTHS) {
    expect(computedStyles(width).value(title, 'font-weight')).toBe('800');
  }
  expect(WIDTHS.map((width) => titleSize(title, width))).toEqual(expected);
});

// --- 1.5: bütün form sayfaları birlikte ---

test('[unify-form-fields#1.5] every single-line box of every form page has the common size', async () => {
  const everySingleLine = () =>
    Array.from(document.querySelectorAll('input:not([type="checkbox"])'));

  await openEditor();
  expectSingleLine(everySingleLine());

  await openSettings();
  expectSingleLine(everySingleLine());

  for (const page of authPages) {
    await openAuth(page);
    expectSingleLine(everySingleLine());
  }
});
