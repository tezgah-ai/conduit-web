// add-cover-toggle unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade) doğrulanır.
// Gizlenen kapak hiç çizilmeyebilir ya da `display: none` olabilir; ikisi de geçerlidir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast, rgb } from './css-cascade';
import * as prototype from './kanal-prototype';

type Account = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
  hideCovers: boolean;
};

const anna: Account = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

const jake: Account = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

function tagFor(index: number): string {
  let number = 0;
  while (prototype.hash(`etiket${number}`) % prototype.PAL.length !== index) number++;
  return `etiket${number}`;
}

const article = (title: string, changes: Record<string, unknown> = {}) => ({
  slug: title.toLowerCase().replaceAll(' ', '-'),
  title,
  description: 'Kısa açıklama',
  body: 'Gövde paragrafı.',
  tagList: [tagFor(1)],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
  ...changes,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let store: ReturnType<typeof article>[];
// Sunucudaki hesap.
let account: Account;
// `PUT /api/user` isteklerinin `user` nesneleri.
let puts: Record<string, unknown>[];
// Verilirse `GET /api/user` cevabı bu söz çözülene kadar bekler.
let pendingUser: Promise<Response> | null;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const path = url.pathname;
  const list = () =>
    json(200, {
      articles: store.map(({ body: _body, ...rest }) => rest),
      articlesCount: store.length,
    });

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/user' && method === 'PUT') {
    const changes = JSON.parse(String(init?.body)).user;
    puts.push(changes);
    const { password: _password, ...fields } = changes;
    account = { ...account, ...fields };
    account.bio = account.bio || null;
    account.image = account.image || null;
    return json(200, { user: account });
  }
  if (path === '/api/user') return pendingUser ?? json(200, { user: account });
  if (path === '/api/users/login') return json(200, { user: account });
  if (path === '/api/user/deleted-articles') return json(200, { articles: [] });
  if (path.startsWith('/api/profiles/')) {
    return json(200, {
      profile: {
        username: decodeURIComponent(path.split('/')[3]),
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
        blocking: false,
      },
    });
  }
  if (
    [
      '/api/articles',
      '/api/articles/feed',
      '/api/articles/drafts',
      '/api/user/read-later',
    ].includes(path)
  ) {
    return list();
  }
  for (const item of store) {
    const base = `/api/articles/${encodeURIComponent(item.slug)}`;
    if (path === base) return json(200, { article: item });
    if (path === `${base}/comments`) return json(200, { comments: [] });
    if (path === `${base}/reads`) return json(200, { readCount: 7 });
    if (path === `${base}/progress`) return new Response(null, { status: 204 });
  }
  return json(404, { errors: { resource: ['not found'] } });
}

function signIn(changes: Partial<Account> = {}, base: Account = anna) {
  account = { ...base, ...changes };
  localStorage.setItem('jwtToken', account.token);
}

function resetDocument() {
  const root = document.documentElement;
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
}

