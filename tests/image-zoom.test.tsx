// add-image-zoom unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom <dialog> yöntemlerini, `Esc` tuşunu ve klavyenin düğmeye
// tıklamasını sağlamaz; tarayıcının bu davranışları burada taklit edilir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, luminance, type Rgba } from './css-cascade';

const reader = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const author = { username: 'jake', bio: null, image: null, following: false };

const body = [
  'Giriş paragrafı.',
  '![Harita](https://example.com/harita.png)',
  '![](https://example.com/adsiz.png)',
  '![*Eski* "harita" & <plan>](https://example.com/plan.png)',
  '[![Logo](https://example.com/logo.png)](/)',
  '[metin ![İçteki](https://example.com/ic.png) devam](#bolum)',
  'Son paragraf.',
].join('\n\n');

const article = {
  slug: 'resimli-yazi',
  title: 'Resimli yazı',
  description: 'Açıklama',
  body,
  tagList: ['harita'],
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  readingProgress: 0,
  author,
};

const ZOOM_NAME = /^Resmi büyüt/;
const TOKEN = 'paylasim-anahtari';

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;
let navigateTo: (to: string | number) => unknown;

function on(route: string, handler: () => Response) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

// --- <dialog> taklidi ---

const dialogMethods = ['showModal', 'show', 'close'] as const;
const originalDialog = dialogMethods.map(
  (name) => [name, Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name)] as const,
);
const focusElement = HTMLElement.prototype.focus;
let modals: Set<Element>;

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
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      modals.add(this);
      open.call(this);
    },
    show: open,
    close(this: HTMLDialogElement) {
      if (!this.open) return;
      this.removeAttribute('open');
      // Tarayıcı odağı, sayfayı kaydırmadan, pencereden önce odakta olan öğeye verir.
      const opener = openers.get(this);
      if (opener instanceof HTMLElement && opener.isConnected) focusElement.call(opener);
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    },
  });
}

beforeEach(() => {
  routes = {};
  modals = new Set();
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [article], articlesCount: 1 }));
  on(`GET /api/articles/${article.slug}`, () => json(200, { article }));
  on(`GET /api/articles/${article.slug}/comments`, () => json(200, { comments: [] }));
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
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.documentElement.removeAttribute('data-theme');
  for (const [name, descriptor] of originalDialog) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderApp(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    const navigate = useNavigate();
    navigateTo = navigate as (to: string | number) => unknown;
    return null;
  }

  render(
    <BrowserRouter>
      <App />
      <Probe />
    </BrowserRouter>,
  );
}

async function waitForBody() {
  await waitFor(
    () => {
      expect(document.querySelector('.article-content img')).not.toBeNull();
      expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0');
    },
    { timeout: 3000 },
  );
}

async function openArticle() {
  await renderApp(`/article/${article.slug}`);
  await waitForBody();
}

// --- yardımcılar ---

const bodyImage = (file: string) =>
  document.querySelector<HTMLImageElement>(`.article-content img[src$="/${file}"]`)!;

// Açık resim penceresi: içinde resim bulunan açık <dialog>.
const zoomDialog = () =>
  Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).find((dialog) =>
    dialog.querySelector('img'),
  ) ?? null;

const zoomButton = (name: string) => screen.getByRole('button', { name });

const closeButton = () => {
  const found = Array.from(zoomDialog()!.querySelectorAll('button')).find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent)?.trim() === 'Kapat',
  );
  expect(found, 'Kapat butonu').toBeDefined();
  return found!;
};

async function expectOpen(): Promise<HTMLDialogElement> {
  await waitFor(() => expect(zoomDialog()).not.toBeNull());
  return zoomDialog()!;
}

const expectClosed = () => waitFor(() => expect(zoomDialog()).toBeNull());

// Fareyle tıklanan odaklanabilir öğe tarayıcıda odağı da alır.
async function openByClick(name = 'Resmi büyüt: Harita') {
  const opener = zoomButton(name);
  act(() => opener.focus());
  fireEvent.click(opener);
  return { opener, dialog: await expectOpen() };
}

// Tuşa basıp bırakır. Yerel <button> için tarayıcının ürettiği `click` de taklit edilir.
// `keydown` engellenmediyse `true` döner.
function press(target: Element, key: 'Enter' | ' '): boolean {
  const code = key === ' ' ? 'Space' : key;
  const native = target.tagName === 'BUTTON';
  const down = fireEvent.keyDown(target, { key, code });
  if (native && down && key === 'Enter') fireEvent.click(target);
  const up = fireEvent.keyUp(target, { key, code });
  if (native && down && up && key === ' ') fireEvent.click(target);
  return down;
}

