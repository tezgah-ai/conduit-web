// redesign-article-page unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// navigator.clipboard ve public/styles.css üzerinden erişir. jsdom yerleşim hesaplamadığı için
// ölçü ve renk görevleri stil dosyasındaki, sayfanın öğeleriyle eşleşen kurallardan sınanır.
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, rgb } from './css-cascade';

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

// Makalenin yazarı jake'tir.
const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 3,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

type ApiCall = { method: string; path: string };
type Handler = () => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });
const forbidden = () => json(403, { errors: { article: ['forbidden'] } });

const articlePath = `/api/articles/${dragon.slug}`;
const deleteRoute = `DELETE ${articlePath}`;

let calls: ApiCall[];
let routes: Record<string, Handler>;
let navigateTo: (path: string) => unknown;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler() : notFound();
}

function withArticle(changes: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...changes };
  const path = `/api/articles/${article.slug}`;
  on(`GET ${path}`, () => json(200, { article }));
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
  on(`DELETE ${path}`, () => new Response(null, { status: 204 }));
}

const originalInnerWidth = window.innerWidth;

// 1280 px genişliğinde bir görünüm: İçindekiler açık durur.
function wideViewport() {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)/.exec(query);
    const max = /max-width:\s*(\d+)/.exec(query);
    return {
      media: query,
      matches: Boolean(min || max) && (!min || 1280 >= +min[1]) && (!max || 1280 <= +max[1]),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/articles/feed', () => json(200, { articles: [], articlesCount: 0 }));
  on(`GET ${articlePath}/reads`, () => json(200, { readCount: 7 }));
  withArticle();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  wideViewport();
  // jsdom <dialog> yöntemlerini sağlamayabilir.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.show ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.documentElement.removeAttribute('data-theme');
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

async function openArticle(title = dragon.title) {
  window.history.replaceState(null, '', `/article/${dragon.slug}`);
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
  await waitFor(() =>
    expect(document.querySelector('.article-page h1')?.textContent).toBe(title),
  );
}

const button = (name: string | RegExp) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function find(name: string | RegExp) {
  await waitFor(() => expect(button(name)).not.toBeNull());
  return button(name)!;
}

const toolbar = () => screen.getByRole('toolbar', { name: 'İşlemler' });
const menuToggle = () => button('Diğer işlemler');
const banner = () => document.querySelector<HTMLElement>('.article-page .banner')!;

async function openMenu() {
  const toggle = await find('Diğer işlemler');
  toggle.focus();
  fireEvent.click(toggle);
  return toggle;
}

const openSettings = () => clickOn(button('Okuma ayarları')!);
const settingsGroup = (name: string) => screen.queryByRole('group', { name });

function panelShown() {
  const group = settingsGroup('Yazı boyutu');
  return group !== null && computedStyles().displayed(group);
}

// Üç grubu birlikte saran en içteki öğe.
function settingsPanel(): Element {
  let panel: Element = settingsGroup('Yazı boyutu')!;
  while (!['Yazı tipi', 'Zemin'].every((name) => panel.contains(settingsGroup(name)))) {
    panel = panel.parentElement!;
  }
  return panel;
}

const openDialogs = () =>
  screen
    .queryAllByRole('dialog')
    .filter((dialog) => !(dialog instanceof HTMLDialogElement) || dialog.open);

async function openConfirm() {
  await openMenu();
  fireEvent.click(button('Makaleyi Sil')!);
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  return openDialogs()[0];
}

const confirmButton = (dialog: HTMLElement) =>
  within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Makaleyi Sil' });

// Tarayıcı gibi davranır: engellenmeyen Escape açık <dialog> üzerinde `cancel` üretir ve kapatır.
function pressEscape() {
  const target = document.activeElement ?? document.body;
  const allowed = fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' });
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (allowed && dialog && fireEvent(dialog, new Event('cancel', { cancelable: true }))) {
    act(() => dialog.close());
  }
}

function clickOn(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

// --- public/styles.css okuma yardımcıları ---

type Rule = { media: string; selector: string; property: string; value: string };

function styleRules(): Rule[] {
  const css = readFileSync('public/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const stack: string[] = [];
  let buffer = '';
  const flush = () => {
    const colon = buffer.indexOf(':');
    const selector = stack.filter((item) => !item.startsWith('@')).at(-1);
    if (selector && colon > 0) {
      rules.push({
        media: stack.filter((item) => item.startsWith('@')).join(' '),
        selector,
        property: buffer.slice(0, colon).trim().toLowerCase(),
        value: buffer.slice(colon + 1).trim(),
      });
    }
    buffer = '';
  };
  for (const char of css) {
    if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === ';') {
      flush();
    } else if (char === '}') {
      flush();
      stack.pop();
    } else {
      buffer += char;
    }
  }
  return rules;
}

function matches(element: Element, selector: string): boolean {
  return selector.split(',').some((part) => {
    try {
      return element.matches(part.trim());
    } catch {
      return false;
    }
  });
}

const rulesFor = (rules: Rule[], elements: Element[]) =>
  rules.filter((rule) => elements.some((element) => matches(element, rule.selector)));

function chain(element: Element): Element[] {
  const found: Element[] = [];
  for (let current: Element | null = element; current; current = current.parentElement) {
    found.push(current);
  }
  return found;
}

// `var(--x)` değerlerini `:root` tanımlarıyla açar, `rem` değerlerini `px` yapar.
function resolve(rules: Rule[], value: string): string {
  let result = value;
  for (let depth = 0; depth < 5; depth += 1) {
    result = result.replace(/var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)/g, (whole, name) => {
      const defined = rules.find((rule) => rule.selector === ':root' && rule.property === name);
      return defined ? defined.value : whole;
    });
  }
  return result
    .replace(/!important/, '')
    .replace(/(\d*\.?\d+)rem\b/g, (_whole, size) => `${Number(size) * 16}px`)
    .trim();
}

// --- 1.1: üst bant ---

test('[redesign-article-page#1.1] the banner holds the title, description, author facts and Edit', async () => {
  signedIn();
  await openArticle();
  await waitFor(() => expect(banner().textContent).toContain('7 okuyucu'));

  expect(banner().textContent).toContain(dragon.title);
  expect(banner().textContent).toContain(dragon.description);
  const meta = banner().querySelector<HTMLElement>('.article-meta')!;
  expect(meta.querySelector('.author')?.textContent?.trim()).toBe('jake');
  expect(meta.querySelector('.date')?.textContent).toBe('25 Aralık 2026');
  expect(meta.querySelector('.reading-time')?.textContent?.trim()).toBe('1 dk okuma');
  expect(within(meta).queryByRole('link', { name: 'Makaleyi Düzenle' })).not.toBeNull();
  expect(within(banner()).queryByRole('button', { name: 'Linki Kopyala' })).toBeNull();
  expect(document.querySelector('.article-content')?.textContent).toContain(dragon.body);
});

test('[redesign-article-page#1.1] a reader keeps Follow in the banner, the other actions leave it', async () => {
  signedIn(anna);
  await openArticle();
  await find('Takip et: jake');

  expect(banner().textContent).toContain(dragon.description);
  expect(button('Takip et: jake')!.closest('.article-meta')).not.toBeNull();
  for (const name of ['Favorilere Ekle (3)', 'Sonra Oku', 'Linki Kopyala']) {
    expect(button(name)!.closest('.banner')).toBeNull();
  }
});

// --- 1.2: okuma kolonu ve metin ölçüsü ---

test('[redesign-article-page#1.2] the column is 660px wide', async () => {
  withArticle({ body: 'Uzun bir paragraf.' });
  await openArticle();
  const rules = styleRules();
  const content = document.querySelector('.article-content')!;

  const widths = rulesFor(rules, chain(content))
    .filter((rule) => rule.property === 'max-width' || rule.property === 'width')
    .map((rule) => resolve(rules, rule.value));
  expect(widths.some((value) => value.includes('660px'))).toBe(true);
});

test.each([
  ['Küçük', -2],
  ['Normal', 0],
  ['Büyük', 2],
  ['En büyük', 4],
])(
  '[redesign-article-page#1.2] %s text is 20px from 900px and 18px below, with 1.62 lines',
  async (name, step) => {
    withArticle({ body: 'Uzun bir paragraf.\n\n- madde\n\n## Başlık' });
    await openArticle();
    openSettings();
    clickOn(await find(name));

    for (const [width, base] of [
      [1280, 20],
      [900, 20],
      [899, 18],
      [390, 18],
    ]) {
      const styles = computedStyles(width);
      const paragraph = document.querySelector('.article-content p')!;
      expect(styles.fontSize(paragraph), `${width}`).toBeCloseTo(base + step, 1);
      expect(styles.lineHeight(paragraph), `${width}`).toBeCloseTo((base + step) * 1.62, 1);
      // Liste paragrafla aynı boydadır; başlık bugünkü boyutunda kalır ve kademe üstüne eklenir.
      const item = document.querySelector('.article-content li')!;
      expect(styles.fontSize(item), `${width}`).toBeCloseTo(base + step, 1);
      const heading = document.querySelector('.article-content h2')!;
      expect(styles.fontSize(heading), `${width}`).toBeCloseTo(32 + step, 1);
    }
  },
);

test('[redesign-article-page#1.2] long words, code blocks and images stay inside the column', async () => {
  withArticle({ body: 'sözcük\n\n```\nkod\n```\n\n![resim](https://example.com/a.png)' });
  await openArticle();
  const rules = styleRules();
  const content = document.querySelector('.article-content')!;
  const declared = (element: Element, property: RegExp, value: RegExp) =>
    rulesFor(rules, [element]).some(
      (rule) => property.test(rule.property) && value.test(rule.value),
    );
  const breaks = (element: Element) =>
    chain(element).some((item) =>
      declared(item, /^(overflow-wrap|word-wrap|word-break)$/, /anywhere|break-word|break-all/),
    );

  expect(breaks(content.querySelector('p')!)).toBe(true);
  expect(breaks(document.querySelector('.article-page h1')!)).toBe(true);
  const pre = content.querySelector('pre')!;
  expect(
    declared(pre, /^overflow(-x)?$/, /auto|scroll/) || declared(pre, /^white-space$/, /pre-wrap/),
  ).toBe(true);
  expect(declared(content.querySelector('img')!, /^max-width$/, /100%/)).toBe(true);
});

// --- 1.3: işlem çubuğu ---

test.each([
  ['a visitor', null],
  ['a signed in reader', anna],
])('[redesign-article-page#1.3] %s gets favorite, read later, copy and settings in the toolbar', async (_who, user) => {
  if (user) signedIn(user);
  await openArticle();
  await find('Takip et: jake');

  const bar = within(toolbar());
  expect(bar.queryByRole('button', { name: 'Favorilere Ekle (3)' })).not.toBeNull();
  expect(bar.queryByRole('button', { name: 'Sonra Oku' })).not.toBeNull();
  expect(bar.queryByRole('button', { name: 'Linki Kopyala' })).not.toBeNull();
  expect(bar.queryByRole('button', { name: 'Okuma ayarları' })).not.toBeNull();
  expect(screen.getAllByRole('button', { name: 'Okuma ayarları' })).toHaveLength(1);
  expect(menuToggle()).toBeNull();
});

test('[redesign-article-page#1.3] the author gets copy, settings and the menu, a draft no copy', async () => {
  signedIn();
  await openArticle();
  await find('Diğer işlemler');

  expect(toolbar().contains(menuToggle())).toBe(true);
  expect(toolbar().contains(button('Linki Kopyala'))).toBe(true);
  expect(toolbar().contains(button('Okuma ayarları'))).toBe(true);
  expect(button(/Favori/)).toBeNull();
  expect(button('Sonra Oku')).toBeNull();

  cleanup();
  withArticle({ draft: true });
  await openArticle();
  await find('Diğer işlemler');

  expect(toolbar().contains(menuToggle())).toBe(true);
  expect(toolbar().contains(button('Okuma ayarları'))).toBe(true);
  expect(button('Linki Kopyala')).toBeNull();
});

test('[redesign-article-page#1.3] the settings panel and the author menu are not open together', async () => {
  signedIn();
  await openArticle();
  const menu = await find('Diğer işlemler');

  openSettings();
  expect(panelShown()).toBe(true);
  clickOn(menu);
  expect(button('Makaleyi Sil')).not.toBeNull();
  expect(panelShown()).toBe(false);

  openSettings();
  expect(panelShown()).toBe(true);
  expect(button('Makaleyi Sil')).toBeNull();
});

test('[redesign-article-page#1.3] a short screen scrolls inside the settings panel', async () => {
  await openArticle();
  openSettings();
  const rules = styleRules();

  const scrolls = chain(settingsPanel()).some((element) => {
    const own = rulesFor(rules, [element]);
    return (
      own.some((rule) => rule.property === 'max-height') &&
      own.some((rule) => /^overflow(-y)?$/.test(rule.property) && /auto|scroll/.test(rule.value))
    );
  });

  expect(scrolls).toBe(true);
});

test('[redesign-article-page#1.3] the toolbar can be fixed to the bottom of a narrow screen', async () => {
  await openArticle();
  const rules = styleRules();

  const fixed = rulesFor(rules, [toolbar(), toolbar().parentElement!]).filter(
    (rule) => rule.property === 'position' && /fixed/.test(rule.value),
  );

  expect(fixed.length).toBeGreaterThan(0);
});

// --- 1.4: simgeli butonlar ---

test('[redesign-article-page#1.4] favorite, read later and copy have an icon and keep their names', async () => {
  signedIn(anna);
  await openArticle();
  await find('Takip et: jake');

  for (const name of ['Favorilere Ekle (3)', 'Sonra Oku', 'Linki Kopyala']) {
    const element = button(name)!;
    expect(element.textContent).toContain(name);
    expect(element.querySelector('svg, img, i, [aria-hidden="true"]')).not.toBeNull();
  }
  expect(button('Favorilere Ekle (3)')!.classList.contains('btn-outline-primary')).toBe(true);

  cleanup();
  withArticle({ favorited: true });
  await openArticle();
  const favorited = await find('Favorilerden Çıkar (3)');
  expect(favorited.classList.contains('btn-primary')).toBe(true);
});

// --- 1.5: kopyalama bildirimi ---

const notices = () =>
  screen.queryAllByText('Link Kopyalandı').filter((element) => !element.closest('button'));

test('[redesign-article-page#1.5] a copied link is announced outside the button for a while', async () => {
  setClipboard({ writeText: async () => {} });
  await openArticle();
  const copy = await find('Linki Kopyala');
  expect(notices()).toHaveLength(0);
  vi.useFakeTimers();

  fireEvent.click(copy);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(notices()).toHaveLength(1);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(notices()).toHaveLength(0);
});

test('[redesign-article-page#1.5] when the clipboard fails the manual field stays and nothing is announced', async () => {
  setClipboard(undefined);
  await openArticle();
  const copy = await find('Linki Kopyala');
  vi.useFakeTimers();

  fireEvent.click(copy);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });

  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Makale linki' });
  expect(field.value).toBe(`${window.location.origin}/article/${dragon.slug}`);
  expect(field.closest('[hidden]')).toBeNull();
  expect(notices()).toHaveLength(0);
});

