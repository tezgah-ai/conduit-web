// add-draft-share-link unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage, navigator.clipboard ve public/styles.css üzerinden erişir.
//
// Coder için sözleşme: `/draft/:token` sayfasının modülü `src/DraftPage.tsx`'tir.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const author = { username: 'jake', bio: null, image: null, following: false };

const story = {
  slug: 'unfinished-story',
  title: 'Unfinished story',
  description: 'Henüz bitmedi',
  body: '## Hazırlık\n\nEjderha eğitmek sabır ister.\n\n### Alt adım\n\nSon paragraf.',
  tagList: ['dragons', 'egitim'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  readLater: false,
  pinned: false,
  draft: true,
  publishAt: null as string | null,
  commentsClosed: false,
  readingProgress: 0,
  series: null,
  author,
};

type Story = typeof story;

// `GET /api/draft-links/:token` cevabındaki makale.
const shared = (article: Story) => ({
  slug: article.slug,
  title: article.title,
  description: article.description,
  body: article.body,
  tagList: article.tagList,
  draft: article.draft,
  createdAt: article.createdAt,
  updatedAt: article.updatedAt,
  author: { username: article.author.username, image: article.author.image },
});

const TOKEN = 'q7Zr-2mX_pL9vKc4TnB8sW';
const SHARE = `/api/articles/${story.slug}/share-link`;
const READ = `/api/draft-links/${TOKEN}`;

type ApiCall = { method: string; path: string; headers: Headers };
type Handler = () => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let navigateTo: (to: string | number) => unknown;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.doUnmock('../src/DraftPage');
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(...entries: string[]) {
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    const { pathname } = useLocation();
    navigateTo = useNavigate() as (to: string | number) => unknown;
    return <output data-testid="location">{pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const goTo = (to: string | number) =>
  act(async () => {
    await navigateTo(to);
  });

// Bekleyen istek cevaplarının sayfaya işlenmesi için.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const pageText = () => document.body.textContent ?? '';

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (item) => item.textContent?.trim())
    .filter(Boolean);

const robots = () =>
  Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="robots"]'), (meta) =>
    meta.content.toLowerCase(),
  ).join(', ');

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function find(name: string) {
  await waitFor(() => expect(button(name), name).not.toBeNull());
  return button(name)!;
}

const createButton = () => button('Paylaşım Linki Oluştur');
const linkField = () =>
  screen.queryByRole<HTMLInputElement>('textbox', { name: 'Paylaşım linki' });

async function findLinkField() {
  await waitFor(() => expect(linkField()).not.toBeNull());
  return linkField()!;
}

const linkFor = (token: string) => `${window.location.origin}/draft/${token}`;

function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
}

// Yazar oturumu ve makale sayfasının istekleri; `token` linkin o anki değeridir.
function asAuthor(token: string | null, changes: Partial<Story> = {}) {
  const article = { ...story, ...changes };
  let current = token;
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
  on(`GET /api/articles/${article.slug}`, () => json(200, { article }));
  on(`GET /api/articles/${article.slug}/comments`, () => json(200, { comments: [] }));
  on(`GET ${SHARE}`, () =>
    json(200, { shareLink: current === null ? null : { token: current } }),
  );
  on(`POST ${SHARE}`, () => {
    current = TOKEN;
    return json(200, { shareLink: { token: TOKEN } });
  });
  on(`DELETE ${SHARE}`, () => {
    current = null;
    return noContent();
  });
}

async function openOwnArticle(title = story.title) {
  await openApp(`/article/${story.slug}`);
  await waitFor(() => expect(document.querySelector('.article-page h1')?.textContent).toBe(title));
}

function withSharedDraft(changes: Partial<Story> = {}) {
  const article = { ...story, ...changes };
  on(`GET ${READ}`, () => json(200, { article: shared(article) }));
}

async function openSharedDraft(title = story.title) {
  await openApp(`/draft/${TOKEN}`);
  await waitFor(() => expect(screen.queryByRole('heading', { name: title })).not.toBeNull());
}

// --- 2.1: paylaşım linki istekleri ---

test('[add-draft-share-link#2.1] the share link is read, created and deleted with the session token', async () => {
  asAuthor(null);
  await openOwnArticle();

  fireEvent.click(await find('Paylaşım Linki Oluştur'));
  fireEvent.click(await find('Paylaşım Linkini İptal Et'));
  await find('Paylaşım Linki Oluştur');

  for (const route of [`GET ${SHARE}`, `POST ${SHARE}`, `DELETE ${SHARE}`]) {
    expect(callsTo(route).length, route).toBeGreaterThan(0);
    expect(callsTo(route).at(-1)!.headers.get('Authorization'), route).toBe(`Token ${jake.token}`);
  }
  expect(callsTo(`POST ${SHARE}`)).toHaveLength(1);
  expect(callsTo(`DELETE ${SHARE}`)).toHaveLength(1);
});

