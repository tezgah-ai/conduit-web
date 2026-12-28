// add-comment-formatting unit test'leri. Gösterim <CommentText source="..." /> üzerinden; sayfadaki
// davranış ise <App /> (router içinde), fetch, localStorage ve public/styles.css (./styles-cascade)
// ile doğrulanır.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CommentText } from '../src/CommentText';
import { styleOf } from './styles-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const article = {
  slug: 'bicimli-yorumlar',
  title: 'Biçimli yorumlar',
  description: 'Açıklama',
  body: 'Gövde',
  tagList: [],
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const comment = (id: number, body: string, parentId: number | null = null) => ({
  id,
  body,
  createdAt: `2026-12-28T11:00:${String(id).padStart(2, '0')}.000Z`,
  updatedAt: `2026-12-28T11:00:${String(id).padStart(2, '0')}.000Z`,
  editedAt: null as string | null,
  hidden: false,
  parentId,
  author: { username: 'jake', bio: null, image: null, following: false },
});

const commentsPath = `/api/articles/${article.slug}/comments`;

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let comments: ReturnType<typeof comment>[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  const sent = () => JSON.parse(String(init?.body)).comment.body as string;
  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/user') return json(200, { user: jake });
  if (route === `GET /api/articles/${article.slug}`) return json(200, { article });
  if (route === `GET ${commentsPath}`) return json(200, { comments });
  if (route === `POST ${commentsPath}`) {
    const created = comment(50, sent());
    comments = [created, ...comments];
    return json(201, { comment: created });
  }
  const edited = comments.find((item) => route === `PUT ${commentsPath}/${item.id}`);
  if (edited) {
    const updated = { ...edited, body: sent(), editedAt: '2026-12-28T12:00:00.000Z' };
    comments = comments.map((item) => (item.id === edited.id ? updated : item));
    return json(200, { comment: updated });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  comments = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__xss');
  vi.unstubAllGlobals();
});

const show = (source: string) => render(<CommentText source={source} />).container;

const texts = (container: Element, selector: string) =>
  Array.from(container.querySelectorAll(selector), (element) => element.textContent);

const links = (container: Element) =>
  Array.from(container.querySelectorAll('a'), (link) => [
    link.textContent,
    link.getAttribute('href'),
  ]);

const shown = (container: Element) => container.textContent?.trim();

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${article.slug}`]}>
      <App />
    </MemoryRouter>,
  );
}

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

async function onlyCard() {
  await waitFor(() => expect(cards()).toHaveLength(1));
  return cards()[0];
}

// --- 2.1: yalnızca link, kalın ve eğik ---

test('[add-comment-formatting#2.1] both bold and both italic notations are formatted', () => {
  const container = show('**bir** __iki__ *üç* _dört_');

  expect(texts(container, 'strong')).toEqual(['bir', 'iki']);
  expect(texts(container, 'em')).toEqual(['üç', 'dört']);
  expect(shown(container)).toBe('bir iki üç dört');
});

test('[add-comment-formatting#2.1] block notations, code, strikethrough and tables stay as written', () => {
  const lines = [
    '# Başlık',
    '- madde',
    '1. sıra',
    '> alıntı',
    '~~çizik~~',
    '`kod`',
    '```',
    '    girintili',
    '| a | b |',
    '|---|---|',
  ];
  const container = show(lines.join('\n'));

  for (const line of lines) expect(container.textContent).toContain(line.trim());
  expect(
    container.querySelector('h1, h2, ul, ol, li, blockquote, del, s, code, pre, table, hr'),
  ).toBeNull();
});

test('[add-comment-formatting#2.1] an image notation shows no image, only a link', () => {
  const container = show('![kedi](https://example.com/kedi.png)');

  expect(container.querySelector('img')).toBeNull();
  expect(links(container)).toEqual([['kedi', 'https://example.com/kedi.png']]);
});

