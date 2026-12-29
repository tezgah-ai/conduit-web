// add-keyboard-shortcuts unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. jsdom <dialog> yöntemlerini, `:modal`
// seçicisini, `Esc` tuşunun pencereyi kapatmasını ve `isContentEditable`'ı sağlamaz; tarayıcının bu
// davranışları burada taklit edilir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, luminance } from './css-cascade';

vi.setConfig({ testTimeout: 20000 });

const author = { username: 'bob', bio: null, image: null, following: false };

const makeArticle = (number: number) => ({
  slug: `yazi-${number}`,
  title: `Yazı ${number}`,
  description: `Açıklama ${number}`,
  body: 'Gövde metni.',
  tagList: ['gezi'],
  createdAt: `2026-12-2${number}T10:00:00.000Z`,
  updatedAt: `2026-12-2${number}T10:00:00.000Z`,
  favorited: false,
  favoritesCount: 0,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  readingProgress: 0,
  author,
});

const articles = [makeArticle(3), makeArticle(2), makeArticle(1)];

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const list = (items: unknown[]) => json(200, { articles: items, articlesCount: items.length });

let routes: Record<string, () => Response | Promise<Response>>;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

// --- tarayıcı taklitleri ---

const focusElement = HTMLElement.prototype.focus;
let restores: (() => void)[] = [];

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

function installDialog() {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  const open = function (this: HTMLDialogElement) {
    if (this.open) return;
    openers.set(this, document.activeElement);
    this.setAttribute('open', '');
    // Tarayıcı odağı pencerenin içine alır.
    if (!this.contains(document.activeElement)) {
      const target =
        this.querySelector<HTMLElement>('[autofocus]') ??
        this.querySelector<HTMLElement>('button, [href], input, [tabindex]');
      if (target) focusElement.call(target);
    }
  };
  const methods = {
    showModal(this: HTMLDialogElement) {
      this.setAttribute('data-test-modal', '');
      open.call(this);
    },
    show: open,
    close(this: HTMLDialogElement) {
      if (!this.open) return;
      this.removeAttribute('open');
      this.removeAttribute('data-test-modal');
      // Tarayıcı odağı, sayfayı kaydırmadan, pencereden önce odakta olan öğeye verir.
      const opener = openers.get(this);
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        focusElement.call(opener);
      }
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    },
  };
  for (const [name, value] of Object.entries(methods)) {
    override(HTMLDialogElement.prototype, name, { value, writable: true });
  }
}

// `:modal` yalnızca `showModal` ile açılmış pencereyi seçer.
function installModalSelector() {
  const targets: [object, string[]][] = [
    [Element.prototype, ['matches', 'closest', 'querySelector', 'querySelectorAll']],
    [Document.prototype, ['querySelector', 'querySelectorAll']],
  ];
  for (const [target, names] of targets) {
    for (const name of names) {
      const original = (target as Record<string, any>)[name];
      override(target, name, {
        writable: true,
        value(this: unknown, selector: string) {
          return original.call(this, String(selector).replaceAll(':modal', '[data-test-modal]'));
        },
      });
    }
  }
}

function installContentEditable() {
  if ('isContentEditable' in HTMLElement.prototype) return;
  override(HTMLElement.prototype, 'isContentEditable', {
    get(this: HTMLElement) {
      const host = this.closest('[contenteditable]');
      return host !== null && host.getAttribute('contenteditable') !== 'false';
    },
  });
}

beforeEach(() => {
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/tags': () => json(200, { tags: [] }),
    'GET /api/articles': () => list(articles),
    'GET /api/articles/yazi-3': () => json(200, { article: articles[0] }),
    'GET /api/articles/yazi-3/comments': () => json(200, { comments: [] }),
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: /min-width/.test(query),
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  installDialog();
  installModalSelector();
  installContentEditable();
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const restore of restores.reverse()) restore();
  restores = [];
});

// --- yardımcılar ---

async function renderApp(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
  await waitFor(
    () => expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0'),
    { timeout: 3000 },
  );
}

const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.preview-link'));

async function openList(path = '/tag/gezi') {
  await renderApp(path);
  await waitFor(() => expect(links()).toHaveLength(3));
}

const searchBox = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Makale ara' });

// Tuşa odaktaki öğede basar; `keydown` engellenmediyse `true` döner.
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const target = document.activeElement ?? document.body;
  const proceed = fireEvent.keyDown(target, { key, ...init });
  fireEvent.keyUp(target, { key, ...init });
  return proceed;
}