test('[add-draft-share-link#2.1] the shared page reads the draft by its token', async () => {
  withSharedDraft();

  await openSharedDraft();

  expect(callsTo(`GET ${READ}`).length).toBeGreaterThan(0);
});

// --- 2.2: yazarın taslak sayfası ---

test('[add-draft-share-link#2.2] a draft without a link offers to create one and then shows it', async () => {
  asAuthor(null);
  await openOwnArticle();
  const create = await find('Paylaşım Linki Oluştur');
  expect(linkField()).toBeNull();

  fireEvent.click(create);

  const field = await findLinkField();
  expect(field.value).toBe(linkFor(TOKEN));
  expect(field.readOnly).toBe(true);
  expect(createButton()).toBeNull();
  expect(button('Paylaşım Linkini Kopyala')).not.toBeNull();
  expect(button('Paylaşım Linkini İptal Et')).not.toBeNull();
});

test('[add-draft-share-link#2.2] an existing link is shown above the body', async () => {
  asAuthor(TOKEN);
  await openOwnArticle();

  const field = await findLinkField();

  expect(field.value).toBe(linkFor(TOKEN));
  expect(createButton()).toBeNull();
  const content = document.querySelector('.article-content')!;
  expect(content.contains(field)).toBe(false);
  expect(field.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-draft-share-link#2.2] cancelling removes the link and offers a new one', async () => {
  asAuthor(TOKEN);
  await openOwnArticle();

  fireEvent.click(await find('Paylaşım Linkini İptal Et'));

  await find('Paylaşım Linki Oluştur');
  expect(linkField()).toBeNull();
  expect(button('Paylaşım Linkini Kopyala')).toBeNull();
  expect(button('Paylaşım Linkini İptal Et')).toBeNull();
});

test('[add-draft-share-link#2.2] a failed create is listed in the error messages', async () => {
  asAuthor(null);
  on(`POST ${SHARE}`, () => json(422, { errors: { draft: ['is invalid'] } }));
  await openOwnArticle();

  fireEvent.click(await find('Paylaşım Linki Oluştur'));

  await waitFor(() => expect(errorMessages().length).toBeGreaterThan(0));
  expect(linkField()).toBeNull();
});

test('[add-draft-share-link#2.2] a failed cancel is listed and the link stays', async () => {
  asAuthor(TOKEN);
  on(`DELETE ${SHARE}`, () => Promise.reject(new TypeError('Failed to fetch')));
  await openOwnArticle();

  fireEvent.click(await find('Paylaşım Linkini İptal Et'));

  await waitFor(() => expect(errorMessages().length).toBeGreaterThan(0));
  expect(linkField()?.value).toBe(linkFor(TOKEN));
});

test('[add-draft-share-link#2.2] a failed read of the link is listed in the error messages', async () => {
  asAuthor(TOKEN);
  on(`GET ${SHARE}`, () => json(500, {}));
  await openOwnArticle();

  await waitFor(() => expect(errorMessages().length).toBeGreaterThan(0));
});

test('[add-draft-share-link#2.2] a published article has no share link section', async () => {
  asAuthor(TOKEN, { draft: false });
  await openOwnArticle();
  await find('Diğer işlemler');
  await settle();

  expect(createButton()).toBeNull();
  expect(linkField()).toBeNull();
  expect(button('Paylaşım Linkini Kopyala')).toBeNull();
  expect(button('Paylaşım Linkini İptal Et')).toBeNull();
});

test('[add-draft-share-link#2.2] the share link section is not printed', async () => {
  asAuthor(TOKEN);
  await openOwnArticle();
  const field = await findLinkField();
  const parts = [
    field,
    button('Paylaşım Linkini Kopyala')!,
    button('Paylaşım Linkini İptal Et')!,
  ];

  const screenStyles = computedStyles(794);
  const print = computedStyles(794, 'print');

  for (const part of parts) {
    expect(screenStyles.displayed(part), part.outerHTML).toBe(true);
    expect(print.displayed(part), part.outerHTML).toBe(false);
  }
  expect(print.displayed(document.querySelector('.article-content p')!)).toBe(true);
});

// --- 2.3: kopyalama ---

test('[add-draft-share-link#2.3] copying writes the link and shows a short notice', async () => {
  asAuthor(TOKEN);
  const writeText = vi.fn(async (_text: string) => {});
  setClipboard({ writeText });
  await openOwnArticle();
  const copy = await find('Paylaşım Linkini Kopyala');
  expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);

  vi.useFakeTimers();
  fireEvent.click(copy);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(writeText).toHaveBeenCalledWith(linkFor(TOKEN));
  expect(screen.queryAllByText('Link Kopyalandı').length).toBeGreaterThan(0);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);
});

