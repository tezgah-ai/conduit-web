// fix-sidebar-tag-wrapping unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla
// (./styles-cascade) doğrulanır; class adlarına ya da kuralların nasıl yazıldığına bakılmaz.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { styleOf } from './styles-cascade';

const WIDTHS = [360, 900, 1280];
const LONG_TAG = 'a'.repeat(80);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let responses: Record<string, unknown>;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const body = responses[url.pathname];
  return body ? json(200, body) : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  responses = {
    '/api/version': { version: '0.1.0' },
    '/api/articles': { articles: [], articlesCount: 0 },
    '/api/tags': { tags: [] },
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openHome(tags: string[], tagCounts?: Record<string, number>) {
  responses['/api/tags'] = { tags, tagCounts };
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(sidebarLinks()).toHaveLength(tags.length));
}

// Yalnızca etiket linkleri: kenar çubuğunda `.tag-list` dışında başka linkler de olabilir.
const sidebarLinks = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.sidebar .tag-list a'));

const plain = (node: Node) => (node.textContent ?? '').replace(/\u00a0/g, ' ').trim();

// Linkin içinde metni tam olarak `text` olan öğe. İç içe birden çok öğe varsa kısaltmayı taşıyan.
function part(link: Element, text: string, width: number): Element {
  const found = Array.from(link.querySelectorAll('*')).filter((item) => plain(item) === text);
  expect(found, `"${text}" linkin içinde ayrı bir öğe olmalı`).not.toHaveLength(0);
  return found.find((item) => styleOf(item, 'text-overflow', { width }) === 'ellipsis') ?? found[0];
}

const display = (element: Element, width: number) =>
  styleOf(element, 'display', { width }) ?? 'inline';

// Alt öğelerini flex ya da grid öğesi olarak dizen kutu.
const arranges = (element: Element, width: number) => /flex|grid/.test(display(element, width));

function staysOnOneLine(element: Element, width: number): boolean {
  if (/^(nowrap|pre)$/.test(styleOf(element, 'white-space', { width }) ?? '')) return true;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const wrap =
      styleOf(node, 'text-wrap', { width }) ?? styleOf(node, 'text-wrap-mode', { width });
    if (wrap !== undefined) return wrap === 'nowrap';
  }
  return false;
}

const clips = (element: Element, width: number) =>
  /^(hidden|clip)$/.test(styleOf(element, 'overflow-x', { width }) ?? 'visible');

function flexShrink(element: Element, width: number): number {
  const longhand = styleOf(element, 'flex-shrink', { width });
  if (longhand !== undefined) return Number(longhand);
  const flex = styleOf(element, 'flex', { width });
  if (flex === undefined) return 1;
  if (flex === 'none') return 0;
  const second = flex.split(/\s+/)[1];
  return second !== undefined && /^[\d.]+$/.test(second) ? Number(second) : 1;
}

const positive = (value: string | undefined) =>
  value !== undefined && !/^(0(px|rem|em|%)?|normal|auto)$/.test(value);

// Ad ile sayı arasındaki boşluk ekranda görünür mü? Flex ya da grid öğesinin baş ve son boşluğu
// ile yalnızca boşluktan oluşan metin çizilmez; boşluk o zaman `gap`, margin ya da padding ile gelir.
function visiblySpaced(link: Element, name: Element, count: Element, width: number): boolean {
  const value = (element: Element, property: string) => styleOf(element, property, { width });
  const gap = value(link, 'column-gap') ?? value(link, 'gap')?.split(/\s+/).pop();
  if (arranges(link, width) && positive(gap)) return true;
  const spacing = [
    ...['margin-right', 'padding-right', 'margin-inline-end', 'padding-inline-end'].map((p) =>
      value(name, p),
    ),
    ...['margin-left', 'padding-left', 'margin-inline-start', 'padding-inline-start'].map((p) =>
      value(count, p),
    ),
  ];
  if (spacing.some(positive)) return true;

  const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    if (text.includes('\u00a0')) return true;
    if (!/\s/.test(text)) continue;
    const parent = node.parentElement!;
    if (parent === link && arranges(link, width) && !text.trim()) continue;
    if (/^(pre|pre-wrap|break-spaces)$/.test(value(parent, 'white-space') ?? '')) return true;
    if (parent === link && !arranges(link, width)) return true;
    // Satır içi öğenin boşluğu, yanındaki metinle aynı satır kutusunda korunur.
    if (parent !== link && !arranges(link, width) && display(parent, width) === 'inline') {
      return true;
    }
  }
  return false;
}

// 1.1: ayrı ad ve sayı öğeleri, link metni ve `title`

test('[fix-sidebar-tag-wrapping#1.1] a counted tag keeps the text "<name> (<count>)" with a visible space, in separate name and count elements', async () => {
  await openHome(['dragons', 'two word tag'], { dragons: 3, 'two word tag': 12 });
  const [first, second] = sidebarLinks();

  expect(plain(first)).toBe('dragons (3)');
  expect(plain(second)).toBe('two word tag (12)');
  for (const width of WIDTHS) {
    const name = part(first, 'dragons', width);
    const count = part(first, '(3)', width);
    expect(visiblySpaced(first, name, count, width), `boşluk, ${width} px`).toBe(true);
  }
});