// --- 1.6: yazar menüsü ---

const menuNames = ['Makaleyi Sabitle', 'Yorumları Kapat', 'Makaleyi Sil'];

test('[redesign-article-page#1.6] the menu button shows the author actions and reports its state', async () => {
  signedIn();
  await openArticle();
  const toggle = await find('Diğer işlemler');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  for (const name of menuNames) expect(button(name)).toBeNull();

  fireEvent.click(toggle);

  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  for (const name of menuNames) expect(button(name)).not.toBeNull();
});

test('[redesign-article-page#1.6] Escape and a click outside close the menu', async () => {
  signedIn();
  await openArticle();
  const toggle = await openMenu();
  expect(button('Makaleyi Sil')).not.toBeNull();

  pressEscape();

  expect(button('Makaleyi Sil')).toBeNull();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');

  await openMenu();
  expect(button('Makaleyi Sil')).not.toBeNull();

  clickOn(document.querySelector('.article-page h1')!);

  expect(button('Makaleyi Sil')).toBeNull();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
});

test('[redesign-article-page#1.6] choosing an action closes the menu', async () => {
  signedIn();
  on(`POST ${articlePath}/pin`, () => json(200, { article: { ...dragon, pinned: true } }));
  await openArticle();
  const toggle = await openMenu();

  fireEvent.click(button('Makaleyi Sabitle')!);

  await waitFor(() => expect(callsTo(`POST ${articlePath}/pin`)).toHaveLength(1));
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(button('Makaleyi Sil')).toBeNull();
});