beforeEach(() => {
  store = [article('Makale A')];
  account = { ...anna };
  puts = [];
  pendingUser = null;
  localStorage.clear();
  resetDocument();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDocument();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Her çağrı sayfanın yeni açılmasına karşılık gelir (localStorage korunur).
async function openApp(path: string) {
  cleanup();
  resetDocument();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));

const find = (selector: string, parent: ParentNode = document) => {
  const element = parent.querySelector<HTMLElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const authState = () =>
  (window as unknown as { __conduit_debug__: { getAuthState(): string } }).__conduit_debug__
    .getAuthState();

const shown = (count: number) =>
  waitFor(() => expect(all('.article-preview')).toHaveLength(count));

async function articleShown() {
  await waitFor(() => find('.article-content p'));
}

const WIDTHS = [360, 1280];

// Yerleşimde yer kaplayan öğeler: kendisi ve atalarından hiçbiri gizlenmemiş olanlar.
function takingSpace(selector: string, width: number) {
  const styles = computedStyles(width);
  return all(selector).filter((element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (node.hasAttribute('hidden') || styles.value(node, 'display') === 'none') return false;
    }
    return true;
  });
}

const CARD_COVERS = '.article-preview .cover';
const BANNER_COVERS = '.article-page .banner .cover';

function expectNoCover(selector: string) {
  for (const width of WIDTHS) {
    expect(takingSpace(selector, width), `${width}: ${selector}`).toHaveLength(0);
  }
}

function expectCovers(selector: string, count: number) {
  for (const width of WIDTHS) {
    expect(takingSpace(selector, width), `${width}: ${selector}`).toHaveLength(count);
  }
}

type Look = 'light' | 'dark' | 'paper';

function setLook(look: Look) {
  const root = document.documentElement;
  root.setAttribute('data-theme', look === 'dark' ? 'dark' : 'light');
  root.setAttribute('data-paper', look === 'paper' ? 'on' : 'off');
}

const background = (element: Element) => rgb(computedStyles().visibleBackground(element));

const ratio = (element: Element) => {
  const styles = computedStyles();
  return contrast(styles.color(element), styles.visibleBackground(element));
};

// Öğenin renge bağlı görünümü.
function appearance(element: Element) {
  const styles = computedStyles();
  return {
    color: rgb(styles.color(element)),
    background: rgb(styles.visibleBackground(element)),
    border: rgb(styles.borderColor(element, 'top')),
    outline: styles.value(element, 'outline') ?? '',
  };
}

const checkbox = () =>
  screen.getByRole('checkbox', { name: 'Kapakları gizle' }) as HTMLInputElement;

async function openSettings(changes: Partial<Account> = {}) {
  signIn(changes);
  await openApp('/settings');
  await waitFor(() => find('input[name="hideCovers"]'));
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));

const saved = (count: number) => waitFor(() => expect(puts).toHaveLength(count));

const fill = (selector: string, value: string) =>
  fireEvent.change(find(selector), { target: { value } });

const follow = (href: string) => fireEvent.click(find(`nav.navbar a[href="${href}"]`));

// 2.1: onay kutusu

test.each([false, true])(
  '[add-cover-toggle#2.1] the checkbox opens with the account value %s',
  async (hideCovers) => {
    await openSettings({ hideCovers });

    expect(checkbox().getAttribute('name')).toBe('hideCovers');
    expect(checkbox().type).toBe('checkbox');
    expect(checkbox().checked).toBe(hideCovers);
  },
);

