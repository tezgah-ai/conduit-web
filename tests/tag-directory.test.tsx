// add-tag-directory unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla doğrulanır.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = () => Response | Promise<Response>;

let routes: Record<string, Handler>;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

// Cevaptaki sıra verilen sıradır: API etiketleri yazı sayısına göre dizer.
function withTags(entries: [string, number][]) {
  routes['GET /api/tags'] = () =>
    json(200, {
      tags: entries.map(([name]) => name),
      tagCounts: Object.fromEntries(entries),
    });
}

beforeEach(() => {
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/articles': () => json(200, { articles: [], articlesCount: 0 }),
  };
  withTags([]);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const plain = (node: Node) =>
  (node.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

// Ekranda görünen etiket linkleri: süzülen link DOM'dan çıkarılmış ya da gizlenmiş olabilir.
function tagLinks() {
  const styles = computedStyles();
  return Array.from(document.querySelectorAll<HTMLElement>('.tag-directory a')).filter((link) =>
    styles.displayed(link),
  );
}

const linkTexts = () => tagLinks().map(plain);

const heading = () => screen.queryByRole('heading', { name: 'Etiketler' });

const searchBox = () => screen.getByLabelText('Etiketlerde ara');

const type = (value: string) => fireEvent.change(searchBox(), { target: { value } });

const shows = (text: string) => screen.queryByText(text) !== null;

async function openDirectory(entries: [string, number][]) {
  withTags(entries);
  await openApp('/tags');
  await waitFor(() => expect(linkTexts()).toHaveLength(entries.length));
}

// 1.1: route, başlık, linkler

test('[add-tag-directory#1.1] /tags shows the heading and every tag as a "<name> (<count>)" link without a session', async () => {
  await openDirectory([
    ['dragons', 2],
    ['birds', 1],
  ]);

  expect(heading()).not.toBeNull();
  expect([...linkTexts()].sort()).toEqual(['birds (1)', 'dragons (2)']);
  expect(address()).toBe('/tags');
});

test('[add-tag-directory#1.1] each link points to /tag/<URL encoded name> and opens it', async () => {
  const tag = 'c#/.net & d?';
  await openDirectory([[tag, 4]]);
  const [link] = tagLinks();

  expect(plain(link)).toBe(`${tag} (4)`);
  expect(link.getAttribute('href')).toBe(`/tag/${encodeURIComponent(tag)}`);

  fireEvent.click(link);

  await waitFor(() => expect(address()).toBe(`/tag/${encodeURIComponent(tag)}`));
});

// 1.2: Türkçe harf sırası

test("[add-tag-directory#1.2] tags are ordered by the Turkish alphabet, not by the API's order", async () => {
  const ordered = [...'cçdgğhıioösştuü'].map((letter) => `p-${letter}`);
  await openDirectory([...ordered].reverse().map((name, index) => [name, 100 - index]));

  expect(linkTexts().map((text) => text.replace(/ \(\d+\)$/, ''))).toEqual(ordered);
});

test('[add-tag-directory#1.2] letter case and article count do not decide the order', async () => {
  await openDirectory([
    ['p-Zeytin', 2],
    ['p-armut', 1],
    ['p-Çilek', 1],
  ]);

  expect(linkTexts()).toEqual(['p-armut (1)', 'p-Çilek (1)', 'p-Zeytin (2)']);
});

// 1.3: süzme

const FRUITS: [string, number][] = [
  ['p-elmas', 3],
  ['p-armut', 2],
  ['p-elma', 1],
];

test('[add-tag-directory#1.3] typing keeps only the tags that contain the trimmed text', async () => {
  await openDirectory(FRUITS);

  type('  p-elma  ');
  await waitFor(() => expect(linkTexts()).toEqual(['p-elma (1)', 'p-elmas (3)']));

  type('mut');
  await waitFor(() => expect(linkTexts()).toEqual(['p-armut (2)']));
  expect(shows('Eşleşen etiket yok')).toBe(false);
});

test('[add-tag-directory#1.3] the match ignores case for both Turkish and plain lower casing', async () => {
  await openDirectory([
    ['p-İzmir', 1],
    ['p-IŞIK', 1],
    ['p-API', 1],
  ]);

  for (const [query, expected] of [
    ['p-izmir', 'p-İzmir (1)'],
    ['p-ışık', 'p-IŞIK (1)'],
    ['p-api', 'p-API (1)'],
    ['P-İZ', 'p-İzmir (1)'],
  ]) {
    type(query);
    await waitFor(() => expect(linkTexts(), query).toEqual([expected]));
  }
});

test('[add-tag-directory#1.3] no match shows "Eşleşen etiket yok" and a blank box brings the list back', async () => {
  await openDirectory(FRUITS);
  expect(shows('Eşleşen etiket yok')).toBe(false);

  type('zzz');
  await waitFor(() => expect(shows('Eşleşen etiket yok')).toBe(true));
  expect(linkTexts()).toEqual([]);

  type('   ');
  await waitFor(() => expect(linkTexts()).toHaveLength(FRUITS.length));
  expect(shows('Eşleşen etiket yok')).toBe(false);
});

// 1.4: yüklenme, boş liste, istek hatası

test('[add-tag-directory#1.4] while the tags are loading the page says so and shows no empty or error message', async () => {
  let answer!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  let requested = false;
  routes['GET /api/tags'] = () => {
    requested = true;
    return pending;
  };
  await openApp('/tags');

  await waitFor(() => expect(requested).toBe(true));
  await waitFor(() => expect(shows('Yükleniyor…')).toBe(true));
  expect(shows('Henüz etiket yok')).toBe(false);
  expect(shows('Eşleşen etiket yok')).toBe(false);
  expect(shows('İstek tamamlanamadı')).toBe(false);

  answer(json(200, { tags: ['dragons'], tagCounts: { dragons: 1 } }));

  await waitFor(() => expect(linkTexts()).toEqual(['dragons (1)']));
  expect(shows('Yükleniyor…')).toBe(false);
});

test('[add-tag-directory#1.4] an empty tag list shows "Henüz etiket yok"', async () => {
  await openApp('/tags');

  await waitFor(() => expect(shows('Henüz etiket yok')).toBe(true));
  expect(heading()).not.toBeNull();
  expect(linkTexts()).toEqual([]);
  expect(shows('İstek tamamlanamadı')).toBe(false);
});

test.each([
  ['an error status', () => json(500, {})],
  ['a network failure', () => Promise.reject(new TypeError('network'))],
] as [string, Handler][])(
  '[add-tag-directory#1.4] %s shows "İstek tamamlanamadı", not the empty state',
  async (_name, handler) => {
    routes['GET /api/tags'] = handler;
    await openApp('/tags');

    await waitFor(() => expect(shows('İstek tamamlanamadı')).toBe(true));
    expect(shows('Henüz etiket yok')).toBe(false);
    expect(linkTexts()).toEqual([]);
  },
);

test('[add-tag-directory#1.4] the home sidebar still stays silent when the tags request fails', async () => {
  let requested = false;
  routes['GET /api/tags'] = () => {
    requested = true;
    return json(500, {});
  };
  await openApp('/');

  await waitFor(() => expect(requested).toBe(true));
  await waitFor(() => expect(shows('Henüz makale yok.')).toBe(true));
  expect(document.querySelector('.sidebar')).not.toBeNull();
  expect(shows('İstek tamamlanamadı')).toBe(false);
});

// 1.5: kenar çubuğundaki link

test.each(['/', '/tag/dragons'])(
  '[add-tag-directory#1.5] the sidebar of %s links to /tags with "Tüm etiketler", outside .tag-list',
  async (path) => {
    withTags([['dragons', 1]]);
    await openApp(path);
    const link = await waitFor(() => {
      const found = Array.from(document.querySelectorAll<HTMLElement>('.sidebar a')).find(
        (item) => plain(item) === 'Tüm etiketler',
      );
      expect(found).toBeDefined();
      return found!;
    });

    expect(link.getAttribute('href')).toBe('/tags');
    expect(link.closest('.tag-list')).toBeNull();

    fireEvent.click(link);

    await waitFor(() => expect(address()).toBe('/tags'));
    await waitFor(() => expect(heading()).not.toBeNull());
    await waitFor(() => expect(linkTexts()).toEqual(['dragons (1)']));
  },
);

// 1.6: dar ekran ve temalar

const LONG_TAG = 'a'.repeat(80);
const NARROW = { width: 360 };

// Adı taşıyan öğe ve linke kadarki ataları.
function chain(link: Element): Element[] {
  const holder =
    Array.from(link.querySelectorAll('*')).find(
      (item) =>
        plain(item).includes(LONG_TAG) &&
        !Array.from(item.children).some((child) => plain(child).includes(LONG_TAG)),
    ) ?? link;
  const nodes = [holder];
  while (nodes[nodes.length - 1] !== link) nodes.push(nodes[nodes.length - 1].parentElement!);
  return nodes;
}

const oneLine = (element: Element) =>
  /^(nowrap|pre)$/.test(styleOf(element, 'white-space', NARROW) ?? '');

const breaksWords = (element: Element) =>
  !oneLine(element) &&
  (/^(anywhere|break-word)$/.test(styleOf(element, 'overflow-wrap', NARROW) ?? '') ||
    /^(break-all|break-word)$/.test(styleOf(element, 'word-break', NARROW) ?? ''));

const truncates = (element: Element) =>
  oneLine(element) &&
  styleOf(element, 'text-overflow', NARROW) === 'ellipsis' &&
  /^(hidden|clip)$/.test(styleOf(element, 'overflow-x', NARROW) ?? 'visible');

test('[add-tag-directory#1.6] at 360 px a long tag name is wrapped or cut inside its link', async () => {
  await openDirectory([[LONG_TAG, 1]]);
  const nodes = chain(tagLinks()[0]);

  expect(breaksWords(nodes[0]) || nodes.some(truncates)).toBe(true);
});

test.each(['light', 'dark'])(
  '[add-tag-directory#1.6] the page is readable in the %s theme',
  async (theme) => {
    await openDirectory([['dragons', 1]]);
    document.documentElement.setAttribute('data-theme', theme);
    const readable = (element: Element) => {
      const styles = computedStyles(360);
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        element.outerHTML,
      ).toBeGreaterThanOrEqual(4.5);
    };

    const [link] = tagLinks();
    readable(heading()!);
    readable(link);
    link.querySelectorAll('*').forEach(readable);
    readable(searchBox());

    type('zzz');
    await waitFor(() => expect(shows('Eşleşen etiket yok')).toBe(true));
    readable(screen.getByText('Eşleşen etiket yok'));
  },
);

// 1.7: sıralama, süzme, boş liste ve istek hatası birlikte

test('[add-tag-directory#1.7] a filtered list keeps the Turkish order', async () => {
  await openDirectory([
    ['su', 5],
    ['şu', 4],
    ['okul', 3],
    ['Sunum', 1],
  ]);

  type('u');

  await waitFor(() => expect(linkTexts()).toEqual(['okul (3)', 'su (5)', 'Sunum (1)', 'şu (4)']));
});

test('[add-tag-directory#1.7] typing on an empty list keeps "Henüz etiket yok" free of errors', async () => {
  await openApp('/tags');
  await waitFor(() => expect(shows('Henüz etiket yok')).toBe(true));

  expect(shows('Eşleşen etiket yok')).toBe(false);
  expect(shows('İstek tamamlanamadı')).toBe(false);
});