test.each([
  ['there is no Clipboard API', undefined],
  [
    'writing is rejected',
    { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
  ],
])(
  '[add-draft-share-link#2.3] the field stays selectable when %s',
  async (_case, clipboard) => {
    asAuthor(TOKEN);
    setClipboard(clipboard);
    await openOwnArticle();

    fireEvent.click(await find('Paylaşım Linkini Kopyala'));
    await settle();

    const field = linkField()!;
    expect(field.value).toBe(linkFor(TOKEN));
    expect(field.readOnly).toBe(true);
    expect(field.disabled).toBe(false);
    expect(screen.queryAllByText('Link Kopyalandı')).toHaveLength(0);
  },
);

// --- 2.4: paylaşılan taslak sayfası ---

test('[add-draft-share-link#2.4] a visitor reads the draft without cover or reader tools', async () => {
  withSharedDraft();

  await openSharedDraft();

  expect(pageText()).toContain(story.description);
  expect(pageText()).toContain('jake');
  for (const tag of story.tagList) expect(screen.queryByText(tag), tag).not.toBeNull();
  expect(screen.queryByText('Taslak')).not.toBeNull();
  expect(screen.queryByRole('heading', { name: 'Hazırlık' })).not.toBeNull();
  expect(pageText()).toContain('Son paragraf.');
  await settle();

  expect(document.querySelector('.cover')).toBeNull();
  expect(document.querySelector('.reading-line')).toBeNull();
  expect(pageText()).not.toContain('İçindekiler');
  expect(document.querySelector('textarea[placeholder="Yorum yazın..."]')).toBeNull();
  expect(screen.queryByRole('button', { name: /Favorilere Ekle/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Takip et/ })).toBeNull();
  expect(button('Okuma ayarları')).toBeNull();
  expect(createButton()).toBeNull();
  // Linkle okuma okuma sayısı, ilerleme ya da yorum istemez.
  expect(calls.filter((call) => /\/(reads|progress|comments)$/.test(call.path))).toEqual([]);
});

test('[add-draft-share-link#2.4] the body is rendered and styled like on the article page', async () => {
  const body = [
    '## Hazırlık',
    'Ejderha eğitmek sabır ister.',
    '<b>ham html</b> ve [tehlikeli](javascript:alert(1))',
    '| a | b |\n| - | - |\n| 1 | 2 |',
  ].join('\n\n');
  const rendered = () => {
    const paragraph = screen.getByText('Ejderha eğitmek sabır ister.');
    const heading = screen.getByRole('heading', { name: 'Hazırlık' });
    const styles = computedStyles(1024);
    return {
      html: paragraph.parentElement!.innerHTML,
      styles: [paragraph, heading].map((element) => [
        styles.fontFamily(element),
        styles.fontSize(element),
        styles.lineHeight(element),
      ]),
    };
  };
  asAuthor(null, { body });
  await openOwnArticle();
  const onArticlePage = rendered();

  cleanup();
  localStorage.clear();
  withSharedDraft({ body });
  await openSharedDraft();

  expect(rendered()).toEqual(onArticlePage);
});

test('[add-draft-share-link#2.4] the code of the shared page is loaded only when it is opened', async () => {
  const loaded: string[] = [];
  vi.doMock('../src/DraftPage', async (importOriginal) => {
    loaded.push('DraftPage');
    return await importOriginal<Record<string, unknown>>();
  });
  withSharedDraft();
  await openApp('/');
  await settle();
  expect(loaded).toEqual([]);

  await goTo(`/draft/${TOKEN}`);

  await waitFor(() => expect(screen.queryByRole('heading', { name: story.title })).not.toBeNull());
  expect(loaded).toEqual(['DraftPage']);
});

// --- 2.5: robots etiketi ---

test('[add-draft-share-link#2.5] the robots tag is added on the shared page and removed on leaving', async () => {
  withSharedDraft();
  await openSharedDraft();

  await waitFor(() => expect(robots()).toContain('noindex'));
  expect(robots()).toContain('nofollow');

  await goTo('/');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(robots()).not.toContain('noindex'));
});

// --- 2.6: yayımlanmış, bulunamayan ve okunamayan link ---

