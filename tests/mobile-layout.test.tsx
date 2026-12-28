// adapt-mobile-layout unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// public/styles.css, index.html, package.json ve THIRD_PARTY_NOTICES.md üzerinden erişir.
// Stiller 360 px (dar) ve 900 px (geniş) genişlikte `styles-cascade.ts` ile uygulanır.
import { readFileSync } from 'node:fs';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { pageReady } from './page-ready';
import { shownText } from './shown-text';
import { backgroundColor, contrast, mediaApplies, styleOf, textColor } from './styles-cascade';

const NARROW = 360;
const WIDE = 900;
const LONG = 'u'.repeat(100);

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const article = {
  slug: 'uzun-makale',
  title: 'a'.repeat(80),
  description: 'Kısa açıklama',
  body: [
    `Türkçe harfli paragraf: ğüşıöç https://example.com/${'b'.repeat(200)}`,
    '![resim](https://example.com/genis.png)',
    '```\n' + 'c'.repeat(200) + '\n```',
  ].join('\n\n'),
  tagList: ['dragons'],
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const comment = {
  id: 1,
  body: 'd'.repeat(200),
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  author: article.author,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let user: typeof jake;
let unreadCount: number;

async function fakeFetch(input: RequestInfo | URL) {
  const { pathname } = new URL(String(input), 'http://localhost');
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user });
  if (pathname === '/api/tags') return json({ tags: ['dragons'] });
  if (pathname === '/api/articles') return json({ articles: [article], articlesCount: 1 });
  if (pathname === `/api/articles/${article.slug}`) return json({ article });
  if (pathname === `/api/articles/${article.slug}/comments`) return json({ comments: [comment] });
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

beforeEach(() => {
  user = jake;
  unreadCount = 0;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('class');
  document.body.removeAttribute('class');
  vi.unstubAllGlobals();
});

function signedIn(as = jake) {
  user = as;
  localStorage.setItem('jwtToken', as.token);
}

async function openApp(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText('API 0.1.0');
  await pageReady();
}

async function find(selector: string) {
  return waitFor(() => {
    const element = document.querySelector<HTMLElement>(selector);
    expect(element, selector).not.toBeNull();
    return element!;
  });
}

const profileLink = (username = jake.username) =>
  find(`nav.navbar a[href="/profile/${username}"]`);

async function openArticle() {
  await openApp(`/article/${article.slug}`);
  await find('.card-text');
}

const navbarElements = () => {
  const navbar = document.querySelector('nav.navbar')!;
  return [navbar, ...Array.from(navbar.querySelectorAll('*'))];
};

// Telefonda alta sabitlenen öğeler.
const fixedAtBottom = (width: number) =>
  navbarElements().filter(
    (element) =>
      styleOf(element, 'position', { width }) === 'fixed' &&
      /^0(px)?$/.test(styleOf(element, 'bottom', { width }) ?? ''),
  );

// Menü dışında, sayfa sonunda alt çubuğa (safe area dahil) yer ayıran öğeler.
function bottomSpace(width: number) {
  const elements = [
    document.documentElement,
    document.body,
    ...Array.from(document.body.querySelectorAll('*')),
  ].filter((element) => !element.closest('nav.navbar'));
  return elements.filter((element) =>
    ([undefined, 'before', 'after'] as const).some((pseudo) =>
      ['padding-bottom', 'margin-bottom', ...(pseudo ? ['height'] : [])].some((property) =>
        styleOf(element, property, { width, pseudo })?.includes('safe-area-inset-bottom'),
      ),
    ),
  );
}

// Ekranın alt kenarına yapışan bir çubuğun (editörün butonları) kendi safe area dolgusu alt menü
// için ayrılmış boşluk değildir. Dolgunun safe area dışındaki kısmı bir menü linki kadar (44 px)
// ya da daha büyükse menüye yer ayırıyordur.
function isOwnSafeAreaPadding(element: Element, width: number) {
  if (!/^(sticky|fixed)$/.test(styleOf(element, 'position', { width }) ?? '')) return false;
  if (!/^0(px)?$/.test(styleOf(element, 'bottom', { width }) ?? '')) return false;
  return ['padding-bottom', 'margin-bottom'].every((property) => {
    const value = (styleOf(element, property, { width }) ?? '').replace(/env\([^()]*\)/g, '');
    const pixels = Array.from(
      value.matchAll(/(\d*\.?\d+)(px|rem|em)/g),
      ([, number, unit]) => Number(number) * (unit === 'px' ? 1 : 16),
    );
    return pixels.reduce((total, length) => total + length, 0) < 44;
  });
}

// Makale sayfasının altta sabit işlem çubuğu için footer altında bırakılan boşluk alt menüye ait
// değildir (AC-article-layout-005). Yalnızca o footer'ın `margin-bottom` değeri hariç tutulur; aynı
// footer'ın dolgusunda ya da pseudo öğelerinde ayrılan boşluk yine sayılır.
function isToolbarFooterMargin(element: Element, width: number) {
  if (!element.matches('.article-page ~ footer')) return false;
  const reserves = (property: string, pseudo?: 'before' | 'after') =>
    styleOf(element, property, { width, pseudo })?.includes('safe-area-inset-bottom') ?? false;
  return (
    !reserves('padding-bottom') &&
    (['before', 'after'] as const).every((pseudo) =>
      ['padding-bottom', 'margin-bottom', 'height'].every((property) => !reserves(property, pseudo)),
    )
  );
}

function isShown(element: Element, width: number) {
  if (styleOf(element, 'visibility', { width }) === 'hidden') return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (styleOf(node, 'display', { width }) === 'none' || node.hasAttribute('hidden')) return false;
  }
  return true;
}