test('[redesign-article-page#1.6] the menu of a draft has only Delete', async () => {
  signedIn();
  withArticle({ draft: true });
  await openArticle();

  await openMenu();

  expect(button('Makaleyi Sil')).not.toBeNull();
  expect(button('Makaleyi Sabitle')).toBeNull();
  expect(button('Yorumları Kapat')).toBeNull();
});

// --- 1.7: silme onayı ---

test('[redesign-article-page#1.7] Delete asks first and Vazgeç or Escape keep the article', async () => {
  signedIn();
  await openArticle();

  const dialog = await openConfirm();
  expect(dialog.textContent).toContain('Makale silinsin mi?');
  expect(callsTo(deleteRoute)).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
  await waitFor(() => expect(openDialogs()).toHaveLength(0));

  await openConfirm();
  pressEscape();
  await waitFor(() => expect(openDialogs()).toHaveLength(0));

  await settle();
  expect(callsTo(deleteRoute)).toHaveLength(0);
  expect(window.location.pathname).toBe(`/article/${dragon.slug}`);
});

test('[redesign-article-page#1.7] the confirm button is disabled while deleting and sends one request', async () => {
  signedIn();
  let respond!: (response: Response) => void;
  on(deleteRoute, () => new Promise<Response>((done) => (respond = done)));
  await openArticle();
  const confirm = confirmButton(await openConfirm());

  fireEvent.click(confirm);
  await waitFor(() => expect(confirm.disabled).toBe(true));
  fireEvent.click(confirm);

  expect(callsTo(deleteRoute)).toHaveLength(1);
  await act(async () => respond(new Response(null, { status: 204 })));
  await waitFor(() => expect(window.location.pathname).toBe('/'));
});