test('[add-cover-toggle#2.1] the checkbox is in the profile form above the save button', async () => {
  await openSettings();

  const button = screen.getByRole('button', { name: 'Ayarları Kaydet' });
  const form = button.closest('form')!;
  expect(form.contains(find('input[name="username"]'))).toBe(true);
  expect(form.contains(checkbox())).toBe(true);
  expect(
    checkbox().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(all('.settings-page h2').map((heading) => heading.textContent)).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
});

// 2.2: gönderme kuralı

test.each([
  [false, true],
  [true, false],
])(
  '[add-cover-toggle#2.2] changing the checkbox from %s sends %s as a boolean',
  async (before, after) => {
    await openSettings({ hideCovers: before });

    fireEvent.click(checkbox());
    save();
    await saved(1);

    expect(puts[0].hideCovers).toBe(after);
    expect(checkbox().checked).toBe(after);
  },
);

test.each([false, true])(
  '[add-cover-toggle#2.2] an untouched checkbox (%s) is not sent and a stale form keeps the other choice',
  async (hideCovers) => {
    await openSettings({ hideCovers });
    expect(checkbox().checked).toBe(hideCovers);
    // Form açıkken tercih başka bir cihazda değiştirilir.
    account = { ...account, hideCovers: !hideCovers };

    fill('textarea[name="bio"]', 'yeni');
    save();
    await saved(1);

    expect(puts[0]).not.toHaveProperty('hideCovers');
    expect(puts[0].bio).toBe('yeni');
    expect(account.hideCovers).toBe(!hideCovers);
  },
);

test('[add-cover-toggle#2.2] a saved change is not sent again with the next save', async () => {
  await openSettings();
  fireEvent.click(checkbox());
  save();
  await saved(1);
  await waitFor(() => expect(checkbox().checked).toBe(true));
  account = { ...account, hideCovers: false };

  fill('textarea[name="bio"]', 'yeni');
  save();
  await saved(2);

  expect(puts[0].hideCovers).toBe(true);
  expect(puts[1]).not.toHaveProperty('hideCovers');
});

// 2.3: kapakların gizlenmesi

test.each([
  '/',
  '/?feed=following',
  '/?feed=popular',
  '/tag/ekip',
  '/?q=Makale',
  '/profile/jake',
  '/profile/jake/favorites',
  '/profile/jake/drafts',
  '/reading-list',
])('[add-cover-toggle#2.3] no card on %s gives its cover any space', async (path) => {
  signIn({ hideCovers: true }, jake);
  const draft = path.endsWith('/drafts');
  // Beş makale manşeti, üç kartı ve bir satırı kapsar.
  store = ['A', 'B', 'C', 'D', 'E'].map((letter) => article(`Makale ${letter}`, { draft }));

  await openApp(path);
  await shown(5);
  await waitFor(() => expect(authState()).toBe('authenticated'));

  await waitFor(() => expectNoCover(CARD_COVERS));
  for (const card of all('.article-preview')) {
    const styles = computedStyles();
    for (const selector of ['.preview-link h1', '.preview-link p', '.author', '.tag-pill']) {
      expect(styles.displayed(find(selector, card)), selector).toBe(true);
    }
  }
});

test('[add-cover-toggle#2.3] the article page banner has no cover and keeps title and body', async () => {
  signIn({ hideCovers: true });

  await openApp('/article/makale-a');
  await articleShown();

  await waitFor(() => expectNoCover(BANNER_COVERS));
  expect(computedStyles().displayed(find('.article-page .banner h1'))).toBe(true);
  expect(computedStyles().displayed(find('.article-content p'))).toBe(true);
});

test('[add-cover-toggle#2.3] the profile band pattern and the editor preview stay', async () => {
  signIn({ hideCovers: true }, jake);

  await openApp('/profile/jake');
  await shown(1);
  await waitFor(() => expectNoCover(CARD_COVERS));
  await waitFor(() => expectCovers('.user-info .cover', 1));

  await openApp('/editor');
  await waitFor(() => find('.editor-page .cover'));
  expectCovers('.editor-page .cover', 1);
});

// 2.4: sade manşet ve bant

test.each(['light', 'dark'] as const)(
  '[add-cover-toggle#2.4] the lead looks like the rest of the page in the %s theme',
  async (look) => {
    signIn({ hideCovers: true });
    // İki makale: manşet ve aynı görünümle karşılaştırılacak bir satır.
    store = [
      article('Makale A', { favoritesCount: 1, tagList: [tagFor(2)] }),
      article('Makale B', { tagList: [tagFor(3)] }),
    ];
    await openApp('/');
    await shown(2);
    await waitFor(() => expectNoCover(CARD_COVERS));
    setLook(look);

    const lead = find('.lead-article');
    const row = find('.article-preview:not(.lead-article)');
    expect(background(lead)).toBe(background(document.body));
    for (const selector of [
      '.preview-link h1',
      '.preview-link p',
      '.author',
      '.date',
      '.tag-pill',
      'img',
      'button',
    ]) {
      expect(appearance(find(selector, lead)), selector).toEqual(appearance(find(selector, row)));
    }
    for (const selector of ['.preview-link h1', '.preview-link p', '.author']) {
      expect(ratio(find(selector, lead)), selector).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test.each(['light', 'dark', 'paper'] as const)(
  '[add-cover-toggle#2.4] the banner is on the page background with readable text in the %s look',
  async (look) => {
    signIn({ hideCovers: true });
    await openApp('/article/makale-a');
    await articleShown();
    await waitFor(() => expectNoCover(BANNER_COVERS));
    setLook(look);

    const banner = find('.article-page .banner');
    expect(background(banner)).toBe(background(document.body));
    for (const selector of ['h1', '.article-description', '.author']) {
      expect(ratio(find(selector, banner)), selector).toBeGreaterThanOrEqual(4.5);
    }
    if (look === 'paper') {
      const styles = computedStyles();
      expect(background(banner)).toBe('rgb(246, 239, 223)');
      for (const side of ['top', 'bottom'] as const) {
        expect(rgb(styles.borderColor(banner, side)), side).toBe('rgb(227, 217, 192)');
      }
    }
  },
);

// jsdom yerleşim yapmaz: gövde 5000 px sayılır, böylece kalınan yer ekranın altında kalır.
function longBodyLayout() {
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
}

test.each([
  ['a reader', anna, ['h1', '.article-description', '.author', '.date', 'img', 'button']],
  ['the author', jake, ['h1', '.author', '.reading-time', '.read-count', 'a.btn']],
])(
  '[add-cover-toggle#2.4] no text or button in the banner of %s depends on the cover colour',
  async (_who, viewer, selectors) => {
    signIn({ hideCovers: true }, viewer);
    const reader = viewer === anna;
    if (reader) longBodyLayout();

    // Aynı makale iki ayrı paletle açılır; kapak rengine bağlı olan her şey değişirdi.
    async function measure(palette: number) {
      store = [
        article('Makale A', { tagList: [tagFor(palette)], readingProgress: reader ? 50 : 0 }),
      ];
      await openApp('/article/makale-a');
      await articleShown();
      await waitFor(() => expectNoCover(BANNER_COVERS));
      const banner = () => find('.article-page .banner');
      await waitFor(() => {
        for (const selector of selectors) find(selector, banner());
        // `Kaldığın yerden devam et` ve takip butonu.
        if (reader) expect(banner().querySelectorAll('button')).toHaveLength(2);
      });
      return (['light', 'dark', 'paper'] as const).map((look) => {
        setLook(look);
        const targets = [
          banner(),
          ...selectors.map((selector) => find(selector, banner())),
          ...Array.from(banner().querySelectorAll('.btn')),
        ];
        return targets.map(appearance);
      });
    }

    const first = await measure(2);
    const second = await measure(3);

    expect(second).toEqual(first);
  },
);

// 2.5: kapağın yeri

test('[add-cover-toggle#2.5] the lead text keeps a side space without its cover', async () => {
  signIn({ hideCovers: true });
  await openApp('/');
  await shown(1);
  await waitFor(() => expectNoCover(CARD_COVERS));

  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    let inset = 0;
    for (
      let node: Element | null = find('.lead-article .preview-body');
      node && !node.matches('.home-page');
      node = node.parentElement
    ) {
      for (const property of ['padding-left', 'margin-left', 'padding-inline', 'margin-inline']) {
        inset += styles.length(node, property);
      }
    }
    expect(inset, `${width}px`).toBeGreaterThan(0);
  }
});

test('[add-cover-toggle#2.5] the banner is a single column on a wide screen', async () => {
  signIn({ hideCovers: true });
  await openApp('/article/makale-a');
  await articleShown();
  await waitFor(() => expectNoCover(BANNER_COVERS));

  const styles = computedStyles(1280);
  const banner = find('.article-page .banner');
  const columns = (styles.value(banner, 'grid-template-columns') ?? '').trim();
  const tracks = /^repeat\(\s*1\s*,/.test(columns)
    ? 1
    : columns.replace(/\((?:[^()]|\([^()]*\))*\)/g, '').split(/\s+/).length;
  const spansAll = /^1\s*\/\s*-1$/.test(
    styles.value(find('.article-page .banner > .container'), 'grid-column') ?? '',
  );
  const split = styles.value(banner, 'display') === 'grid' && tracks > 1 && !spansAll;
  expect(split, columns).toBe(false);
});

// 2.6: oturum geri yüklenirken

function holdUser() {
  let answer!: (response: Response) => void;
  let fail!: (error: Error) => void;
  pendingUser = new Promise<Response>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { answer, fail };
}

type Held = ReturnType<typeof holdUser>;

const outcomes: [string, boolean, (held: Held) => void][] = [
  ['the preference is off', true, (held) => held.answer(json(200, { user: account }))],
  [
    'the preference is on',
    false,
    (held) => held.answer(json(200, { user: { ...account, hideCovers: true } })),
  ],
  [
    'the token is rejected',
    true,
    (held) => held.answer(json(401, { errors: { token: ['is invalid'] } })),
  ],
  ['the server fails', true, (held) => held.answer(json(500, {}))],
  ['the network fails', true, (held) => held.fail(new TypeError('network'))],
];

test.each(outcomes)(
  '[add-cover-toggle#2.6] the home page draws no cover while loading; when %s covers show: %s',
  async (_case, visible, settle) => {
    signIn();
    const held = holdUser();
    await openApp('/');
    await shown(1);

    expect(authState()).toBe('loading');
    expectNoCover(CARD_COVERS);
    expect(background(find('.lead-article'))).toBe(background(document.body));

    settle(held);
    await waitFor(() => expect(authState()).not.toBe('loading'));

    await waitFor(() => {
      if (visible) {
        expectCovers(CARD_COVERS, 1);
        expect(background(find('.lead-article'))).toBe('rgb(' + paletteRgb(1) + ')');
      } else {
        expectNoCover(CARD_COVERS);
        expect(background(find('.lead-article'))).toBe(background(document.body));
      }
    });
  },
);

// Paletin zemin rengi, `r, g, b` olarak.
function paletteRgb(index: number) {
  const hex = prototype.PAL[index][0];
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(', ');
}

// Yalnızca kapakların göründüğü sonuçlar: tercih kapalı ve sunucu hatası.
test.each([outcomes[0], outcomes[3]])(
  '[add-cover-toggle#2.6] the article page draws no cover while loading and shows it when %s',
  async (_case, _visible, settle) => {
    signIn();
    const held = holdUser();
    await openApp('/article/makale-a');
    await articleShown();
    const banner = () => find('.article-page .banner');

    expect(authState()).toBe('loading');
    expectNoCover(BANNER_COVERS);
    expect(background(banner())).toBe(background(document.body));

    settle(held);

    await waitFor(() => {
      expectCovers(BANNER_COVERS, 1);
      expect(background(banner())).toBe('rgb(' + paletteRgb(1) + ')');
    });
  },
);

// 2.7: tercih hesabı izler

test('[add-cover-toggle#2.7] saving hides and shows the covers without a reload', async () => {
  await openSettings();

  fireEvent.click(checkbox());
  save();
  await saved(1);
  follow('/');
  await shown(1);
  await waitFor(() => expectNoCover(CARD_COVERS));

  follow('/settings');
  await waitFor(() => expect(checkbox().checked).toBe(true));
  fireEvent.click(checkbox());
  save();
  await saved(2);
  follow('/');
  await shown(1);
  await waitFor(() => expectCovers(CARD_COVERS, 1));
});

test('[add-cover-toggle#2.7] signing in applies the preference and signing out brings covers back', async () => {
  account = { ...anna, hideCovers: true };
  await openApp('/login');
  await waitFor(() => find('input[name="email"]'));

  fill('input[name="email"]', anna.email);
  fill('input[name="password"]', 'gizli-parola');
  fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));
  await waitFor(() => expect(authState()).toBe('authenticated'));
  await shown(1);
  await waitFor(() => expectNoCover(CARD_COVERS));

  follow('/settings');
  await waitFor(() => find('input[name="hideCovers"]'));
  fireEvent.click(screen.getByRole('button', { name: 'Çıkış Yap' }));
  await waitFor(() => expect(authState()).toBe('unauthenticated'));
  await shown(1);
  await waitFor(() => expectCovers(CARD_COVERS, 1));
});
