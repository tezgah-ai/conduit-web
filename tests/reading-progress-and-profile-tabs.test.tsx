// fix-reading-progress-and-profile-tabs unit test'leri. Uygulamaya <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için boşluklar ve
// sekme genişlikleri stil dosyasından çözülen değerlerle (`css-cascade.ts`, `layout-model.ts`)
// hesaplanır.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { computedStyles } from './css-cascade';
import { layout } from './layout-model';
import { pageReady } from './page-ready';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'Ejderha bakıcısı',
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const article = (slug: string, title: string, readingProgress: number) => ({
  slug,
  title,
  description: 'Kısa açıklama',
  body: 'Gövde',
  tagList: ['dragons'],
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  favorited: false,
  favoritesCount: 1,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: true,
  readingProgress,
  author: { username: 'anna', bio: null, image: null, following: false },
});

const readingList = [article('a', 'A makalesi', 40), article('b', 'B makalesi', 100)];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function fakeFetch(input: RequestInfo | URL) {
  const { pathname } = new URL(String(input), 'http://localhost');
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user: jake });
  if (pathname === '/api/tags') return json({ tags: [] });
  if (pathname === '/api/user/read-later') {
    return json({ articles: readingList, articlesCount: readingList.length });
  }
  if (pathname === '/api/articles' || pathname === '/api/articles/drafts') {
    return json({ articles: [], articlesCount: 0 });
  }
  if (pathname === '/api/profiles/jake') {
    return json({
      profile: {
        username: 'jake',
        bio: jake.bio,
        image: null,
        following: false,
        followersCount: 3,
        blocking: false,
      },
    });
  }
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText('API 0.1.0');
  await pageReady();
}

// --- 1.1: okuma listesindeki ilerleme yazısı ----------------------------------------------------

async function openReadingList() {
  await openApp('/reading-list');
  await screen.findByText('B makalesi');
  const cards = Array.from(document.querySelectorAll('.article-preview'));
  expect(cards).toHaveLength(2);
  return cards.map((card) => ({
    meta: card.querySelector('.article-meta')!,
    date: card.querySelector('.article-meta .date')!,
    progress: card.querySelector('.reading-progress')!,
  }));
}

type Styles = ReturnType<typeof computedStyles>;

function fontWeight(styles: Styles, element: Element): number {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = styles.value(node, 'font-weight');
    if (value) return value === 'normal' ? 400 : value === 'bold' ? 700 : Number(value);
  }
  return 400;
}

function expectLooksLikeDate(styles: Styles, progress: Element, date: Element, what: string) {
  expect(styles.fontSize(progress), `${what} font-size`).toBe(styles.fontSize(date));
  expect(fontWeight(styles, progress), `${what} font-weight`).toBe(fontWeight(styles, date));
  expect(styles.color(progress), `${what} color`).toEqual(styles.color(date));
}

// `meta`'nın alt kenarı ile `progress`'in üst kenarı arasındaki dikey boşluk (px).
function gapBetween(styles: Styles, meta: Element, progress: Element): number {
  let common = meta.parentElement!;
  while (!common.contains(progress)) common = common.parentElement!;

  const display = (element: Element) => {
    const declared = styles.value(element, 'display');
    const parent = styles.value(element.parentElement!, 'display') ?? '';
    const inline = !declared ? !element.matches('div, p, ul, ol, li') : declared === 'inline';
    if (/flex|grid/.test(parent)) return 'item';
    if (inline) return 'inline';
    return /^inline-/.test(declared ?? '') ? 'item' : 'block';
  };

  // Ortak ataya kadar olan zincirde öğenin karşı tarafa bakan kenarındaki boşluk.
  function edge(start: Element, side: 'top' | 'bottom') {
    let inner = 0;
    let node = start;
    while (node.parentElement !== common) {
      const parent = node.parentElement!;
      if (display(node) !== 'inline') inner += styles.length(node, `margin-${side}`);
      inner += styles.length(parent, `padding-${side}`);
      node = parent;
    }
    const margin = display(node) === 'inline' ? 0 : styles.length(node, `margin-${side}`);
    return { inner, margin, outer: node };
  }

  const above = edge(meta, 'bottom');
  const below = edge(progress, 'top');
  const collapses = display(above.outer) === 'block' && display(below.outer) === 'block';
  const margins = collapses
    ? Math.max(above.margin, below.margin)
    : above.margin + below.margin;
  const rowGap = /flex|grid/.test(styles.value(common, 'display') ?? '')
    ? styles.length(common, 'row-gap')
    : 0;
  const offset =
    styles.value(progress, 'position') === 'relative' ? styles.length(progress, 'top') : 0;
  return above.inner + below.inner + margins + rowGap + offset;
}

test.each([
  ['light', 360],
  ['light', 1280],
  ['dark', 360],
  ['dark', 1280],
])(
  '[fix-reading-progress-and-profile-tabs#1.1] in the %s theme at %i px the progress text looks like the card date',
  async (theme, width) => {
    const cards = await openReadingList();
    document.documentElement.setAttribute('data-theme', theme);
    const styles = computedStyles(width);

    expect(cards.map((card) => card.progress.textContent)).toEqual(['%40 okundu', 'Okundu']);
    for (const { date, progress } of cards) {
      expectLooksLikeDate(styles, progress, date, progress.textContent!);
    }
  },
);

