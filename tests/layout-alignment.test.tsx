// polish-layout-alignment unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// public/styles.css ve tarayıcının ölçüm/kaydırma API'leri üzerinden erişir. jsdom yerleşim
// yapmadığı için konumlar `layout-model.ts` ile stil dosyasından hesaplanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { layout } from './layout-model';
import { pageReady } from './page-ready';
import { shownText } from './shown-text';
import { mediaApplies } from './styles-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'Ejderha bakıcısı',
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const article = {
  slug: 'uzun-makale',
  title: 'Ejderha nasıl eğitilir',
  description: 'Kısa açıklama',
  body: Array.from({ length: 10 }, (_, index) => `Paragraf ${index + 1}`).join('\n\n'),
  tagList: ['dragons'],
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  favorited: false,
  favoritesCount: 1,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const LONG_TAG = 'e'.repeat(80);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let user: typeof jake;
let unreadCount: number;
let readingProgress: number;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const { pathname } = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const current = { ...article, readingProgress };
  const articles = [0, 1, 2, 3, 4].map((index) =>
    index === 0 ? current : { ...current, slug: `makale-${index}`, title: `Makale ${index}` },
  );
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user });
  if (pathname === '/api/tags') return json({ tags: ['dragons'] });
  if (pathname === '/api/articles') return json({ articles, articlesCount: articles.length });
  if (pathname === '/api/articles/feed') return json({ articles, articlesCount: 5 });
  if (pathname === `/api/articles/${article.slug}`) return json({ article: current });
  if (pathname === `/api/articles/${article.slug}/comments`) return json({ comments: [] });
  if (pathname === `/api/articles/${article.slug}/favorite`) {
    const favorited = method === 'POST';
    return json({ article: { ...current, favorited, favoritesCount: favorited ? 2 : 1 } });
  }
  if (pathname === '/api/profiles/anna') {
    return json({
      profile: {
        ...article.author,
        bio: 'Anka kuşu bakıcısı',
        followersCount: 3,
        blocking: false,
      },
    });
  }
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

let restores: (() => void)[] = [];

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restores.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