const firstFont = (element: Element) =>
  (styleOf(element, 'font-family') ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '');

// 1.1: yazı tipi paketleri

test('[adapt-mobile-layout#1.1] the two font packages are dependencies of the app', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });

  expect(names).toContain('@fontsource-variable/schibsted-grotesk');
  expect(names).toContain('@fontsource-variable/literata');
});

test('[adapt-mobile-layout#1.1] the notices name both fonts and their license', () => {
  const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');

  expect(notices).toMatch(/Schibsted[ -]Grotesk/i);
  expect(notices).toMatch(/Literata/i);
  expect(notices).toMatch(/SIL Open Font License|OFL-1\.1/i);
});

// 1.2: yazı tipleri

test('[adapt-mobile-layout#1.2] headings and the interface use Schibsted Grotesk, the article body Literata', async () => {
  await openArticle();

  expect(firstFont(document.body)).toMatch(/^Schibsted Grotesk/);
  expect(firstFont(await find('.article-page h1'))).toMatch(/^Schibsted Grotesk/);
  expect(firstFont(await find('nav.navbar a[href="/login"]'))).toMatch(/^Schibsted Grotesk/);
  expect(firstFont(screen.getByText(/Türkçe harfli paragraf/))).toMatch(/^Literata/);
});

// 1.3: renkler

test.each([
  ['light', 'rgb(255, 255, 255)', 'rgb(18, 21, 19)', 'rgb(13, 92, 58)', 'rgb(255, 255, 255)'],
  ['dark', 'rgb(18, 20, 19)', 'rgb(236, 238, 234)', 'rgb(127, 220, 169)', 'rgb(6, 37, 26)'],
])(
  '[adapt-mobile-layout#1.3] the %s theme paints the page and the primary button with the design colors',
  async (theme, page, ink, act, onAct) => {
    localStorage.setItem('theme', theme);
    await openApp('/register');
    const button = screen.getByRole('button', { name: 'Kayıt Ol' });

    expect(backgroundColor(document.body)).toBe(page);
    expect(textColor(document.body)).toBe(ink);
    expect(backgroundColor(button)).toBe(act);
    expect(textColor(button)).toBe(onAct);
  },
);

test.each([
  ['light', 'rgb(176, 44, 28)'],
  ['dark', 'rgb(245, 154, 140)'],
])(
  '[adapt-mobile-layout#1.3] the %s theme uses the design danger color',
  async (theme, danger) => {
    localStorage.setItem('theme', theme);
    signedIn();
    await openApp('/settings');

    expect(textColor(await screen.findByRole('button', { name: 'Hesabı Sil' }))).toBe(danger);
  },
);