test('[redesign-article-page#1.7] a failed delete closes the dialog and lists the error', async () => {
  signedIn();
  on(deleteRoute, forbidden);
  await openArticle();

  fireEvent.click(confirmButton(await openConfirm()));

  await waitFor(() => expect(errorMessages()).toEqual(['Bu makale için yetkiniz yok']));
  expect(openDialogs()).toHaveLength(0);
  expect(window.location.pathname).toBe(`/article/${dragon.slug}`);
});

// --- 1.8: hata listesini görünüm alanına getirme ---

// Liste, kaydırılarak ya da odaklanarak (tarayıcı odaklanan öğeye kaydırır) gösterilebilir.
test.each([
  { action: 'Makaleyi Sabitle', route: `POST ${articlePath}/pin` },
  { action: 'Yorumları Kapat', route: `POST ${articlePath}/comment-lock` },
  { action: 'Makaleyi Sil', route: deleteRoute },
])(
  '[redesign-article-page#1.8] a failed $action brings the error list into view',
  async ({ action, route }) => {
    signedIn();
    on(route, forbidden);
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    await openArticle();
    if (action === 'Makaleyi Sil') {
      fireEvent.click(confirmButton(await openConfirm()));
    } else {
      await openMenu();
      fireEvent.click(button(action)!);
    }

    await waitFor(() => expect(errorMessages()).toHaveLength(1));

    const list = document.querySelector('ul.error-messages')!;
    await waitFor(() =>
      expect(
        scrolled.some((element) => element.contains(list) || list.contains(element)) ||
          scrollTo.mock.calls.length > 0 ||
          list.contains(document.activeElement) ||
          document.activeElement?.firstElementChild === list,
      ).toBe(true),
    );
  },
);