// Tarayıcıda `Esc`: `keydown`, engellenmezse modal pencerede `cancel`, o da engellenmezse kapanma.
function pressEscape() {
  const dialog = zoomDialog()!;
  const target = document.activeElement ?? document.body;
  if (!fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' })) return;
  if (!dialog.open || !modals.has(dialog)) return;
  let proceed = true;
  act(() => {
    proceed = dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  });
  if (proceed && dialog.open) act(() => dialog.close());
}

// Arkadaki sayfanın kaydırılması engellenmiş mi?
function scrollLocked(): boolean {
  const styles = computedStyles(1280);
  const roots = [document.documentElement, document.body];
  const clipped = roots.some((element) =>
    ['overflow', 'overflow-y'].some((property) =>
      /^(hidden|clip)/.test(styles.value(element, property) ?? ''),
    ),
  );
  if (clipped || styles.value(document.body, 'position') === 'fixed') return true;
  const target = zoomDialog() ?? document.body;
  return !fireEvent.wheel(target, { deltaY: 100 });
}

// --- 1.1: düğme öznitelikleri ---

test.each([
  ['Resmi büyüt: Harita', 'harita.png'],
  ['Resmi büyüt', 'adsiz.png'],
  ['Resmi büyüt: Eski "harita" & <plan>', 'plan.png'],
])('[add-image-zoom#1.1] the body image is a focusable button named %s', async (name, file) => {
  await openArticle();

  const button = screen.getByRole('button', { name });

  const image = bodyImage(file);
  expect(button === image || button.contains(image)).toBe(true);
  expect(button.tabIndex).toBe(0);
});

test('[add-image-zoom#1.1] an image whose unsafe link is dropped is still a button', async () => {
  on(`GET /api/articles/${article.slug}`, () =>
    json(200, {
      article: { ...article, body: '[![Harita](https://example.com/harita.png)](javascript:x)' },
    }),
  );
  await openArticle();

  expect(screen.queryByRole('button', { name: 'Resmi büyüt: Harita' })).not.toBeNull();
});

test('[add-image-zoom#1.1] images inside links are not buttons', async () => {
  await openArticle();

  // Link içinde olmayan üç resim düğmedir.
  expect(screen.getAllByRole('button', { name: ZOOM_NAME })).toHaveLength(3);
  for (const file of ['logo.png', 'ic.png']) {
    const image = bodyImage(file);
    expect(image.getAttribute('role')).toBeNull();
    expect(image.getAttribute('tabindex')).toBeNull();
    expect(image.closest('button, [role="button"]')).toBeNull();
    expect(image.closest('a')).not.toBeNull();
  }
});

test('[add-image-zoom#1.6] clicking a linked image follows the link and opens no window', async () => {
  await openArticle();
  let prevented: boolean | undefined;
  const record = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', record);

  fireEvent.click(bodyImage('ic.png'));
  document.removeEventListener('click', record);

  expect(prevented).toBe(false);
  expect(zoomDialog()).toBeNull();
  // Link içinde olmayan resim aynı sayfada pencere açar.
  await openByClick();
});

test('[add-image-zoom#1.1] the shared draft page has no image buttons', async () => {
  on(`GET /api/draft-links/${TOKEN}`, () => json(200, { article: { ...article, draft: true } }));
  await renderApp(`/draft/${TOKEN}`);
  await waitForBody();

  expect(screen.queryAllByRole('button', { name: ZOOM_NAME })).toEqual([]);
  const image = bodyImage('harita.png');
  expect(image.getAttribute('role')).toBeNull();
  expect(image.getAttribute('tabindex')).toBeNull();
  fireEvent.click(image);
  expect(zoomDialog()).toBeNull();
});

test('[add-image-zoom#1.6] the version preview has no image buttons', async () => {
  localStorage.setItem('jwtToken', reader.token);
  on('GET /api/user', () => json(200, { user: reader }));
  const saved = '2026-12-28T11:00:00.000Z';
  on(`GET /api/articles/${article.slug}/versions`, () =>
    json(200, { versions: [{ id: 1, title: 'Eski başlık', savedAt: saved }] }),
  );
  on(`GET /api/articles/${article.slug}/versions/1`, () =>
    json(200, {
      version: {
        id: 1,
        title: 'Eski başlık',
        description: 'Açıklama',
        body,
        tagList: [],
        savedAt: saved,
      },
    }),
  );
  await renderApp(`/article/${article.slug}/versions`);
  fireEvent.click(await screen.findByRole('button', { name: /Eski başlık/ }, { timeout: 3000 }));
  await waitFor(() => expect(document.querySelector('.version-content img')).not.toBeNull());

  expect(screen.queryAllByRole('button', { name: ZOOM_NAME })).toEqual([]);
  const image = document.querySelector<HTMLImageElement>('.version-content img')!;
  expect(image.getAttribute('tabindex')).toBeNull();
  fireEvent.click(image);
  expect(zoomDialog()).toBeNull();
});

// --- 1.2: resim penceresi ---

test('[add-image-zoom#1.2] the window is a modal dialog with the same image and a Kapat button', async () => {
  await openArticle();

  const { dialog } = await openByClick();

  expect(modals.has(dialog)).toBe(true);
  const image = dialog.querySelector('img')!;
  expect(image.getAttribute('src')).toBe(bodyImage('harita.png').getAttribute('src'));
  expect(image.getAttribute('alt')).toBe('Harita');
  expect(computedStyles(1280).displayed(closeButton())).toBe(true);
});

// `::backdrop` kurallarında pencereye verilen zemin.
function backdropColors(dialog: Element): string[] {
  const styles = computedStyles(1280);
  const css = readFileSync('public/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).flatMap(([, selectors, block]) => {
    const applies = selectors.split(',').some((selector) => {
      const [base, rest] = selector.trim().split('::backdrop');
      return rest !== undefined && dialog.matches(base || '*');
    });
    const value = applies ? /background(?:-color)?\s*:\s*([^;]+)/.exec(block)?.[1].trim() : null;
    if (!value) return [];
    const name = /^var\((--[\w-]+)/.exec(value)?.[1];
    return [name ? (styles.value(dialog, name) ?? value) : value];
  });
}

function darkColor(value: string): boolean {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(value)?.[1];
  const full = hex && hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const channels = full
    ? full.match(/../g)!.map((pair) => parseInt(pair, 16))
    : /^rgba?\(([^)]*)\)/.exec(value)?.[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (!channels) return /^black\b/.test(value);
  return luminance([channels[0], channels[1], channels[2], 1] as Rgba) < 0.1;
}

test.each(['light', 'dark'])(
  '[add-image-zoom#1.2] in the %s theme the window covers the screen on a dark ground',
  async (theme) => {
    await openArticle();
    const { dialog } = await openByClick();
    document.documentElement.setAttribute('data-theme', theme);

    for (const width of [360, 1280]) {
      const styles = computedStyles(width);
      // Tarayıcı <dialog>'u içeriği kadar boyutlar ve sınırlar; ikisi de ezilmelidir.
      for (const property of ['width', 'height']) {
        expect(styles.value(dialog, property), property).toMatch(
          /^(100(%|d?v[wh]|[sl]v[wh])|auto|stretch)$/,
        );
        expect(styles.value(dialog, `max-${property}`), `max-${property}`).toMatch(
          /^(none|100(%|d?v[wh]|[sl]v[wh]))$/,
        );
      }
    }
    const styles = computedStyles(1280);
    let ground: Rgba | undefined;
    for (let node: Element | null = dialog.querySelector('img'); node; node = node.parentElement) {
      const color = styles.background(node);
      if (color[3] >= 0.7) ground = color;
      if (ground || node === dialog) break;
    }
    const dark = ground ? luminance(ground) < 0.1 : backdropColors(dialog).some(darkColor);
    expect(dark).toBe(true);
  },
);

test('[add-image-zoom#1.2] the image fits the screen without exceeding its real size', async () => {
  await openArticle();
  const { dialog } = await openByClick();
  const image = dialog.querySelector('img')!;

  for (const width of [360, 1280]) {
    const styles = computedStyles(width);
    const fit = styles.value(image, 'object-fit') ?? 'fill';
    for (const property of ['width', 'height']) {
      const size = styles.value(image, property) ?? 'auto';
      const limit = styles.value(image, `max-${property}`) ?? 'none';
      expect(size !== 'auto' || limit !== 'none', `${property} sınırlı`).toBe(true);
      // Gerçek boyuttan büyük çizilmez.
      expect(size === 'auto' || /^(scale-down|none)$/.test(fit), `${property} büyümez`).toBe(true);
    }
  }
});

test('[add-image-zoom#1.2] the window leaves room for the phone safe areas', async () => {
  await openArticle();
  const { dialog } = await openByClick();
  const styles = computedStyles(360);
  const properties = ['padding', 'margin', 'top', 'right', 'bottom', 'left', 'inset'].concat(
    ['top', 'right', 'bottom', 'left'].flatMap((side) => [`padding-${side}`, `margin-${side}`]),
    ['width', 'height', 'max-width', 'max-height'],
  );

  const values = [dialog, ...Array.from(dialog.querySelectorAll('*'))].flatMap((element) =>
    properties.map((property) => styles.value(element, property) ?? ''),
  );

  for (const side of ['top', 'bottom']) {
    expect(
      values.some((value) => value.includes(`safe-area-inset-${side}`)),
      side,
    ).toBe(true);
  }
});

// --- 1.3: açma ve kapatma ---

test('[add-image-zoom#1.3] opening moves the focus to Kapat', async () => {
  await openArticle();

  await openByClick();

  await waitFor(() => expect(document.activeElement).toBe(closeButton()));
});

test.each([
  ['Enter', 'Enter'],
  ['the space bar', ' '],
] as const)('[add-image-zoom#1.3] %s opens the window', async (_label, key) => {
  await openArticle();
  const opener = zoomButton('Resmi büyüt: Harita');
  act(() => opener.focus());

  const notPrevented = press(opener, key);

  const dialog = await expectOpen();
  expect(dialog.querySelector('img')!.getAttribute('alt')).toBe('Harita');
  // Boşluk tuşu sayfayı kaydırmaz; yerel düğmede bunu tarayıcı kendisi sağlar.
  if (key === ' ' && opener.tagName !== 'BUTTON') expect(notPrevented).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(closeButton()));
});

