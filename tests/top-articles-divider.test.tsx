// fix-top-articles-divider-spacing unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch
// ve public/styles.css (`css-cascade.ts`) üzerinden erişir.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, type Side } from './css-cascade';

const WIDTHS = [1280, 360];

const article = (author: string, index: number, contentWarning: string | null) => ({
  slug: `${author}-${index}`,
  title: `${author} yazısı ${index}`,
  description: 'Kısa açıklama',
  tagList: ['dragons'],
  createdAt: `2025-05-0${9 - index}T10:00:00.000Z`,
  updatedAt: `2025-05-0${9 - index}T10:00:00.000Z`,
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  contentWarning,
  author: { username: author, bio: null, image: null, following: false },
});

// Yazarın üç yazısı; `warned` sıradaki (0, 1, 2) öğede içerik uyarısı vardır.
const threeArticles = (author: string, warned?: number) =>
  [0, 1, 2].map((index) => article(author, index, index === warned ? 'Şiddet' : null));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let articles: ReturnType<typeof article>[];

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === '/api/articles') {
    const author = url.searchParams.get('author');
    const matching = articles.filter((item) => item.author.username === author);
    return json(200, { articles: matching, articlesCount: matching.length });
  }
  const profile = /^\/api\/profiles\/([^/]+)(\/article-years)?$/.exec(url.pathname);
  if (profile?.[2]) return json(200, { years: [{ year: 2025, count: 3 }] });
  if (profile) {
    return json(200, {
      profile: {
        username: profile[1],
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
        blocking: false,
      },
    });
  }
  return json(404, { errors: { resource: ['not found'] } });
}

beforeEach(() => {
  articles = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

// Profili açar; alan ve yazı kartları çizilince döner.
async function openProfile(username: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/profile/${username}`]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => {
    expect(document.querySelectorAll('.top-articles li')).toHaveLength(3);
    expect(document.querySelectorAll('.article-preview')).toHaveLength(3);
  });
  return document.querySelector('.top-articles')!;
}

type Styles = ReturnType<typeof computedStyles>;

// Kenarda ekranda görünen çizginin kalınlığı (px); çizgi yoksa 0.
function line(styles: Styles, element: Element, side: Side): number {
  const style = styles.value(element, `border-${side}-style`) ?? 'none';
  if (/^(none|hidden)$/.test(style) || styles.borderColor(element, side)[3] === 0) return 0;
  const width = styles.value(element, `border-${side}-width`) ?? 'medium';
  const named: Record<string, number> = { thin: 1, medium: 3, thick: 5 };
  return named[width] ?? styles.length(element, `border-${side}-width`);
}

const isBlock = (styles: Styles, element: Element) => {
  const display = styles.value(element, 'display');
  if (display) return display !== 'none' && !display.startsWith('inline');
  return !element.matches('a, span');
};

// Öğenin son içeriğinin altında kalan boşluk: `inside` kutunun içinde, `outside` alt margin'dir.
// Blok düzeninde, arada dolgu ya da çizgi yoksa son çocuğun alt margin'i öğeninkiyle birleşir.
function below(styles: Styles, element: Element): { inside: number; outside: number } {
  const margin = styles.length(element, 'margin-bottom');
  const last = element.lastElementChild;
  const child = last && isBlock(styles, last) ? below(styles, last) : { inside: 0, outside: 0 };
  const edge = styles.length(element, 'padding-bottom') + line(styles, element, 'bottom');
  const separate = /^(flex|grid|flow-root)$/.test(styles.value(element, 'display') ?? '');
  if (edge === 0 && !separate) {
    return { inside: child.inside, outside: Math.max(margin, child.outside) };
  }
  return { inside: edge + child.inside + child.outside, outside: margin };
}

// Alandaki ardışık iki öğe arasındaki dikey boşluk (px).
function gapBetween(styles: Styles, first: Element, second: Element): number {
  const list = first.parentElement!;
  const bottom = below(styles, first);
  const top = styles.length(second, 'margin-top');
  const flexible = /^(flex|grid)$/.test(styles.value(list, 'display') ?? '');
  const between = flexible
    ? bottom.outside + top + styles.length(list, 'row-gap')
    : Math.max(bottom.outside, top);
  return (
    bottom.inside +
    between +
    styles.length(second, 'padding-top') +
    line(styles, second, 'top')
  );
}

const items = (area: Element) => Array.from(area.querySelectorAll('li'));

// Alanın son içeriğinin altında kalan toplam boşluk.
function trailing(styles: Styles, area: Element) {
  const { inside, outside } = below(styles, area);
  return inside + outside;
}

test.each(WIDTHS)(
  '[fix-top-articles-divider-spacing#1.1] at %i px the area has no bottom line of its own',
  async (width) => {
    articles = threeArticles('jake');
    const area = await openProfile('jake');
    const styles = computedStyles(width);

    expect(line(styles, area, 'bottom')).toBe(0);
  },
);

test.each(WIDTHS)(
  '[fix-top-articles-divider-spacing#1.1] at %i px the top line of the first card is the only divider',
  async (width) => {
    articles = threeArticles('jake');
    const area = await openProfile('jake');
    const styles = computedStyles(width);
    const card = document.querySelector('.article-preview')!;

    expect(line(styles, card, 'top')).toBe(1);
    // Alanın alt kenarında biten öğelerin hiçbiri ikinci bir çizgi çizmez.
    const list = area.querySelector('ol')!;
    for (const element of [area, list, list.lastElementChild!]) {
      expect(line(styles, element, 'bottom'), element.tagName).toBe(0);
    }
  },
);

test.each(WIDTHS)(
  '[fix-top-articles-divider-spacing#1.2] at %i px a warned item in the middle keeps 8 px gaps',
  async (width) => {
    articles = threeArticles('jake', 1);
    const area = await openProfile('jake');
    const styles = computedStyles(width);
    const [first, second, third] = items(area);

    expect(second.querySelector('.content-warning-label')).not.toBeNull();
    expect(gapBetween(styles, first, second)).toBe(8);
    expect(gapBetween(styles, second, third)).toBe(8);
  },
);

test.each(WIDTHS)(
  '[fix-top-articles-divider-spacing#1.2] at %i px the warning label on article cards keeps its margin',
  async (width) => {
    articles = threeArticles('jake', 1);
    await openProfile('jake');
    const styles = computedStyles(width);
    const label = document.querySelector('.article-preview .content-warning-label')!;

    expect(label).not.toBeNull();
    expect(styles.length(label, 'margin-bottom')).toBe(16);
  },
);

test.each(WIDTHS)(
  '[fix-top-articles-divider-spacing#1.3] at %i px a warned last item adds no space under the area',
  async (width) => {
    articles = [...threeArticles('jake', 2), ...threeArticles('anna')];

    const warned = await openProfile('jake');
    expect(items(warned)[2].querySelector('.content-warning-label')).not.toBeNull();
    const warnedSpace = trailing(computedStyles(width), warned);
    cleanup();

    const plain = await openProfile('anna');
    expect(plain.querySelector('.content-warning-label')).toBeNull();

    expect(warnedSpace).toBe(trailing(computedStyles(width), plain));
  },
);