// --- 1.9: İçindekiler ---

const sections = '## Giriş\n\nBir.\n\n### Ayrıntı\n\nİki.\n\n## Sonuç\n\nÜç.\n\n## Sonuç\n\nDört.';

const tocLinks = () =>
  screen
    .queryAllByRole('link')
    .filter((link) =>
      ['Giriş', 'Ayrıntı', 'Sonuç', 'Kurulum'].includes(link.textContent?.trim() ?? ''),
    );

const tocNames = () => tocLinks().map((link) => link.textContent?.trim());

test('[redesign-article-page#1.9] the contents list the h2 headings of the body in order', async () => {
  withArticle({ body: sections });
  await openArticle();

  await waitFor(() => expect(tocNames()).toEqual(['Giriş', 'Sonuç', 'Sonuç']));
  expect(document.body.textContent).toContain('İçindekiler');
});

test('[redesign-article-page#1.9] each link scrolls to its own heading without changing the address', async () => {
  withArticle({ body: sections });
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  await openArticle();
  await waitFor(() => expect(tocLinks()).toHaveLength(3));
  const headings = Array.from(document.querySelectorAll('.article-content h2'));
  const address = window.location.href;

  fireEvent.click(tocLinks()[2]);
  await settle();
  expect(scrolled.at(-1)).toBe(headings[2]);

  fireEvent.click(tocLinks()[1]);
  await settle();
  expect(scrolled.at(-1)).toBe(headings[1]);
  expect(window.location.href).toBe(address);
});

