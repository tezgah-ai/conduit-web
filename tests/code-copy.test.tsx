// add-code-copy-button unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// navigator.clipboard, tarayıcı seçimi ve public/styles.css üzerinden erişir. jsdom yerleşim
// yapmadığı için düğmenin ekrandaki yeri burada ölçülmez.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const user = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
});

type User = ReturnType<typeof user>;

// Makalenin yazarı jake'tir; anna okuyucudur.
const jake = user('jake');
const anna = user('anna');

const fence = (...lines: string[]) => ['```', ...lines, '```'].join('\n');

const twoBlocks = [
  'Giriş.',
  '',
  fence('echo bir'),
  '',
  'Arada `satır içi` kod.',
  '',
  fence('echo iki'),
].join('\n');

const dragon = {
  slug: 'kodlu-yazi',
  title: 'Kodlu yazı',
  description: 'Açıklama',
  body: twoBlocks,
  tagList: [],
  createdAt: '2026-12-30T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

type Highlight = { id: number; text: string; occurrence: number };

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article: typeof dragon;
let account: User | null;
let highlights: Highlight[];
// Saklanmak üzere gönderilen cümleler.
let posted: unknown[];
let navigateTo: (path: string) => unknown;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const path = url.pathname;
  const articlePath = `/api/articles/${article.slug}`;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/user' && account) return json(200, { user: account });
  if (path === articlePath) return json(200, { article });
  if (path === `${articlePath}/comments`) return json(200, { comments: [] });
  if (path === `${articlePath}/highlights` && account) {
    if (method === 'GET') return json(200, { highlights });
    const sent = JSON.parse(String(init?.body));
    posted.push(sent);
    return json(201, { highlight: { id: 100, ...sent.highlight } });
  }
  if (path === '/api/draft-links/paylasim') {
    return json(200, { article: { ...article, draft: true } });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  article = dragon;
  account = null;
  highlights = [];
  posted = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
  // jsdom seçimin ekrandaki yerini vermez.
  const rect = {
    x: 20,
    y: 300,
    top: 300,
    left: 20,
    right: 220,
    bottom: 320,
    width: 200,
    height: 20,
    toJSON: () => ({}),
  } as DOMRect;
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => [rect] as unknown as DOMRectList;
});

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(who: User = anna) {
  account = who;
  localStorage.setItem('jwtToken', who.token);
}

// jsdom'da Clipboard API yoktur; `undefined` verilirse API'siz tarayıcı sınanır.
function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

function workingClipboard() {
  const writeText = vi.fn(async (_text: string) => {});
  setClipboard({ writeText });
  return writeText;
}

const content = () => document.querySelector<HTMLElement>('.article-content')!;
const codes = () => Array.from(content().querySelectorAll<HTMLElement>('pre code'));

// Yazısı `Kopyala`, `Kopyalandı` ya da `Kopyalanamadı` olan kopyalama düğmeleri, belge sırasıyla.
const copyButtons = () => within(content()).queryAllByRole('button', { name: /^Kopya/ });
const labels = () => copyButtons().map((button) => button.textContent!.trim());

async function findCopyButtons(count: number) {
  await waitFor(() => expect(copyButtons()).toHaveLength(count));
  return copyButtons();
}

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    navigateTo = useNavigate();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[`/article/${article.slug}`]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
  await waitFor(() => expect(content()?.querySelector('pre, p')).toBeTruthy());
}

async function press(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button);
  });
}