test('[add-draft-share-link#2.6] a published article replaces the shared address', async () => {
  const published = { ...story, draft: false };
  withSharedDraft({ draft: false });
  on(`GET /api/articles/${story.slug}`, () => json(200, { article: published }));
  on(`GET /api/articles/${story.slug}/comments`, () => json(200, { comments: [] }));

  await openApp('/', `/draft/${TOKEN}`);

  await waitFor(() => expect(address()).toBe(`/article/${story.slug}`));
  await waitFor(() =>
    expect(document.querySelector('.article-content')?.textContent).toContain('Son paragraf.'),
  );
  expect(robots()).not.toContain('noindex');

  // Geçmişe kayıt eklenmediği için geri gidince paylaşım adresine dönülmez.
  await goTo(-1);
  await waitFor(() => expect(address()).toBe('/'));
});

test('[add-draft-share-link#2.6] an unknown link shows the not found page', async () => {
  on(`GET ${READ}`, () => json(404, { errors: { shareLink: ['not found'] } }));

  await openApp(`/draft/${TOKEN}`);

  await waitFor(() => expect(callsTo(`GET ${READ}`).length).toBeGreaterThan(0));
  await waitFor(() =>
    expect(document.querySelector('.not-found-page')?.textContent).toContain('Sayfa bulunamadı'),
  );
  expect(address()).toBe(`/draft/${TOKEN}`);
});

test.each([
  ['the server fails', () => json(500, {})],
  ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
])('[add-draft-share-link#2.6] an error message is shown when %s', async (_case, respond) => {
  on(`GET ${READ}`, respond);

  await openApp(`/draft/${TOKEN}`);

  await waitFor(() => expect(pageText()).toContain('İstek tamamlanamadı'));
  expect(document.querySelector('.not-found-page')).toBeNull();
});

// --- 2.7: koyu tema ve 360 piksel ---

function useDarkTheme() {
  localStorage.setItem('theme', 'dark');
  document.documentElement.setAttribute('data-theme', 'dark');
}

function expectReadable(elements: Element[]) {
  const styles = computedStyles(360);
  for (const element of elements) {
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      element.outerHTML,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

// Sayfanın kendi öğelerinden hiçbiri 360 pikselden geniş sabit ölçü istemez.
function expectNoWideElements() {
  const styles = computedStyles(360);
  for (const element of document.body.querySelectorAll('*')) {
    if (element.closest('.navbar, footer')) continue;
    for (const property of ['width', 'min-width'] as const) {
      expect(styles.fixedWidth(element, property), element.outerHTML).toBeLessThanOrEqual(360);
    }
  }
}

test('[add-draft-share-link#2.7] the share link section is readable in the dark theme and fits 360 px', async () => {
  useDarkTheme();
  asAuthor(TOKEN);
  await openOwnArticle();
  const field = await findLinkField();

  expectReadable([
    field,
    button('Paylaşım Linkini Kopyala')!,
    button('Paylaşım Linkini İptal Et')!,
  ]);
  expectNoWideElements();
});

test('[add-draft-share-link#2.7] the shared page is readable in the dark theme', async () => {
  useDarkTheme();
  withSharedDraft();
  await openSharedDraft();

  expectReadable([
    screen.getByRole('heading', { name: story.title }),
    screen.getByText(story.description),
    screen.getByText('Taslak'),
    screen.getByText('dragons'),
    screen.getByRole('heading', { name: 'Hazırlık' }),
    screen.getByText('Son paragraf.'),
  ]);
});

test('[add-draft-share-link#2.7] long words and code on the shared page fit 360 px', async () => {
  const title = 'a'.repeat(100);
  const word = 'b'.repeat(300);
  const code = 'c'.repeat(300);
  withSharedDraft({
    title,
    description: word,
    tagList: ['d'.repeat(100)],
    body: `${word}x\n\n\`\`\`\n${code}\n\`\`\``,
  });
  await openSharedDraft(title);

  const styles = computedStyles(360);
  const wraps = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, 'overflow-wrap') ?? styles.value(node, 'word-break');
      if (value !== undefined) return /anywhere|break-word|break-all/.test(value);
    }
    return false;
  };
  for (const element of [
    screen.getByRole('heading', { name: title }),
    screen.getByText(word),
    screen.getByText(`${word}x`),
    screen.getByText('d'.repeat(100)),
  ]) {
    expect(wraps(element), element.outerHTML).toBe(true);
    expect(styles.value(element, 'white-space') ?? 'normal').not.toMatch(/^(nowrap|pre)$/);
  }
  const block = document.querySelector('pre')!;
  expect(
    /auto|scroll/.test(styles.value(block, 'overflow-x') ?? styles.value(block, 'overflow') ?? '') ||
      /pre-wrap|break-spaces/.test(styles.value(block, 'white-space') ?? ''),
  ).toBe(true);
  expectNoWideElements();
});