test.each([360, 1280])(
  '[fix-reading-progress-and-profile-tabs#1.1] at %i px the progress text is on its own line at least 8 px below the author row',
  async (width) => {
    const cards = await openReadingList();
    const styles = computedStyles(width);

    for (const { meta, progress } of cards) {
      // Satır içi öğede dikey margin etkisizdir; yazı kendi satırını kaplayan bir kutu olmalıdır.
      const boxed = [progress, progress.parentElement!].some(
        (element) =>
          !element.matches('.preview-body') &&
          (element.matches('div, p') ||
            /^(block|flex|grid|table|inline-block|flow-root)$/.test(
              styles.value(element, 'display') ?? '',
            )),
      );
      expect(boxed, `${progress.textContent} kendi satırında`).toBe(true);
      expect(gapBetween(styles, meta, progress), `${progress.textContent} boşluk`).toBeGreaterThanOrEqual(8);
    }
  },
);

// --- 1.2: telefonda profil sekmeleri ------------------------------------------------------------

// Yaklaşık harf genişlikleri (em; yaygın grotesk ölçüleri). Gerçek yerleşimi acceptance ölçer.
const ADVANCE: Record<string, number> = {
  ' ': 0.278,
  F: 0.611,
  M: 0.833,
  T: 0.611,
  a: 0.556,
  e: 0.556,
  i: 0.222,
  k: 0.5,
  l: 0.222,
  o: 0.556,
  r: 0.333,
  s: 0.5,
  v: 0.5,
};

const TAB_NAMES = ['Makaleler', 'Favori Makaleler', 'Taslaklar'];
const PHONE = 360;

async function openProfileTab(path: string) {
  await openApp(path);
  const list = await waitFor(() => {
    const element = document.querySelector<HTMLElement>('.articles-toggle ul');
    expect(element).not.toBeNull();
    within(element!).getByRole('link', { name: 'Taslaklar' });
    return element!;
  });
  const links = TAB_NAMES.map((name) => within(list).getByRole('link', { name }));
  return { list, links };
}

function expectTabsFitOneRow(list: Element, links: Element[]) {
  const page = layout(PHONE);
  const box = page.box(list);
  const px = (element: Element, property: string) => page.pixels(element, property, box.width);
  const sides = (element: Element, names: string[]) =>
    names.reduce((total, name) => total + px(element, name), 0);
  const border = (element: Element, side: 'left' | 'right') =>
    /^(thin|medium|thick)$/.test(page.value(element, `border-${side}-width`) ?? '')
      ? 0
      : px(element, `border-${side}-width`);
  const spacing = (element: Element) =>
    sides(element, ['margin-left', 'margin-right', 'padding-left', 'padding-right']) +
    border(element, 'left') +
    border(element, 'right');

  const widths = links.map((link) => {
    const size = page.styles.fontSize(link);
    const text = link.textContent!.trim();
    const bold = fontWeight(page.styles, link) >= 600 ? 1.06 : 1;
    const letters = Array.from(text).reduce((total, char) => total + (ADVANCE[char] ?? 0.556), 0);
    const tracking = px(link, 'letter-spacing') * text.length;
    const inner =
      letters * size * bold +
      tracking +
      sides(link, ['padding-left', 'padding-right']) +
      border(link, 'left') +
      border(link, 'right');
    const own =
      Math.max(inner, px(link, 'min-width')) + sides(link, ['margin-left', 'margin-right']);
    return own + spacing(link.closest('li')!);
  });

  const gaps = px(list, 'column-gap') * (links.length - 1);
  const used = widths.reduce((total, width) => total + width, 0) + gaps;
  const available = box.width - sides(list, ['padding-left', 'padding-right']);

  expect(used, `sekmeler ${used} px, satır ${available} px`).toBeLessThanOrEqual(available);
  expect(box.left, 'satırın sol kenarı').toBeGreaterThanOrEqual(0);
  expect(box.left + box.width, 'satırın sağ kenarı').toBeLessThanOrEqual(PHONE);

  for (const link of links) {
    const height = Math.max(px(link, 'height'), px(link, 'min-height'));
    expect(height, `${link.textContent} yüksekliği`).toBeGreaterThanOrEqual(44);
  }
}

test.each([
  ['Makaleler', '/profile/jake'],
  ['Favori Makaleler', '/profile/jake/favorites'],
  ['Taslaklar', '/profile/jake/drafts'],
])(
  '[fix-reading-progress-and-profile-tabs#1.2] at 360 px the three tabs fit one row while %s is active',
  async (_active, path) => {
    const { list, links } = await openProfileTab(path);

    expectTabsFitOneRow(list, links);
  },
);

// --- 1.3: iki düzeltme birlikte -----------------------------------------------------------------

test('[fix-reading-progress-and-profile-tabs#1.3] on a phone both the progress text and the profile tabs are fixed', async () => {
  const cards = await openReadingList();
  const styles = computedStyles(PHONE);
  for (const { date, progress } of cards) {
    expectLooksLikeDate(styles, progress, date, progress.textContent!);
  }

  cleanup();
  const { list, links } = await openProfileTab('/profile/jake');
  expectTabsFitOneRow(list, links);
});