// Sahte saati ilerletir ve bekleyen state güncellemelerini işler.
async function advance(milliseconds: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

// Makale sayfasında `text` yazısını taşıyan en içteki öğelerden ekranda gösterilenler.
// Gizli ve yalnızca ekran okuyucuya ayrılan yazılar sayılmaz.
function shownOnScreen(text: string) {
  const styles = computedStyles();
  const holds = (element: Element) => element.textContent!.includes(text);
  return Array.from(document.querySelectorAll('.article-page *')).filter(
    (element) =>
      holds(element) &&
      !Array.from(element.children).some(holds) &&
      !element.closest('.visually-hidden') &&
      styles.displayed(element),
  );
}

// --- 1.1: düğmenin olduğu ve olmadığı yerler ---

test('[add-code-copy-button#1.1] each code block gets its own Kopyala button outside pre', async () => {
  await openArticle();

  const buttons = await findCopyButtons(2);

  expect(labels()).toEqual(['Kopyala', 'Kopyala']);
  for (const button of buttons) expect(button.closest('pre')).toBeNull();
  // Kodun metni değişmez.
  expect(codes().map((code) => code.textContent)).toEqual(['echo bir\n', 'echo iki\n']);
});

test('[add-code-copy-button#1.1] empty blocks and inline code get no button', async () => {
  article = {
    ...dragon,
    body: [
      'Bir `satır içi` kod.',
      '',
      fence(),
      '',
      fence('   ', '', '\t'),
      '',
      fence('dolu'),
    ].join('\n'),
  };
  const writeText = workingClipboard();
  await openArticle();

  const [button] = await findCopyButtons(1);
  await press(button);

  expect(writeText).toHaveBeenCalledWith('dolu');
});

test('[add-code-copy-button#1.1] the author gets the button on the draft article page', async () => {
  signedIn(jake);
  article = { ...dragon, body: fence('echo taslak'), draft: true };
  const writeText = workingClipboard();
  await openArticle();

  const [button] = await findCopyButtons(1);
  await press(button);

  expect(writeText).toHaveBeenCalledWith('echo taslak');
});

test('[add-code-copy-button#1.1] the shared draft page has no button although the article page has', async () => {
  await openArticle();
  await findCopyButtons(2);

  await act(async () => {
    await navigateTo('/draft/paylasim');
  });
  await waitFor(() =>
    expect(document.querySelector('.article-page .banner')?.textContent).toContain('Taslak'),
  );

  expect(codes()).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /^Kopyala$/ })).toBeNull();
});

// --- 1.2: panoya yazılan metin ve pano hatası ---

test('[add-code-copy-button#1.2] indentation, blank lines and special characters are copied as written', async () => {
  const lines = [
    'function a() {',
    '    if (x) {',
    '',
    '\treturn `<b> && "x"`;',
    '    }',
    '}',
    'y'.repeat(300),
  ];
  article = { ...dragon, body: [fence('önceki'), '', fence(...lines)].join('\n') };
  const writeText = workingClipboard();
  await openArticle();

  await press((await findCopyButtons(2))[1]);

  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(lines.join('\n'));
});

test('[add-code-copy-button#1.6] indented blocks and blocks in lists and quotes copy only their code', async () => {
  article = {
    ...dragon,
    body: [
      'Paragraf.',
      '',
      '    dört boşluk',
      '      fazlası',
      '',
      'Ara.',
      '',
      '- madde:',
      '',
      '  ```',
      '  liste kodu',
      '    girintili',
      '  ```',
      '',
      '> ```',
      '> alıntı kodu',
      '>   iki boşluk',
      '> ```',
    ].join('\n'),
  };
  const writeText = workingClipboard();
  await openArticle();

  for (const button of await findCopyButtons(3)) await press(button);

  expect(writeText.mock.calls.map(([text]) => text)).toEqual([
    'dört boşluk\n  fazlası',
    'liste kodu\n  girintili',
    'alıntı kodu\n  iki boşluk',
  ]);
});

test.each([
  ['there is no Clipboard API', () => setClipboard(undefined)],
  [
    'writing is rejected',
    () =>
      setClipboard({
        writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      }),
  ],
])('[add-code-copy-button#1.2] the block code is selected when %s', async (_case, arrange) => {
  arrange();
  article = { ...dragon, body: [fence('ilk'), '', fence('if x:', '', '    y()')].join('\n') };
  await openArticle();

  await press((await findCopyButtons(2))[1]);

  await waitFor(() => expect(shownOnScreen('Kopyalanamadı')).not.toEqual([]));
  expect(window.getSelection()!.toString().replace(/\n$/, '')).toBe('if x:\n\n    y()');
  expect(document.querySelector('.article-page')!.textContent).not.toContain('Kopyalandı');
});