test.each(['light', 'dark'])(
  '[adapt-mobile-layout#1.3] navbar links and muted texts are readable in the %s theme',
  async (theme) => {
    localStorage.setItem('theme', theme);
    await openApp('/');
    const elements = [
      await find('nav.navbar a[href="/login"]'),
      await find('nav.navbar a[href="/register"]'),
      await find('.article-preview .date'),
      await find('.article-preview .preview-link p'),
      await find('.sidebar a[href="/tag/dragons"]'),
    ];

    for (const element of elements) {
      expect(contrast(element), element.textContent ?? '').toBeGreaterThanOrEqual(4.5);
    }
  },
);

// 1.4 ve 1.10: tek DOM menü

test('[adapt-mobile-layout#1.10] a visitor gets every menu link and button once, with its name and an icon on page links', async () => {
  await openApp('/');

  for (const [name, href] of [
    ['Ana Sayfa', '/'],
    ['Giriş Yap', '/login'],
    ['Kayıt Ol', '/register'],
  ]) {
    const links = screen.getAllByRole('link', { name });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(href);
    expect(links[0].textContent?.trim()).toBe(name);
    expect(links[0].querySelector('svg, img, [aria-hidden="true"]'), name).not.toBeNull();
  }
  expect(screen.getAllByRole('button', { name: 'Koyu tema' })).toHaveLength(1);
});

test('[adapt-mobile-layout#1.4] a signed in user keeps the names; page links, Ayarlar and Koyu tema get icons', async () => {
  signedIn();
  await openApp('/');
  const profile = await profileLink();

  for (const name of ['Ana Sayfa', 'Okuma Listesi', 'Yeni Makale', 'Bildirimler', 'Ayarlar']) {
    const links = screen.getAllByRole('link', { name }).filter((l) => l.closest('nav.navbar'));
    expect(links, name).toHaveLength(1);
    expect(links[0].textContent?.trim()).toBe(name);
    expect(links[0].querySelector('svg, img, [aria-hidden="true"]'), name).not.toBeNull();
  }
  // Profil linkinin adı genişliğe göre değişir (1.8).
  expect(document.querySelectorAll('nav.navbar a[href="/profile/jake"]')).toHaveLength(1);
  expect(profile.querySelector('img')).not.toBeNull();
  const buttons = screen.getAllByRole('button', { name: 'Koyu tema' });
  expect(buttons).toHaveLength(1);
  expect(buttons[0].textContent?.trim()).toBe('Koyu tema');
  expect(buttons[0].querySelector('svg, img, [aria-hidden="true"]')).not.toBeNull();
});

test('[adapt-mobile-layout#1.4] the page links are fixed to the bottom below 900 px only', async () => {
  signedIn();
  await openApp('/');
  const profile = await profileLink();
  const pageLinks = [
    ...['/', '/reading-list', '/editor', '/notifications'].map(
      (href) => document.querySelector(`nav.navbar a[href="${href}"]:not(.navbar-brand)`)!,
    ),
    profile,
  ];
  const top = [
    document.querySelector('.navbar-brand')!,
    document.querySelector('nav.navbar a[href="/settings"]')!,
    screen.getByRole('button', { name: 'Koyu tema' }),
  ];

  const bars = fixedAtBottom(NARROW);
  const inBar = (element: Element) => bars.some((bar) => bar.contains(element));

  expect(pageLinks.map(inBar)).toEqual([true, true, true, true, true]);
  expect(top.map(inBar)).toEqual([false, false, false]);
  expect(fixedAtBottom(WIDE)).toEqual([]);
});

test('[adapt-mobile-layout#1.4] the bottom bar respects the safe area', async () => {
  await openApp('/');

  const usesSafeArea = navbarElements().some((element) =>
    ['padding-bottom', 'height', 'bottom'].some((property) =>
      styleOf(element, property, { width: NARROW })?.includes('safe-area-inset-bottom'),
    ),
  );

  expect(usesSafeArea).toBe(true);
  expect(readFileSync('index.html', 'utf8')).toMatch(/viewport-fit\s*=\s*cover/);
});

// 1.5: makale ve editör sayfaları