beforeEach(() => {
  user = jake;
  unreadCount = 0;
  readingProgress = 0;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  for (const restore of restores.reverse()) restore();
  restores = [];
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(changes: Partial<typeof jake> = {}) {
  user = { ...jake, ...changes };
  localStorage.setItem('jwtToken', user.token);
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

const brand = () => document.querySelector('.navbar-brand')!;

function expectSameLeft(actual: number, expected: number, what: string) {
  expect(Math.abs(actual - expected), `${what}: ${actual} px, beklenen ${expected} px`).toBeLessThanOrEqual(1);
}

// --- 1.1: telefonda logo ------------------------------------------------------------------------

test.each([360, 543])(
  '[polish-layout-alignment#1.1] at %i px the logo starts where the page content starts',
  async (width) => {
    await openApp('/');
    const top = await find('.home-top');
    await find('.preview-link h1');
    const page = layout(width);

    expectSameLeft(page.box(brand()).left, page.textLeft(top), 'logo');
  },
);

test('[polish-layout-alignment#1.1] on a phone the logo lines up with the lead and the article titles', async () => {
  await openApp('/');
  const lead = await find('.preview-link h1');
  let page = layout(360);
  expectSameLeft(page.box(lead).left, page.box(brand()).left, 'manşet başlığı');

  cleanup();
  await openApp(`/article/${article.slug}`);
  const title = await find('.article-page .banner h1');
  page = layout(390);
  expectSameLeft(page.box(title).left, page.box(brand()).left, 'makale başlığı');
});

// --- 1.2: geniş ekranda band yazıları -----------------------------------------------------------

const WIDE_WIDTHS = [900, 950, 991, 992, 1280, 1920];

test.each([false, true])(
  '[polish-layout-alignment#1.2] the article band starts at the logo (covers hidden: %s)',
  async (hideCovers) => {
    signedIn({ hideCovers });
    await openApp(`/article/${article.slug}`);
    await find(`nav.navbar a[href="/profile/jake"]`);
    await find(hideCovers ? '.article-page .banner:not(.cover-banner)' : '.banner.cover-banner');
    const title = await find('.article-page .banner h1');
    const description = screen.getByText('Kısa açıklama');
    const avatar = await find('.article-page .banner .article-meta img');

    for (const width of WIDE_WIDTHS) {
      const page = layout(width);
      const logo = page.box(brand()).left;

      expectSameLeft(page.box(title).left, logo, `${width} px başlık`);
      expectSameLeft(page.box(description).left, logo, `${width} px açıklama`);
      expectSameLeft(page.box(avatar).left, logo, `${width} px avatar`);
    }
  },
);

test('[polish-layout-alignment#1.2] with covers hidden the band container stays centered', async () => {
  signedIn({ hideCovers: true });
  await openApp(`/article/${article.slug}`);
  await find(`nav.navbar a[href="/profile/jake"]`);
  const title = await find('.article-page .banner h1');
  const banner = title.closest('.banner')!;
  const container = banner.querySelector(':scope > .container')!;

  for (const width of WIDE_WIDTHS) {
    const page = layout(width);
    const outer = page.box(banner);
    const inner = page.box(container);

    expectSameLeft(inner.left + inner.width / 2, outer.left + outer.width / 2, `${width} px orta`);
    expectSameLeft(page.box(title).left, page.box(brand()).left, `${width} px başlık`);
  }
});

test('[polish-layout-alignment#1.2] the profile band starts at the logo', async () => {
  await openApp('/profile/anna');
  const elements = {
    username: await find('.profile-page .user-info h4'),
    avatar: await find('.profile-page .user-info img'),
    bio: screen.getByText('Anka kuşu bakıcısı'),
    followers: screen.getByText('Takipçi: 3'),
    follow: await screen.findByRole('button', { name: 'Takip et: anna' }),
  };

  for (const width of WIDE_WIDTHS) {
    const page = layout(width);
    const logo = page.box(brand()).left;

    for (const [name, element] of Object.entries(elements)) {
      expectSameLeft(page.box(element).left, logo, `${width} px ${name}`);
    }
  }
});

test.each([false, true])(
  '[polish-layout-alignment#1.2] in print the title stays in line with the article body (covers hidden: %s)',
  async (hideCovers) => {
    signedIn({ hideCovers });
    await openApp(`/article/${article.slug}`);
    await find(`nav.navbar a[href="/profile/jake"]`);
    const title = await find('.article-page .banner h1');
    const paragraph = await screen.findByText('Paragraf 1');
    const paper = layout(1280, 'print');

    expectSameLeft(paper.box(title).left, paper.box(paragraph).left, 'baskıda başlık');
  },
);

// --- 1.3: footer --------------------------------------------------------------------------------

test.each([360, 543, 900, 950, 1280, 1920])(
  '[polish-layout-alignment#1.3] at %i px the version text in the footer starts at the logo',
  async (width) => {
    await openApp('/');
    const version = screen.getByText('API 0.1.0');
    const page = layout(width);

    expectSameLeft(page.textLeft(version), page.box(brand()).left, 'sürüm yazısı');
  },
);

// --- 1.4: ana sayfa sekmeleri -------------------------------------------------------------------

const tabLink = (name: string) =>
  within(document.querySelector<HTMLElement>('.feed-toggle')!).getByRole('link', { name });

test('[polish-layout-alignment#1.4] below 900 px the tabs are one line in a row that scrolls by itself', async () => {
  signedIn();
  await openApp(`/tag/${LONG_TAG}`);
  await find('.feed-toggle a[href="/?feed=following"]');
  const links = ['Akışım', 'Genel Akış', 'En Beğenilenler', LONG_TAG].map(tabLink);

  for (const width of [360, 899]) {
    const page = layout(width);
    const list = links[0].closest('ul')!;
    const oneRow =
      /grid/.test(page.value(list, 'display') ?? '')
        ? /column/.test(page.value(list, 'grid-auto-flow') ?? '')
        : (page.value(list, 'flex-wrap') ?? 'nowrap') === 'nowrap';
    expect(oneRow, `${width} px tek satır`).toBe(true);

    for (const link of links) {
      const item = link.closest('li')!;
      const keepsWidth =
        page.value(item, 'flex-shrink') === '0' ||
        /^(none|0 0( auto)?)$/.test(page.value(item, 'flex') ?? '');
      const nowrap = [link, item, list, list.parentElement!].some((element) =>
        /^(nowrap|pre)$/.test(page.value(element, 'white-space') ?? ''),
      );
      expect(keepsWidth || nowrap, `${width} px "${link.textContent}" tek satır`).toBe(true);
    }

    const scrollers = [list, list.parentElement!, list.parentElement!.parentElement!].filter(
      (element) =>
        /auto|scroll/.test(
          page.value(element, 'overflow-x') ?? page.value(element, 'overflow') ?? '',
        ),
    );
    expect(scrollers.length, `${width} px kayan satır`).toBeGreaterThan(0);
  }
});

test.each([
  ['a visitor', false, 'Genel Akış'],
  ['a signed in user', true, 'Akışım'],
])(
  '[polish-layout-alignment#1.4] below 544 px the first tab text of %s starts at the logo',
  async (_who, authenticated, name) => {
    if (authenticated) signedIn();
    await openApp('/');
    if (authenticated) await find('.feed-toggle a[href="/?feed=following"]');
    const link = tabLink(name);
    const top = await find('.home-top');

    for (const width of [360, 543]) {
      const page = layout(width);
      expectSameLeft(page.textLeft(link), page.box(brand()).left, `${width} px sekme yazısı`);
      expectSameLeft(page.box(brand()).left, page.textLeft(top), `${width} px logo`);
    }
  },
);

// 360 px'lik satırda sekmeler yan yana durur; etiket sekmesi satırın dışında başlar.
function installTabRow() {
  const ROW = 360;
  const fixed: Record<string, number> = { Akışım: 120, 'Genel Akış': 140, 'En Beğenilenler': 180 };
  const widths = (link: Element) => fixed[link.textContent!.trim()] ?? 700;
  const tabs = () => Array.from(document.querySelectorAll('.feed-toggle a'));
  const total = () => tabs().reduce((sum, link) => sum + widths(link), 0);
  const state = { scroll: 0, pageMoves: 0 };
  const move = (next: number) => {
    state.scroll = Math.max(0, Math.min(next, total() - ROW));
  };
  const isRow = (element: Element) =>
    element.closest('.home-page') !== null &&
    !element.matches('.home-page') &&
    tabs().length > 0 &&
    tabs().every((link) => element !== link && element.contains(link)) &&
    !element.matches('li');
  // Sekmenin (ya da onu saran `li`'nin) satır başından uzaklığı ve genişliği.
  function place(element: Element) {
    const link = element.matches('li') ? element.querySelector('a')! : element;
    const index = tabs().indexOf(link);
    if (index < 0) return null;
    const left = tabs()
      .slice(0, index)
      .reduce((sum, other) => sum + widths(other), 0);
    return { left, width: widths(link) };
  }
  const target = (first: unknown, fallback: number) =>
    typeof first === 'object' && first !== null
      ? ((first as ScrollToOptions).left ?? fallback)
      : typeof first === 'number'
        ? first
        : fallback;

  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      const tab = place(this);
      const left = tab ? tab.left - state.scroll : 0;
      const width = tab ? tab.width : isRow(this) ? ROW : 0;
      return { x: left, y: 100, left, right: left + width, width, top: 100, bottom: 144, height: 44 };
    },
  });
  override(HTMLElement.prototype, 'offsetLeft', {
    get(this: HTMLElement) {
      return place(this)?.left ?? 0;
    },
  });
  override(HTMLElement.prototype, 'offsetWidth', {
    get(this: HTMLElement) {
      return place(this)?.width ?? (isRow(this) ? ROW : 0);
    },
  });
  override(Element.prototype, 'clientWidth', {
    get(this: Element) {
      return place(this)?.width ?? (isRow(this) ? ROW : 0);
    },
  });
  override(Element.prototype, 'scrollWidth', {
    get(this: Element) {
      return isRow(this) ? total() : (place(this)?.width ?? 0);
    },
  });
  override(Element.prototype, 'scrollLeft', {
    get(this: Element) {
      return isRow(this) ? state.scroll : 0;
    },
    set(this: Element, next: number) {
      if (isRow(this)) move(next);
    },
  });
  for (const name of ['scrollTo', 'scroll']) {
    override(Element.prototype, name, {
      writable: true,
      value(this: Element, first?: unknown) {
        if (isRow(this)) move(target(first, state.scroll));
      },
    });
  }
  override(Element.prototype, 'scrollBy', {
    writable: true,
    value(this: Element, first?: unknown) {
      if (isRow(this)) move(state.scroll + target(first, 0));
    },
  });
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value(this: Element, options?: boolean | ScrollIntoViewOptions) {
      const tab = place(this);
      if (!tab) return;
      const chosen = typeof options === 'object' ? options : {};
      const block = typeof options === 'object' ? (options.block ?? 'start') : 'start';
      // Tarayıcıda `nearest` dışındaki her değer sayfayı da dikeyde kaydırır.
      if (block !== 'nearest') state.pageMoves += 1;
      const right = tab.left + tab.width;
      if (chosen.inline === 'start') move(tab.left);
      else if (chosen.inline === 'center') move(tab.left - (ROW - tab.width) / 2);
      else if (chosen.inline === 'end') move(right - ROW);
      else if (tab.left < state.scroll) move(tab.left);
      else if (right > state.scroll + ROW) move(Math.min(tab.left, right - ROW));
    },
  });
  for (const name of ['scrollTo', 'scroll', 'scrollBy']) {
    override(window, name, {
      writable: true,
      value(first?: unknown, second?: unknown) {
        const top =
          typeof first === 'object' && first !== null ? (first as ScrollToOptions).top : second;
        if (top) state.pageMoves += 1;
      },
    });
  }

  return {
    state,
    visible(link: Element) {
      const tab = place(link)!;
      return tab.left < state.scroll + ROW && tab.left + tab.width > state.scroll;
    },
  };
}