// --- 1.3: geri bildirim ---

test('[add-code-copy-button#1.3] only the pressed button says Kopyalandı, for 2 seconds', async () => {
  workingClipboard();
  await openArticle();
  const [first] = await findCopyButtons(2);
  vi.useFakeTimers();

  await press(first);
  await advance(0);

  expect(labels()).toEqual(['Kopyalandı', 'Kopyala']);
  await advance(1500);
  expect(labels()).toEqual(['Kopyalandı', 'Kopyala']);
  await advance(600);
  expect(labels()).toEqual(['Kopyala', 'Kopyala']);
});

test('[add-code-copy-button#1.3] pressing again copies again and restarts the time', async () => {
  const writeText = workingClipboard();
  await openArticle();
  await findCopyButtons(2);
  vi.useFakeTimers();

  await press(copyButtons()[0]);
  await advance(1500);
  await press(copyButtons()[0]);
  await advance(1500);

  expect(writeText).toHaveBeenCalledTimes(2);
  expect(labels()).toEqual(['Kopyalandı', 'Kopyala']);
  await advance(600);
  expect(labels()).toEqual(['Kopyala', 'Kopyala']);
});

test('[add-code-copy-button#1.3] the copy is announced in a status region and focus stays', async () => {
  workingClipboard();
  signedIn();
  article = { ...dragon, body: ['## Başlık', '', 'Saklı cümle.', '', fence('kod')].join('\n') };
  highlights = [{ id: 1, text: 'Saklı cümle.', occurrence: 0 }];
  await openArticle();
  const [button] = await findCopyButtons(1);
  await waitFor(() => expect(content().querySelector('mark.highlight')).not.toBeNull());
  button.focus();

  await press(button);

  await waitFor(() =>
    expect(
      screen.queryAllByRole('status').some((region) => region.textContent?.includes('Kopyalandı')),
    ).toBe(true),
  );
  expect(document.activeElement).toBe(button);
  expect(content().querySelector('mark.highlight')?.textContent).toBe('Saklı cümle.');
  expect(
    within(content()).queryByRole('button', { name: 'Başlık bölümünün linkini kopyala' }),
  ).not.toBeNull();
});

// --- 1.4: her zeminde okunur yazı ---

test.each([
  ['white', {}],
  ['paper', { paper: 'on' }],
  ['dark', { theme: 'dark' }],
] as [string, Record<string, string>][])(
  '[add-code-copy-button#1.4] the button text is readable on the %s ground',
  async (_ground, stored) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
    workingClipboard();
    await openArticle();
    const [button] = await findCopyButtons(2);

    // Yazıyı taşıyan en içteki öğe.
    const expectReadable = (label: string) => {
      const holder =
        Array.from(button.querySelectorAll('*'))
          .reverse()
          .find((element) => element.textContent!.trim() === label) ?? button;
      const styles = computedStyles(1280);
      expect(styles.displayed(holder), label).toBe(true);
      // Yalnızca ekran okuyucuya ayrılan yazı ekranda okunmaz.
      expect(holder.closest('.visually-hidden'), label).toBeNull();
      expect(
        contrast(styles.color(holder), styles.visibleBackground(holder)),
        label,
      ).toBeGreaterThanOrEqual(4.5);
    };

    expectReadable('Kopyala');
    await press(button);
    await waitFor(() => expect(button.textContent!.trim()).toBe('Kopyalandı'));
    expectReadable('Kopyalandı');
  },
);

// --- 1.5: saklanan cümle ve yazdırma ---

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

// `root` metnindeki konumun metin düğümü ve düğüm içi karşılığı.
function point(root: Node, index: number, end: boolean): [Text, number] {
  let rest = index;
  for (const node of textNodes(root)) {
    if (rest < node.length || (end && rest === node.length)) return [node, rest];
    rest -= node.length;
  }
  throw new Error('position outside text');
}