test('[add-comment-formatting#2.1] entities and angle brackets are not interpreted', () => {
  const source = '&copy; &amp; &#65; <jake@example.com>';
  const container = show(source);

  expect(shown(container)).toBe(source);
  expect(container.querySelector('a')).toBeNull();
});

test('[add-comment-formatting#2.1] lone, unclosed and escaped marks are not formatting', () => {
  const container = show(String.raw`2 * 3 * 4, **yarım, \*yıldız\*, dosya_adi_son`);

  expect(shown(container)).toBe('2 * 3 * 4, **yarım, *yıldız*, dosya_adi_son');
  expect(container.querySelector('strong, em, a')).toBeNull();
});

// --- 2.2: linkify ---

test('[add-comment-formatting#2.2] an http or https address becomes a link without the final period', () => {
  const container = show('Kaynak: https://example.com/yazi. Eski: http://example.org/a');

  expect(links(container)).toEqual([
    ['https://example.com/yazi', 'https://example.com/yazi'],
    ['http://example.org/a', 'http://example.org/a'],
  ]);
  expect(shown(container)).toBe('Kaynak: https://example.com/yazi. Eski: http://example.org/a');
});

test('[add-comment-formatting#2.2] underscores inside an address are kept', () => {
  const container = show('https://example.com/_ilk_/son_hali ve dosya_adi_son');

  expect(links(container)).toEqual([
    ['https://example.com/_ilk_/son_hali', 'https://example.com/_ilk_/son_hali'],
  ]);
  expect(shown(container)).toBe('https://example.com/_ilk_/son_hali ve dosya_adi_son');
  expect(container.querySelector('em')).toBeNull();
});

test('[add-comment-formatting#2.2] no other bare address becomes a link', () => {
  const source =
    'www.example.com example.com notlar.md jake@example.com ftp://example.com/a ' +
    '//example.com/b mailto:jake@example.com';
  const container = show(source);

  expect(shown(container)).toBe(source);
  expect(container.querySelector('a')).toBeNull();
});

test.each([
  'https://example.com/%73ayfa',
  'https://example.com/%C3%A7ay',
  'https://xn--bcher-kva.example/yol',
])('[add-comment-formatting#2.2] the link text of %s is the address as written', (address) => {
  const container = show(address);

  expect(texts(container, 'a')).toEqual([address]);
  expect(shown(container)).toBe(address);
});

// --- 2.3: adlandırılmış linkler ---

test('[add-comment-formatting#2.3] a named link shows its name and opens in the same tab', () => {
  const container = show('[belge](https://example.com/docs) burada, [yaz](mailto:a@example.com)');

  expect(links(container)).toEqual([
    ['belge', 'https://example.com/docs'],
    ['yaz', 'mailto:a@example.com'],
  ]);
  expect(shown(container)).toBe('belge burada, yaz');
  for (const link of container.querySelectorAll('a')) {
    expect(link.getAttribute('target') ?? '_self').toBe('_self');
  }
});

test.each([
  'javascript:window.__xss=1',
  'JaVaScRiPt:window.__xss=1',
  'javascript&#58;window.__xss=1',
  'data:text/html,x',
  'vbscript:x',
  'file:///etc/passwd',
  'ftp://example.com/a',
])('[add-comment-formatting#2.3] a link to %s leaves only its text', (address) => {
  const container = show(`önce [tıkla](${address}) sonra`);

  expect(shown(container)).toBe('önce tıkla sonra');
  expect(container.querySelector('a')).toBeNull();
});

// --- 2.4: yorum ve cevap kartı ---