test('[polish-layout-alignment#1.4] the selected tag tab is visible on open without scrolling the page down', async () => {
  vi.stubGlobal('innerWidth', 360);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: mediaApplies(media, 360),
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  signedIn();
  const row = installTabRow();
  await openApp(`/tag/${LONG_TAG}`);
  await find('.feed-toggle a[href="/?feed=following"]');
  await find('.preview-link h1');

  await waitFor(() => expect(row.visible(tabLink(LONG_TAG))).toBe(true));
  expect(row.state.pageMoves).toBe(0);
});

// --- 1.5: alt menüde Listem ---------------------------------------------------------------------

// Genişliği değiştirilebilen ekran; `matchMedia` dinleyicilerine değişiklik bildirilir.
function screenOf(initial: number) {
  let width = initial;
  const listeners = new Set<(event: unknown) => void>();
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() {
      return mediaApplies(media, width);
    },
    addEventListener: (_type: string, listener: (event: unknown) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: unknown) => void) =>
      listeners.delete(listener),
    addListener: (listener: (event: unknown) => void) => listeners.add(listener),
    removeListener: (listener: (event: unknown) => void) => listeners.delete(listener),
  }));
  return async (next: number) => {
    width = next;
    vi.stubGlobal('innerWidth', next);
    await act(async () => {
      for (const listener of [...listeners]) listener({ matches: next < 900 });
      window.dispatchEvent(new Event('resize'));
    });
  };
}