test.each([
  ['Kapat', () => fireEvent.click(closeButton())],
  ['Esc', () => pressEscape()],
  [
    'a click beside the image',
    () => fireEvent.click(zoomDialog()!.querySelector('img')!.parentElement!),
  ],
])(
  '[add-image-zoom#1.3] %s closes the window and focuses the image without scrolling',
  async (_label, close) => {
    await openArticle();
    const { opener } = await openByClick();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    close();

    await expectClosed();
    await waitFor(() => expect(document.activeElement).toBe(opener));
    focus.mock.contexts.forEach((context, index) => {
      if (context === opener) {
        expect(focus.mock.calls[index][0]).toMatchObject({ preventScroll: true });
      }
    });
    expect(window.location.pathname).toBe(`/article/${article.slug}`);
  },
);

test('[add-image-zoom#1.3] the focus returns even if the click did not focus the image', async () => {
  await openArticle();
  const opener = zoomButton('Resmi büyüt');

  fireEvent.click(opener);
  await expectOpen();
  fireEvent.click(closeButton());

  await expectClosed();
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

test('[add-image-zoom#1.6] clicking the image in the window keeps it open', async () => {
  await openArticle();
  const { dialog } = await openByClick();

  fireEvent.click(dialog.querySelector('img')!);
  await act(async () => {});

  expect(zoomDialog()).toBe(dialog);
});

test('[add-image-zoom#1.3] after closing, another image can be opened', async () => {
  await openArticle();
  await openByClick();
  pressEscape();
  await expectClosed();

  const { dialog } = await openByClick('Resmi büyüt');

  expect(dialog.querySelector('img')!.getAttribute('src')).toBe(
    bodyImage('adsiz.png').getAttribute('src'),
  );
  expect(screen.getAllByRole('button', { name: ZOOM_NAME, hidden: true })).toHaveLength(3);
});

// --- 1.4: kaydırma kilidi ---

test.each([
  ['Kapat', () => fireEvent.click(closeButton())],
  ['Esc', () => pressEscape()],
])(
  '[add-image-zoom#1.4] the page does not scroll while open and scrolls again after %s',
  async (_label, close) => {
    await openArticle();
    expect(scrollLocked()).toBe(false);

    await openByClick();
    await waitFor(() => expect(scrollLocked()).toBe(true));
    close();

    await expectClosed();
    await waitFor(() => expect(scrollLocked()).toBe(false));
  },
);

test.each([
  ['navigating to another page', '/'],
  ['the browser back button', -1],
])('[add-image-zoom#1.4] %s removes the window and the scroll lock', async (_label, to) => {
  await renderApp('/');
  await waitFor(() => expect(document.querySelector('.article-preview h1')).not.toBeNull());
  await act(async () => {
    await navigateTo(`/article/${article.slug}`);
  });
  await waitForBody();
  await openByClick();
  await waitFor(() => expect(scrollLocked()).toBe(true));

  await act(async () => {
    await navigateTo(to);
  });

  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(document.querySelector('.article-content')).toBeNull();
  });
  expect(document.querySelector('dialog[open]')).toBeNull();
  expect(scrollLocked()).toBe(false);
});

// --- 1.5: yazdırma ---

test('[add-image-zoom#1.5] the open window is not printed', async () => {
  await openArticle();
  const { dialog } = await openByClick();
  expect(computedStyles(1280).displayed(dialog)).toBe(true);

  const print = computedStyles(794, 'print');

  expect(print.displayed(dialog)).toBe(false);
});