const shortcuts = () => screen.queryByRole('dialog', { name: 'Klavye kısayolları' });

async function openShortcuts() {
  press('?', { shiftKey: true });
  await waitFor(() => expect(shortcuts()).not.toBeNull());
  return shortcuts() as HTMLDialogElement;
}

// Tarayıcıda `Esc`: `keydown`, engellenmezse pencerede `cancel`, o da engellenmezse kapanma.
function pressEscape() {
  const dialog = shortcuts() as HTMLDialogElement;
  const target = document.activeElement ?? document.body;
  if (!fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' })) return;
  if (!dialog.isConnected || !dialog.open || !dialog.hasAttribute('data-test-modal')) return;
  let proceed = true;
  act(() => {
    proceed = dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  });
  if (proceed && dialog.open) act(() => dialog.close());
}

const expectClosed = () => waitFor(() => expect(shortcuts()).toBeNull());

function inject(html: string, selector: string) {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.append(host);
  return host.querySelector<HTMLElement>(selector)!;
}

// Hiçbir kısayol çalışmaz ve tuşların varsayılan davranışı engellenmez.
function expectIgnored(init: KeyboardEventInit = {}) {
  const focused = document.activeElement;
  const address = window.location.pathname + window.location.search;
  for (const key of ['/', '?', 'j', 'k', 'J', 'K']) {
    expect(press(key, init), `${key} engellenmemeli`).toBe(true);
    expect(document.activeElement, `${key} odağı taşımamalı`).toBe(focused);
  }
  expect(window.location.pathname + window.location.search).toBe(address);
  expect(shortcuts()).toBeNull();
}

// Kısayolların aslında çalıştığını gösterir.
function expectSelectsFirst() {
  act(() => (document.activeElement as HTMLElement | null)?.blur());
  press('j');
  expect(document.activeElement).toBe(links()[0]);
}

// --- 1.1: dinleyicinin çalışmadığı durumlar ---

test.each([
  ['input', '<input type="text">', 'input'],
  ['textarea', '<textarea></textarea>', 'textarea'],
  ['select', '<select><option>bir</option></select>', 'select'],
])('[add-keyboard-shortcuts#1.1] shortcuts are ignored while a %s has focus', async (_, html, selector) => {
  await openList();
  const field = inject(html, selector);
  act(() => field.focus());

  expectIgnored();
  expectSelectsFirst();
});

test.each([
  ['the editable element', '<div contenteditable="true" tabindex="0">metin</div>', '[contenteditable]'],
  ['a child of it', '<div contenteditable="true"><span tabindex="0">metin</span></div>', 'span'],
])('[add-keyboard-shortcuts#1.6] shortcuts are ignored when focus is on %s', async (_, html, selector) => {
  await openList();
  const field = inject(html, selector);
  act(() => field.focus());

  expectIgnored();
  expectSelectsFirst();
});

test('[add-keyboard-shortcuts#1.6] shortcuts are ignored in the search filter select', async () => {
  await openList('/?q=yazi');
  const select = screen.getByRole('combobox', { name: 'Sıralama' });
  act(() => select.focus());

  expectIgnored();
  expectSelectsFirst();
});

test.each(['ctrlKey', 'altKey', 'metaKey'] as const)(
  '[add-keyboard-shortcuts#1.6] a key pressed with %s is not a shortcut',
  async (modifier) => {
    await openList();

    expectIgnored({ [modifier]: true });
    expectSelectsFirst();
  },
);

test('[add-keyboard-shortcuts#1.1] keys pressed while composing text are ignored', async () => {
  await openList();

  expectIgnored({ isComposing: true });
  expectSelectsFirst();
});

test('[add-keyboard-shortcuts#1.1] an already prevented key event is ignored', async () => {
  let prevent = true;
  const stop = (event: Event) => {
    if (prevent) event.preventDefault();
  };
  window.addEventListener('keydown', stop, true);
  restores.push(() => window.removeEventListener('keydown', stop, true));
  await openList();

  for (const key of ['/', '?', 'j']) press(key);

  expect(document.activeElement).toBe(document.body);
  expect(window.location.pathname).toBe('/tag/gezi');
  expect(shortcuts()).toBeNull();
  prevent = false;
  expectSelectsFirst();
});

test('[add-keyboard-shortcuts#1.6] shortcuts are ignored while a modal dialog is open', async () => {
  await openList();
  const dialog = inject('<dialog><button type="button">Tamam</button></dialog>', 'dialog');
  act(() => (dialog as HTMLDialogElement).showModal());

  for (const key of ['/', '?', 'j', 'k']) press(key);

  expect(document.activeElement).toBe(dialog.querySelector('button'));
  expect(window.location.pathname).toBe('/tag/gezi');
  expect(shortcuts()).toBeNull();
  act(() => (dialog as HTMLDialogElement).close());
  expectSelectsFirst();
});

// --- 1.2: `/` ---

test('[add-keyboard-shortcuts#1.2] / focuses the search box and is not typed into it', async () => {
  await renderApp('/');

  const proceed = press('/');

  expect(proceed).toBe(false);
  expect(document.activeElement).toBe(searchBox());
  expect(searchBox()!.value).toBe('');
});

test('[add-keyboard-shortcuts#1.2] / keeps the current search text and address', async () => {
  await renderApp('/?q=yazi');

  press('/');

  expect(document.activeElement).toBe(searchBox());
  expect(searchBox()!.value).toBe('yazi');
  expect(window.location.search).toBe('?q=yazi');
});

test.each(['/tag/gezi', '/article/yazi-3', '/olmayan-sayfa'])(
  '[add-keyboard-shortcuts#1.6] / on %s opens the home page and focuses the search box',
  async (path) => {
    await renderApp(path);
    expect(searchBox()).toBeNull();

    const proceed = press('/');

    expect(proceed).toBe(false);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
      expect(searchBox()).not.toBeNull();
      expect(document.activeElement).toBe(searchBox());
    });
  },
);