test.each([`/article/${article.slug}`, '/editor', `/editor/${article.slug}`])(
  '[adapt-mobile-layout#1.5] %s shows the page links on wide screens only and leaves no space for a bar',
  async (path) => {
    signedIn({ ...jake, username: 'anna' });
    await openApp(path);
    await profileLink('anna');
    const home = document.querySelector('nav.navbar a[href="/"]:not(.navbar-brand)')!;

    expect(isShown(home, NARROW)).toBe(false);
    expect(isShown(home, WIDE)).toBe(true);
    expect(isShown(document.querySelector('.navbar-brand')!, NARROW)).toBe(true);
    expect(isShown(screen.getByRole('button', { name: 'Koyu tema' }), NARROW)).toBe(true);
    expect(
      bottomSpace(NARROW).filter(
        (element) =>
          !isOwnSafeAreaPadding(element, NARROW) && !isToolbarFooterMargin(element, NARROW),
      ),
    ).toEqual([]);
  },
);

// 1.7: alt çubuk için boşluk

test('[adapt-mobile-layout#1.7] a page with the bottom bar leaves room for it below the footer content', async () => {
  signedIn();
  await openApp('/notifications');
  await profileLink();
  const footerText = screen.getByText('API 0.1.0');

  const space = bottomSpace(NARROW);

  // Boşluk footer'da, onu saran bir öğede ya da footer'dan sonra gelen bir öğede olabilir.
  expect(
    space.some(
      (element) =>
        element.contains(footerText) ||
        Boolean(footerText.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
    ),
  ).toBe(true);
});

// 1.8: profil linkinin adı

// Pencereyi verilen genişliğe getirir; ekran genişliğine JavaScript ile bakan kod da bunu görür.
function resizeTo(width: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: mediaApplies(media, width),
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

// Gizli metin erişilebilir ada girmez; `aria-label` varsa adı o belirler.
const linkName = (link: Element, width: number) =>
  link.getAttribute('aria-label') ?? shownText(link, width);

test.each([
  [NARROW, 'Profil'],
  [WIDE, 'uzunkullaniciadi'],
])(
  '[adapt-mobile-layout#1.8] at %i px the only profile link is named %s',
  async (width, name) => {
    resizeTo(width);
    signedIn({ ...jake, username: 'uzunkullaniciadi' });
    await openApp('/');
    const link = await profileLink('uzunkullaniciadi');

    expect(shownText(link, width)).toBe(name);
    expect(linkName(link, width)).toBe(name);
    expect(
      document.querySelectorAll('nav.navbar a[href="/profile/uzunkullaniciadi"]'),
    ).toHaveLength(1);
    expect(link.querySelector('img')).not.toBeNull();
  },
);

test('[adapt-mobile-layout#1.8] a very long username is shortened on wide screens and keeps its full name', async () => {
  resizeTo(WIDE);
  signedIn({ ...jake, username: LONG });
  await openApp('/');
  const link = await profileLink(LONG);
  const parts = [link, ...Array.from(link.querySelectorAll('*'))];

  expect(
    parts.some(
      (element) =>
        styleOf(element, 'text-overflow', { width: WIDE }) === 'ellipsis' ||
        styleOf(element, '-webkit-line-clamp', { width: WIDE }) !== undefined,
    ),
  ).toBe(true);
  expect(shownText(link, WIDE)).toBe(LONG);
  expect(linkName(link, WIDE)).toBe(LONG);
});

// 1.9: 360 px'e oturan sayfalar

const breaks = (element: Element) =>
  /^(anywhere|break-word)$/.test(styleOf(element, 'overflow-wrap') ?? '') ||
  /^(break-all|break-word)$/.test(styleOf(element, 'word-break') ?? '');

test('[adapt-mobile-layout#1.9] long words and addresses break, images fit and code scrolls in its block', async () => {
  await openArticle();

  expect(breaks(await find('.article-page h1'))).toBe(true);
  expect(breaks(screen.getByText(/Türkçe harfli paragraf/))).toBe(true);
  expect(breaks(await find('.card-text'))).toBe(true);
  expect(styleOf(await find('.article-content img'), 'max-width')).toBe('100%');
  expect(styleOf(await find('.article-content pre'), 'overflow-x')).toMatch(/^(auto|scroll)$/);
});

test('[adapt-mobile-layout#1.9] the page does not hide horizontal overflow', async () => {
  await openArticle();
  const wrappers = [
    document.documentElement,
    document.body,
    ...Array.from(document.querySelectorAll('.article-page, .container')),
  ];

  for (const element of wrappers) {
    expect(styleOf(element, 'overflow-x') ?? 'visible').not.toMatch(/hidden|clip/);
  }
});