test('[polish-layout-alignment#1.5] the reading list link is Listem below 900 px and Okuma Listesi above', async () => {
  const resize = screenOf(360);
  signedIn();
  await openApp('/');
  const link = await find('nav.navbar a[href="/reading-list"]');
  const name = (width: number) => link.getAttribute('aria-label') ?? shownText(link, width);

  expect(shownText(link, 360)).toBe('Listem');
  expect(name(360)).toBe('Listem');

  await resize(900);

  await waitFor(() => expect(shownText(link, 900)).toBe('Okuma Listesi'));
  expect(name(900)).toBe('Okuma Listesi');
  expect(document.querySelectorAll('nav.navbar a[href="/reading-list"]')).toHaveLength(1);
});

// --- 1.6: bildirim sayısı -----------------------------------------------------------------------

test.each([360, 1280])(
  '[polish-layout-alignment#1.6] at %i px the notification count does not push the Bildirimler text',
  async (width) => {
    unreadCount = 2;
    signedIn();
    await openApp('/');
    const count = await find('nav.navbar .notification-count');
    const link = count.closest('a')!;
    const page = layout(width);
    const px = (property: string) => page.pixels(count, property, 0);

    expect(count.textContent).toBe('2');
    expect(page.styles.displayed(count)).toBe(true);

    // Akıştan çıkmış bir sayı satırı büyütemez; akıştaysa link satırından yüksek olmamalıdır.
    if (!/^(absolute|fixed)$/.test(page.value(count, 'position') ?? '')) {
      const inline =
        (page.value(count, 'display') ?? 'inline') === 'inline' &&
        !/flex|grid/.test(page.value(link, 'display') ?? '');
      const outer = inline
        ? page.styles.lineHeight(count)
        : page.styles.lineHeight(count) +
          [
            'padding-top',
            'padding-bottom',
            'border-top-width',
            'border-bottom-width',
            'margin-top',
            'margin-bottom',
          ].reduce((total, property) => total + px(property), 0);

      expect(outer).toBeLessThanOrEqual(page.styles.lineHeight(link));
    }
  },
);

// --- 1.7: devam butonunun boşluğu ---------------------------------------------------------------