// `from` metninin başından `to` metninin sonuna kadar seçip `Sakla`'ya basar.
async function saveSelection(from: string, to: string, root: Node = content()) {
  const start = root.textContent!.indexOf(from);
  const end = root.textContent!.indexOf(to, start) + to.length;
  const range = document.createRange();
  range.setStart(...point(root, start, false));
  range.setEnd(...point(root, end, true));
  await act(async () => {
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.pointerUp(content());
    fireEvent.mouseUp(content());
    fireEvent(document, new Event('selectionchange'));
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Sakla' }));
  await waitFor(() => expect(posted).toHaveLength(1));
  return posted[0];
}

const around = ['Önce gelen.', '', fence('const a = 1;'), '', 'Sonra gelen.'].join('\n');

test.each([
  ['before copying', undefined],
  ['after copying', 'Kopyalandı'],
  ['after a failed copy', 'Kopyalanamadı'],
])(
  '[add-code-copy-button#1.5] a sentence across a code block has no button text %s',
  async (_case, feedback) => {
    if (feedback === 'Kopyalandı') workingClipboard();
    signedIn();
    article = { ...dragon, body: around };
    await openArticle();
    const [button] = await findCopyButtons(1);
    if (feedback) {
      await press(button);
      await waitFor(() =>
        expect(document.querySelector('.article-page')!.textContent).toContain(feedback),
      );
      window.getSelection()!.removeAllRanges();
    }

    expect(await saveSelection('Önce', 'Sonra gelen.')).toEqual({
      highlight: { text: 'Önce gelen. const a = 1; Sonra gelen.', occurrence: 0 },
    });
  },
);

test('[add-code-copy-button#1.5] button text is not counted as an earlier occurrence', async () => {
  signedIn();
  article = { ...dragon, body: [fence('kod'), '', 'Kopyala ve yapıştır.'].join('\n') };
  await openArticle();
  await findCopyButtons(1);

  expect(await saveSelection('Kopyala', 'Kopyala', content().querySelector('p')!)).toEqual({
    highlight: { text: 'Kopyala', occurrence: 0 },
  });
});

test('[add-code-copy-button#1.5] a saved sentence across a code block is marked without the button', async () => {
  signedIn();
  article = { ...dragon, body: around };
  highlights = [{ id: 1, text: 'Önce gelen. const a = 1; Sonra gelen.', occurrence: 0 }];
  await openArticle();
  const [button] = await findCopyButtons(1);

  await waitFor(() =>
    expect(
      Array.from(content().querySelectorAll('mark.highlight'), (mark) => mark.textContent)
        .join('')
        .replace(/\s+/g, ''),
    ).toBe('Öncegelen.consta=1;Sonragelen.'),
  );
  expect(button.querySelector('mark')).toBeNull();
  expect(button.closest('mark')).toBeNull();
});

test.each([
  ['Kopyalandı', () => void workingClipboard()],
  ['Kopyalanamadı', () => setClipboard(undefined)],
])(
  '[add-code-copy-button#1.5] neither the button nor %s is printed',
  async (feedback, arrange) => {
    arrange();
    await openArticle();
    const buttons = await findCopyButtons(2);

    await press(buttons[0]);
    await waitFor(() =>
      expect(document.querySelector('.article-page')!.textContent).toContain(feedback),
    );

    // A4 kâğıdın CSS px genişliği.
    const print = computedStyles(794, 'print');
    for (const button of copyButtons()) expect(print.displayed(button)).toBe(false);
    // Yalnızca ekran okuyucuya ayrılan yazılar kâğıtta zaten görünmez.
    const shown = textNodes(document.querySelector('.article-page')!)
      .filter((node) => node.data.includes(feedback))
      .map((node) => node.parentElement!)
      .filter((element) => !element.closest('.visually-hidden') && print.displayed(element));
    expect(shown).toEqual([]);
    for (const code of codes()) expect(print.displayed(code)).toBe(true);
  },
);