test('[add-comment-formatting#2.4] comment and reply cards show the formatted text in .card-text', async () => {
  comments = [
    comment(2, '**evet** https://example.com/a', 1),
    comment(1, '*soru*\n\n[belge](https://example.com/docs)'),
  ];
  await openArticle();
  await waitFor(() => expect(cards()).toHaveLength(2));
  const [top, reply] = cards();

  expect(texts(top, '.card-block .card-text em')).toEqual(['soru']);
  expect(links(top.querySelector('.card-text')!)).toEqual([
    ['belge', 'https://example.com/docs'],
  ]);
  expect(reply.matches('.comment-reply')).toBe(true);
  expect(texts(reply, '.card-block .card-text strong')).toEqual(['evet']);
  expect(links(reply.querySelector('.card-text')!)).toEqual([
    ['https://example.com/a', 'https://example.com/a'],
  ]);
  // Satır içi çıktı: metin alanında paragraf içinde paragraf oluşmaz.
  expect(document.querySelector('.card-text p')).toBeNull();
});

test('[add-comment-formatting#2.4] a posted comment is formatted without reloading', async () => {
  localStorage.setItem('jwtToken', jake.token);
  await openArticle();
  const field = await screen.findByPlaceholderText('Yorum yazın...');

  fireEvent.change(field, { target: { value: '**bir** _iki_' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));

  const card = await onlyCard();
  expect(texts(card, '.card-text strong')).toEqual(['bir']);
  expect(texts(card, '.card-text em')).toEqual(['iki']);
  expect(comments[0].body).toBe('**bir** _iki_');
});

test('[add-comment-formatting#2.4] the editor keeps the written text and the saved text is formatted', async () => {
  localStorage.setItem('jwtToken', jake.token);
  comments = [comment(1, '**eski**')];
  await openArticle();
  const card = await onlyCard();
  await waitFor(() =>
    expect(within(card).queryByRole('button', { name: 'Düzenle' })).not.toBeNull(),
  );
  expect(texts(card, '.card-text strong')).toEqual(['eski']);

  fireEvent.click(within(card).getByRole('button', { name: 'Düzenle' }));
  const field = card.querySelector('textarea')!;
  expect(field.value).toBe('**eski**');

  fireEvent.change(field, { target: { value: '*yeni*' } });
  fireEvent.click(within(card).getByRole('button', { name: 'Kaydet' }));

  await waitFor(() => expect(texts(cards()[0], '.card-text em')).toEqual(['yeni']));
});

// --- 2.5: taşma ---

test('[add-comment-formatting#2.5] a long link and a long word wrap inside the comment card', async () => {
  const address = `https://example.com/${'a'.repeat(300)}`;
  comments = [comment(1, `${address} **${'b'.repeat(300)}**`)];
  await openArticle();
  const card = await onlyCard();

  await waitFor(() => expect(card.querySelector('.card-text a')).not.toBeNull());
  for (const element of [card.querySelector('a[href^="https:"]')!, card.querySelector('strong')!]) {
    const style = (property: string) => styleOf(element, property, { width: 360 }) ?? '';
    expect(
      /^(anywhere|break-word)$/.test(style('overflow-wrap')) ||
        /^(break-all|break-word)$/.test(style('word-break')),
      element.tagName,
    ).toBe(true);
    expect(style('white-space'), element.tagName).not.toMatch(/^(nowrap|pre)$/);
  }
});

// --- 2.6: ham HTML ve uzun yorum ---

test('[add-comment-formatting#2.6] raw HTML stays plain text, also inside formatting', () => {
  const source = '<img src="x" onerror="window.__xss = 1"> <a href="javascript:x">a</a>';
  const container = show(`**${source}**`);

  expect(texts(container, 'strong')).toEqual([source]);
  expect(container.querySelector('img, a')).toBeNull();
  expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
});

const LIMIT_MS = 10_000;

test.each([
  ['repeated ** marks', '**'.repeat(20_000)],
  ['unclosed bold words', '**a '.repeat(10_000)],
  ['half links', '[yarım]('.repeat(5_000)],
  ['half links with addresses', '**[yarım](https://example.com/ '.repeat(2_000)],
])(
  '[add-comment-formatting#2.6] a comment with %s is rendered quickly',
  (_name, source) => {
    const start = performance.now();
    const container = show(source);

    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
    expect(container.textContent).not.toBe('');
  },
  // Süre aşımı test timeout'una değil, süre assertion'ına takılsın.
  120_000,
);