// Uzun gövde: kaydedilen yer ekranın altında kalır, böylece buton gösterilir.
function installLongArticle() {
  let scrollY = 0;
  override(window, 'scrollY', { get: () => scrollY });
  override(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value(this: Element) {
      const inBody = this.closest('.article-content') !== null;
      const top = inBody ? 320 - scrollY : 0;
      const height = inBody ? 4000 : 0;
      return { x: 0, y: top, top, bottom: top + height, left: 0, right: 600, width: 600, height };
    },
  });
  return async (next: number) => {
    scrollY = next;
    await act(async () => {
      window.dispatchEvent(new Event('scroll'));
    });
  };
}

const resumeButton = () => screen.queryByRole('button', { name: 'Kaldığın yerden devam et' });

test.each([false, true])(
  '[polish-layout-alignment#1.7] the resume button has 12 px above and below and leaves the title in place (covers hidden: %s)',
  async (hideCovers) => {
    readingProgress = 50;
    const scrollTo = installLongArticle();
    signedIn({ hideCovers });
    await openApp(`/article/${article.slug}`);
    await find(`nav.navbar a[href="/profile/jake"]`);
    await find(hideCovers ? '.article-page .banner:not(.cover-banner)' : '.banner.cover-banner');
    await waitFor(() => expect(resumeButton()).not.toBeNull());
    const button = resumeButton()!;
    const title = await find('.article-page .banner h1');
    const banner = title.closest('.banner')!;
    const titleTops: number[] = [];

    for (const width of [390, 1280]) {
      const page = layout(width);
      const buttonTop = page.top(button, banner);
      const titleTop = page.top(title, banner);
      titleTops.push(titleTop);

      expect(buttonTop, `${width} px üst boşluk`).toBeGreaterThanOrEqual(12);
      expect(
        titleTop - (buttonTop + page.height(button)),
        `${width} px alt boşluk`,
      ).toBeGreaterThanOrEqual(12);
    }

    await scrollTo(600);
    await waitFor(() => expect(resumeButton()).toBeNull());

    for (const [index, width] of [390, 1280].entries()) {
      expectSameLeft(layout(width).top(title, banner), titleTops[index], `${width} px başlık`);
    }
  },
);

// --- 1.8: üç kartın çizgisi ---------------------------------------------------------------------

test.each([900, 1280])(
  '[polish-layout-alignment#1.8] at %i px the three cards have no top line',
  async (width) => {
    await openApp('/');
    await find('.card-article');
    const cards = Array.from(document.querySelectorAll('.card-article'));
    const page = layout(width);

    expect(cards).toHaveLength(3);
    for (const card of cards) {
      const style =
        page.value(card, 'border-top-style') ?? page.value(card, 'border-style') ?? 'solid';
      const hidden =
        /^0(px)?$/.test(page.value(card, 'border-top-width') ?? '0') ||
        /none|hidden/.test(style) ||
        page.styles.borderColor(card, 'top')[3] === 0;

      expect(hidden).toBe(true);
    }
  },
);

// --- 1.9 ve 1.10: karttaki favori butonu --------------------------------------------------------

const firstCard = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.article-preview')).find(
    (card) => card.querySelector('.preview-link h1')?.textContent === article.title,
  )!;

test('[polish-layout-alignment#1.9] the card button shows a heart and the count and is named like on the article page', async () => {
  signedIn();
  await openApp('/profile/anna');
  await find('.article-preview');
  const button = () => firstCard().querySelector('button')!;
  const heart = () => button().querySelector('svg')!;

  expect(within(firstCard()).getByRole('button', { name: 'Favorilere Ekle (1)' })).toBe(button());
  expect(button().textContent?.trim()).toBe('1');
  expect(button().querySelector('.ion-heart')).toBeNull();
  expect(heart()).not.toBeNull();
  expect(heart().getAttribute('aria-hidden')).toBe('true');
  expect(heart().getAttribute('fill')).toBe('none');
  expect(layout(1280).styles.displayed(heart())).toBe(true);

  fireEvent.click(button());

  await waitFor(() =>
    expect(
      within(firstCard()).getByRole('button', { name: 'Favorilerden Çıkar (2)' }),
    ).toBeTruthy(),
  );
  expect(button().textContent?.trim()).toBe('2');
  expect(heart().getAttribute('fill')).toBe('currentColor');
});

test('[polish-layout-alignment#1.10] the card buttons on the home page are found by their new names', async () => {
  signedIn();
  await openApp('/');
  await find('.article-preview');

  await waitFor(() =>
    expect(screen.getAllByRole('button', { name: 'Favorilere Ekle (1)' })).toHaveLength(5),
  );
});
