// fix-card-button-and-toc-spacing unit test'leri. Uygulamaya <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için boyutlar
// `css-cascade.ts`, konumlar `layout-model.ts` ile stil dosyasından hesaplanır.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { computedStyles } from './css-cascade';
import { layout } from './layout-model';
import { pageReady } from './page-ready';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
};

const article = {
  slug: 'uzun-makale',
  title: 'Ejderha nasıl eğitilir',
  description: 'Kısa açıklama',
  body: 'Giriş\n\n## Birinci bölüm\n\nMetin\n\n## İkinci bölüm\n\nMetin',
  tagList: ['dragons'],
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: true,
  readingProgress: 0,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const nextArticle = { ...article, slug: 'siradaki-makale', title: 'Sıradaki makale' };

// Ana sayfada manşet, kartlar ve satırların hepsi oluşsun diye beş makale.
const articles = [0, 1, 2, 3, 4].map((index) =>
  index === 0 ? article : { ...article, slug: `makale-${index}`, title: `Makale ${index}` },
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function fakeFetch(input: RequestInfo | URL) {
  const { pathname } = new URL(String(input), 'http://localhost');
  if (pathname === '/api/version') return json({ version: '0.1.0' });
  if (pathname === '/api/user') return json({ user: jake });
  if (pathname === '/api/tags') return json({ tags: ['dragons'] });
  if (pathname === '/api/articles' || pathname === '/api/user/read-later') {
    return json({ articles, articlesCount: articles.length });
  }
  if (pathname === `/api/articles/${article.slug}`) return json({ article });
  if (pathname === `/api/articles/${article.slug}/comments`) return json({ comments: [] });
  if (pathname === `/api/articles/${article.slug}/next`) return json({ article: nextArticle });
  if (pathname === '/api/profiles/anna') {
    return json({
      profile: { ...article.author, followersCount: 0, blocking: false },
    });
  }
  if (pathname === '/api/notifications') {
    return json({ notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  return json({ errors: { body: ['not found'] } }, 404);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

const signIn = () => localStorage.setItem('jwtToken', jake.token);

async function openApp(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText('API 0.1.0');
  await pageReady();
}

async function findAll(selector: string, count = 1) {
  return waitFor(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
    expect(elements.length, selector).toBeGreaterThanOrEqual(count);
    return elements;
  });
}

const CARD_FAVORITE = '.article-preview button[aria-label^="Favorilere Ekle"]';

// Düğmenin içeriği (kalp ve sayı) yatayda ortalı mı; hangi yerleşimle ortalandığı önemli değildir.
function isCentered(styles: ReturnType<typeof computedStyles>, button: Element) {
  const value = (property: string) => styles.value(button, property) ?? '';
  const display = value('display');
  if (/flex/.test(display)) {
    return /center/.test(value('justify-content') || value('place-content'));
  }
  if (/grid/.test(display)) {
    return ['justify-content', 'justify-items', 'place-content', 'place-items'].some((property) =>
      /center/.test(value(property)),
    );
  }
  return value('text-align') === 'center';
}

function expectWideEnough(buttons: Element[], page: string) {
  for (const width of [360, 1280]) {
    const styles = computedStyles(width);
    for (const button of buttons) {
      const what = `${page}, ${width} px`;
      const minHeight = Math.max(
        styles.length(button, 'min-height'),
        styles.length(button, 'height'),
      );
      const minWidth = Math.max(
        styles.length(button, 'min-width'),
        styles.length(button, 'min-inline-size'),
      );
      expect(minHeight, `${what} yükseklik`).toBeGreaterThanOrEqual(44);
      expect(minWidth, `${what} en az genişlik`).toBeGreaterThanOrEqual(minHeight);
      expect(isCentered(styles, button), `${what} ortalama`).toBe(true);
    }
  }
}

test('[fix-card-button-and-toc-spacing#1.1] the favorite button on every home page card is at least as wide as it is tall', async () => {
  await openApp('/');
  const buttons = await findAll(CARD_FAVORITE, articles.length);

  expectWideEnough(buttons, 'ana sayfa');
});

test.each([
  ['profile page', '/profile/anna'],
  ['reading list', '/reading-list'],
])(
  '[fix-card-button-and-toc-spacing#1.1] the card favorite button on the %s is at least as wide as it is tall',
  async (_name, path) => {
    signIn();
    await openApp(path);
    const buttons = await findAll(CARD_FAVORITE, articles.length);

    expectWideEnough(buttons, path);
  },
);

test('[fix-card-button-and-toc-spacing#1.1] the other buttons get no new minimum width', async () => {
  signIn();
  await openApp('/profile/anna');
  const others = await findAll('.profile-page .user-info .btn', 2);

  for (const width of [360, 1280]) {
    const styles = computedStyles(width);
    for (const button of others) {
      expect(styles.length(button, 'min-width'), `${button.textContent}, ${width} px`).toBe(0);
    }
  }
});

test('[fix-card-button-and-toc-spacing#1.2] the body h2 headings keep 24 px above them when scrolled to', async () => {
  await openApp(`/article/${article.slug}`);
  const headings = await findAll('.article-page .article-content h2', 2);

  for (const width of [390, 1280]) {
    const styles = computedStyles(width);
    for (const heading of headings) {
      const property =
        [
          'scroll-margin-top',
          'scroll-margin-block-start',
          'scroll-margin-block',
          'scroll-margin',
        ].find((name) => styles.value(heading, name) !== undefined) ?? 'scroll-margin-top';
      expect(styles.length(heading, property), `${heading.textContent}, ${width} px`).toBe(24);
    }
  }
});

test('[fix-card-button-and-toc-spacing#1.3] on wide screens the next article shares the column of the body', async () => {
  await openApp(`/article/${article.slug}`);
  const [next] = await findAll('.next-article');
  const [body] = await findAll('.article-page .article-content');
  // Yerleşim modeli `grid-column`'u bilmez, sütunu sıraya göre verir. Makale kolonu geniş ekranda
  // ikinci sütundadır; önünde tek kardeş bırakılınca model de onu orada hesaplar.
  const column = document.querySelector('.article-page .article-main')!;
  const siblings = Array.from(column.parentElement!.children);
  siblings.slice(1, siblings.indexOf(column)).forEach((sibling) => sibling.remove());

  for (const width of [1000, 1280]) {
    const page = layout(width);
    const nextBox = page.box(next);
    const bodyBox = page.box(body);

    expect(page.styles.displayed(next)).toBe(true);
    expect(Math.abs(nextBox.left - bodyBox.left), `${width} px sol`).toBeLessThanOrEqual(1);
    expect(
      Math.abs(nextBox.left + nextBox.width - (bodyBox.left + bodyBox.width)),
      `${width} px sağ`,
    ).toBeLessThanOrEqual(1);
  }
});