// --- 1.3: `j` / `k` ---

test('[add-keyboard-shortcuts#1.6] j and k move between cards and stay at the ends', async () => {
  await openList();
  const [first, second, third] = links();

  press('j');
  expect(document.activeElement).toBe(first);
  press('k');
  expect(document.activeElement).toBe(first);
  press('j');
  expect(document.activeElement).toBe(second);
  press('j');
  expect(document.activeElement).toBe(third);
  press('j');
  expect(document.activeElement).toBe(third);
  press('k');
  expect(document.activeElement).toBe(second);
});

test('[add-keyboard-shortcuts#1.6] uppercase J and K work like j and k', async () => {
  await openList();
  const [first, second] = links();

  press('J', { shiftKey: true });
  press('J', { shiftKey: true });
  expect(document.activeElement).toBe(second);
  press('K', { shiftKey: true });
  expect(document.activeElement).toBe(first);
});

test('[add-keyboard-shortcuts#1.3] k selects the first card when focus is outside the cards', async () => {
  await openList();
  const outside = screen.getAllByRole('link', { name: 'Genel Akış' })[0];
  act(() => outside.focus());

  press('k');

  expect(document.activeElement).toBe(links()[0]);
});

test.each([
  ['j', 2],
  ['k', 0],
])(
  '[add-keyboard-shortcuts#1.3] %s continues from the card whose button has focus',
  async (key, expected) => {
    await openList();
    const button = screen.getAllByRole('button', { name: /^Favorilere Ekle/ })[1];
    act(() => button.focus());

    press(key);

    expect(document.activeElement).toBe(links()[expected]);
  },
);

test('[add-keyboard-shortcuts#1.3] the selected card is brought into view', async () => {
  const scrolled: Element[] = [];
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value(this: Element) {
      scrolled.push(this);
    },
  });
  await openList();
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');

  press('j');

  const link = links()[0];
  expect(document.activeElement).toBe(link);
  // Odaklanma sayfayı kendisi kaydırır; kaydırması engellendiyse ayrıca kaydırılmalıdır.
  const focusScrolls = focus.mock.calls.some(
    ([options], index) => focus.mock.contexts[index] === link && !options?.preventScroll,
  );
  const card = link.closest('.article-preview')!;
  expect(focusScrolls || scrolled.some((element) => card.contains(element))).toBe(true);
});

test('[add-keyboard-shortcuts#1.3] j does nothing on a page without cards', async () => {
  routes['GET /api/articles'] = () => list([]);
  await renderApp('/tag/gezi');
  await screen.findByText('Henüz makale yok.');

  press('j');
  press('k');

  expect(document.activeElement).toBe(document.body);
});