test('[redesign-article-page#1.9] another article gets its own contents', async () => {
  withArticle({ body: sections });
  withArticle({ slug: 'other', title: 'Other', body: '## Kurulum\n\nMetin.' });
  await openArticle();
  await waitFor(() => expect(tocLinks()).toHaveLength(3));

  await act(async () => {
    await navigateTo('/article/other');
  });

  await waitFor(() => expect(tocNames()).toEqual(['Kurulum']));
});

test('[redesign-article-page#1.9] only an article with h2 headings has contents', async () => {
  withArticle({ body: sections });
  await openArticle();
  await waitFor(() => expect(document.body.textContent).toContain('İçindekiler'));

  cleanup();
  withArticle({ body: '### Ayrıntı\n\nMetin.' });
  await openArticle();

  expect(document.body.textContent).not.toContain('İçindekiler');
});

// --- 1.10: tema renkleri ---

test('[redesign-article-page#1.10] the toolbar, menu and dialog are painted with theme colors', async () => {
  signedIn();
  await openArticle();
  await find('Diğer işlemler');
  document.documentElement.setAttribute('data-theme', 'dark');
  const rules = styleRules();
  const themedBackground = (elements: Element[]) =>
    rulesFor(rules, elements).some(
      (rule) =>
        /^background(-color)?$/.test(rule.property) &&
        (rule.value.includes('var(') || /data-theme\s*=\s*['"]?dark/.test(rule.selector)),
    );

  const bar = toolbar();
  expect(themedBackground([bar, bar.parentElement!])).toBe(true);

  await openMenu();
  const items = chain(button('Makaleyi Sil')!);
  expect(themedBackground(items.slice(0, items.indexOf(bar)))).toBe(true);

  fireEvent.click(button('Makaleyi Sil')!);
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  const dialog = openDialogs()[0];
  const panels = [dialog, ...dialog.querySelectorAll(':not(button)')];
  expect(themedBackground(panels)).toBe(true);
});

test('[redesign-article-page#1.10] the settings panel is painted with theme colors', async () => {
  await openArticle();
  openSettings();
  document.documentElement.setAttribute('data-theme', 'dark');
  const rules = styleRules();

  const panel = settingsPanel();
  const surfaces = [panel, panel.parentElement!];

  expect(
    rulesFor(rules, surfaces).some(
      (rule) =>
        /^background(-color)?$/.test(rule.property) &&
        (rule.value.includes('var(') || /data-theme\s*=\s*['"]?dark/.test(rule.selector)),
    ),
  ).toBe(true);
});

test('[redesign-article-page#1.10] on paper the toolbar, panel, menu and dialog are not white', async () => {
  const WHITE = 'rgb(255, 255, 255)';
  signedIn();
  await openArticle();
  await find('Diğer işlemler');
  openSettings();
  clickOn(await find('Kâğıt'));
  const background = (element: Element) =>
    rgb(computedStyles(390).visibleBackground(element));

  expect(background(toolbar())).not.toBe(WHITE);
  expect(background(settingsPanel())).not.toBe(WHITE);

  await openMenu();
  expect(background(button('Makaleyi Sil')!.parentElement!)).not.toBe(WHITE);

  fireEvent.click(button('Makaleyi Sil')!);
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  expect(background(within(openDialogs()[0]).getByText('Makale silinsin mi?'))).not.toBe(WHITE);
});

// --- 1.14: ortak buton biçimi ---

type Styles = ReturnType<typeof computedStyles>;

const declaredHeight = (styles: Styles, element: Element) =>
  Math.max(styles.length(element, 'min-height'), styles.length(element, 'height'));

// Köşe yarıçapı px olarak; `50%` ve üstü her yükseklikte hap biçimidir.
function cornerRadius(styles: Styles, element: Element, corner: string): number {
  const property = `border-${corner}-radius`;
  const value = styles.value(element, property) ?? '';
  if (value.endsWith('%')) return parseFloat(value) >= 50 ? Infinity : 0;
  return styles.length(element, property);
}

function expectPill(styles: Styles, element: Element, label: string) {
  expect(element.classList.contains('btn'), label).toBe(true);
  const height = declaredHeight(styles, element);
  expect(height, label).toBeGreaterThanOrEqual(44);
  for (const corner of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) {
    expect(cornerRadius(styles, element, corner), label).toBeGreaterThanOrEqual(height / 2);
  }
}

// Yüksekliği bildirilmemiş öğede 32 px'lik bir satır varsayılır.
function expectNotPill(styles: Styles, element: Element, label: string) {
  const height = declaredHeight(styles, element) || 32;
  expect(cornerRadius(styles, element, 'top-left'), label).toBeLessThan(height / 2);
}

// Belge sırasında art arda gelen iki butonun arasındaki boşluk: ortak kapsayıcının gap'i,
// margin'ler ve aradaki sarmalayıcıların padding'leri.
function spaceBetween(styles: Styles, first: Element, second: Element): number {
  let parent = first.parentElement!;
  while (!parent.contains(second)) parent = parent.parentElement!;
  const display = styles.value(parent, 'display') ?? '';
  const direction = `${styles.value(parent, 'flex-direction') ?? styles.value(parent, 'flex-flow') ?? ''}`;
  const reversed = /flex/.test(display) && /(row|column)-reverse/.test(direction);
  const [before, after] = reversed ? [second, first] : [first, second];

  const along = (vertical: boolean) => {
    const [end, start] = vertical ? ['bottom', 'top'] : ['right', 'left'];
    const side = (element: Element, edge: string) => {
      let total = 0;
      for (let node = element; node !== parent; node = node.parentElement!) {
        total += styles.length(node, `margin-${edge}`);
        if (node !== element) total += styles.length(node, `padding-${edge}`);
      }
      return total;
    };
    const gap = /flex|grid/.test(display)
      ? styles.length(parent, vertical ? 'row-gap' : 'column-gap')
      : 0;
    return side(before, end) + side(after, start) + gap;
  };

  if (/flex/.test(display)) return along(direction.startsWith('column'));
  if (/grid/.test(display)) {
    const columns =
      styles.value(parent, 'grid-template-columns') !== undefined ||
      /column/.test(styles.value(parent, 'grid-auto-flow') ?? '');
    return along(!columns);
  }
  return Math.max(along(false), along(true));
}

function expectButtonRow(styles: Styles, buttons: Element[], width: number) {
  buttons.forEach((element, index) => {
    const label = `${width}px: ${element.textContent?.trim() || element.getAttribute('aria-label')}`;
    expectPill(styles, element, label);
    if (index > 0) {
      expect(spaceBetween(styles, buttons[index - 1], element), label).toBeGreaterThanOrEqual(8);
    }
  });
}

test.each([
  { who: 'a reader', user: anna, ready: 'Takip et: jake', count: 4 },
  { who: 'the author', user: jake, ready: 'Diğer işlemler', count: 3 },
])(
  '[redesign-article-page#1.14] the toolbar buttons of $who are spaced pills',
  async ({ user, ready, count }) => {
    signedIn(user);
    await openArticle();
    await find(ready);

    for (const width of [360, 1280]) {
      const styles = computedStyles(width);
      const buttons = within(toolbar())
        .getAllByRole('button')
        .filter((element) => styles.displayed(element));
      expect(buttons).toHaveLength(count);
      expectButtonRow(styles, buttons, width);
    }
  },
);

test('[redesign-article-page#1.14] the buttons of the delete dialog are spaced pills', async () => {
  signedIn();
  await openArticle();
  const dialog = await openConfirm();

  for (const width of [360, 1280]) {
    const buttons = within(dialog).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expectButtonRow(computedStyles(width), buttons, width);
  }
});

test('[redesign-article-page#1.14] menu items and reading setting options are not pills', async () => {
  signedIn();
  await openArticle();
  await openMenu();

  for (const name of menuNames) expectNotPill(computedStyles(360), button(name)!, name);

  openSettings();
  expect(panelShown()).toBe(true);
  const options = within(settingsPanel() as HTMLElement).getAllByRole('button', {
    name: /^(Küçük|Normal|Büyük|En büyük|Tırnaklı|Düz|Beyaz|Kâğıt|Gece)$/,
  });
  expect(options).toHaveLength(9);
  for (const option of options) {
    expectNotPill(computedStyles(360), option, option.textContent!);
  }
});

// --- 1.11: silme hatasından sonra yeniden deneme ---

test('[redesign-article-page#1.11] after a failed delete a double press on retry deletes once', async () => {
  signedIn();
  on(deleteRoute, forbidden);
  await openArticle();
  fireEvent.click(confirmButton(await openConfirm()));
  await waitFor(() => expect(errorMessages()).toHaveLength(1));

  on(deleteRoute, () => new Response(null, { status: 204 }));
  const retry = confirmButton(await openConfirm());
  expect(retry.disabled).toBe(false);
  fireEvent.click(retry);
  fireEvent.click(retry);

  await waitFor(() => expect(window.location.pathname).toBe('/'));
  // Biri başarısız ilk deneme, biri yeniden deneme.
  expect(callsTo(deleteRoute)).toHaveLength(2);
});