test('[fix-sidebar-tag-wrapping#1.1] every sidebar tag link has the full tag name as its title', async () => {
  await openHome(['dragons', LONG_TAG, 'birds'], { dragons: 3, [LONG_TAG]: 1 });

  expect(sidebarLinks().map((link) => link.getAttribute('title'))).toEqual([
    'dragons',
    LONG_TAG,
    'birds',
  ]);
});

// 1.2: tek satır ve kısaltma

test('[fix-sidebar-tag-wrapping#1.2] the name is cut with an ellipsis on one line while the count is never shortened', async () => {
  await openHome([LONG_TAG], { [LONG_TAG]: 1 });
  const [link] = sidebarLinks();

  for (const width of WIDTHS) {
    const at = `${width} px`;
    const name = part(link, LONG_TAG, width);
    const count = part(link, '(1)', width);

    expect(styleOf(name, 'text-overflow', { width }), `ad, ${at}`).toBe('ellipsis');
    expect(clips(name, width), `ad taşmayı keser, ${at}`).toBe(true);
    expect(staysOnOneLine(name, width), `ad tek satırda, ${at}`).toBe(true);

    expect(staysOnOneLine(count, width), `sayı bölünmez, ${at}`).toBe(true);
    expect(
      flexShrink(count, width) === 0 ||
        (!clips(count, width) && styleOf(count, 'min-width', { width }) !== '0'),
      `sayı kısalmaz, ${at}`,
    ).toBe(true);

    if (arranges(link, width)) {
      expect(flexShrink(name, width), `ad daralabilir, ${at}`).toBeGreaterThan(0);
      expect(
        `${styleOf(link, 'flex-wrap', { width })} ${styleOf(link, 'flex-flow', { width })}`,
        `sayı alt satıra geçmez, ${at}`,
      ).not.toMatch(/(^|\s)wrap/);
    } else {
      // Satır içi öğede taşma kesilmez; ad kendi kutusunda ve sayıya yer bırakacak genişlikte olmalı.
      expect(display(name, width), `ad bir kutudur, ${at}`).toMatch(/block/);
      expect(styleOf(name, 'max-width', { width }), `ada sınır, ${at}`).toBeDefined();
      expect(staysOnOneLine(link, width), `sayı alt satıra geçmez, ${at}`).toBe(true);
    }
  }
});

test('[fix-sidebar-tag-wrapping#1.2] the pill stays inside the box and moves to the next line as a whole', async () => {
  await openHome(['dragons', LONG_TAG], { dragons: 3, [LONG_TAG]: 1 });

  for (const width of WIDTHS) {
    for (const link of sidebarLinks()) {
      const list = link.parentElement!;
      const wrappingRow =
        /flex/.test(display(list, width)) &&
        /(^|\s)wrap/.test(
          `${styleOf(list, 'flex-wrap', { width })} ${styleOf(list, 'flex-flow', { width })}`,
        );

      expect(staysOnOneLine(part(link, plain(link).replace(/ \(\d+\)$/, ''), width), width)).toBe(
        true,
      );
      expect(wrappingRow || /^inline-/.test(display(link, width)), `${width} px`).toBe(true);
      expect(styleOf(link, 'max-width', { width }) ?? 'none', `${width} px`).not.toBe('none');
    }
  }
});

// 1.3: sayısız etiket ve kısaltmanın yalnızca kenar çubuğuna uygulanması

test('[fix-sidebar-tag-wrapping#1.3] a tag without a count shows only its name and still has the title', async () => {
  await openHome(['dragons', 'birds'], { dragons: 3 });
  const [counted, uncounted] = sidebarLinks();

  expect(plain(counted)).toBe('dragons (3)');
  expect(plain(uncounted)).toBe('birds');
  expect(uncounted.getAttribute('title')).toBe('birds');
});

test('[fix-sidebar-tag-wrapping#1.3] the truncation styles apply to sidebar tags only, not to article card tags', async () => {
  responses['/api/articles'] = {
    articles: [
      {
        slug: 'long-tagged',
        title: 'Long tagged',
        description: 'About',
        tagList: [LONG_TAG],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        favorited: false,
        favoritesCount: 0,
        author: { username: 'jane', bio: null, image: null, following: false },
      },
    ],
    articlesCount: 1,
  };
  await openHome([LONG_TAG], { [LONG_TAG]: 1 });
  const cardTag = await waitFor(() => {
    const found = Array.from(document.querySelectorAll('.article-preview li')).find(
      (item) => plain(item) === LONG_TAG,
    );
    expect(found).toBeDefined();
    return found!;
  });
  const [link] = sidebarLinks();

  for (const width of WIDTHS) {
    const name = part(link, LONG_TAG, width);
    expect(styleOf(name, 'text-overflow', { width }), `kenar çubuğu, ${width} px`).toBe('ellipsis');

    for (const element of [cardTag, ...Array.from(cardTag.querySelectorAll('*'))]) {
      expect(styleOf(element, 'text-overflow', { width }), `kart, ${width} px`).not.toBe(
        'ellipsis',
      );
      expect(staysOnOneLine(element, width), `kart, ${width} px`).toBe(false);
    }
  }
});