test('[add-keyboard-shortcuts#1.3] j does nothing while the list is still loading', async () => {
  let respond!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  routes['GET /api/articles'] = () => pending;
  await renderApp('/tag/gezi');

  press('j');
  await act(async () => respond(list(articles)));
  await waitFor(() => expect(links()).toHaveLength(3));

  expect(document.activeElement).toBe(document.body);
  press('j');
  expect(document.activeElement).toBe(links()[0]);
});

// --- 1.4: kısayol penceresi ---

test('[add-keyboard-shortcuts#1.4] ? opens a modal window listing every key with a description', async () => {
  await openList();

  const dialog = await openShortcuts();

  expect(dialog.tagName).toBe('DIALOG');
  expect(dialog.hasAttribute('data-test-modal')).toBe(true);
  expect(screen.getByRole('button', { name: 'Kapat' })).toBeDefined();

  const keys = ['/', 'j', 'k', 'Enter', '?', 'Esc'];
  const words = (node: Node): string[] =>
    node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '').split(/[\s,:]+/).filter(Boolean)
      : Array.from(node.childNodes).flatMap(words);
  const describes = (text: string[]) =>
    text.some((word) => !keys.includes(word) && /\p{L}{2,}/u.test(word));
  const elements = Array.from(dialog.querySelectorAll('*'));
  for (const key of keys) {
    // Tuş, ya açıklamasıyla aynı satırdadır ya da açıklaması hemen yanındaki öğededir.
    const described = elements.some((element) => {
      const own = words(element);
      if (!own.includes(key) || own.some((word) => word !== key && keys.includes(word))) {
        return false;
      }
      const next = element.nextElementSibling;
      return describes(own) || (next !== null && describes(words(next)));
    });
    expect(described, `${key} açıklamasıyla yazılı olmalı`).toBe(true);
  }
});

test.each(['Esc', 'Kapat'])(
  '[add-keyboard-shortcuts#1.4] closing with %s returns focus without scrolling',
  async (way) => {
    await openList();
    press('j');
    press('j');
    const opener = links()[1];
    expect(document.activeElement).toBe(opener);
    await openShortcuts();
    const focus = vi.spyOn(opener, 'focus');

    if (way === 'Esc') pressEscape();
    else fireEvent.click(screen.getByRole('button', { name: 'Kapat' }));

    await expectClosed();
    expect(document.activeElement).toBe(opener);
    for (const [options] of focus.mock.calls) expect(options?.preventScroll).toBe(true);
  },
);

test('[add-keyboard-shortcuts#1.4] the window can be opened again after closing', async () => {
  await openList();
  await openShortcuts();
  pressEscape();
  await expectClosed();

  await openShortcuts();
  fireEvent.click(screen.getByRole('button', { name: 'Kapat' }));
  await expectClosed();

  await openShortcuts();
});

test('[add-keyboard-shortcuts#1.6] other shortcuts do nothing while the window is open', async () => {
  await openList();
  const dialog = await openShortcuts();

  for (const key of ['j', 'k', '/']) press(key);

  expect(window.location.pathname).toBe('/tag/gezi');
  expect(shortcuts()).toBe(dialog);
  expect(dialog.contains(document.activeElement)).toBe(true);
  pressEscape();
  await expectClosed();
  expect(links()).not.toContain(document.activeElement);
});

// --- 1.5: pencerenin görünümü ---

test.each(['light', 'dark'])(
  '[add-keyboard-shortcuts#1.5] in the %s theme the window looks like the other windows and fits 360 px',
  async (theme) => {
    await openList();
    const dialog = await openShortcuts();
    document.documentElement.setAttribute('data-theme', theme);
    // Silme onayı penceresinin stili ölçüttür.
    const reference = inject('<dialog class="article-dialog">x</dialog>', 'dialog');

    const styles = computedStyles(360);
    const background = styles.background(dialog);

    expect(background).toEqual(styles.background(reference));
    expect(styles.color(dialog)).toEqual(styles.color(reference));
    expect(contrast(styles.color(dialog), background)).toBeGreaterThanOrEqual(4.5);
    if (theme === 'dark') expect(luminance(background)).toBeLessThan(0.2);
    else expect(luminance(background)).toBeGreaterThan(0.8);
    for (const element of [dialog, ...dialog.querySelectorAll('*')]) {
      expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(360);
      expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(360);
    }
  },
);
