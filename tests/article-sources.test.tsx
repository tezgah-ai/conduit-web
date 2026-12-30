// add-article-sources unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden; API ve kopya için mevcut `src/api` ve `src/editorDrafts` modüllerine
// erişir.
//
// Coder için sözleşme:
//   - `article.sources`: { name: string; url: string }[]; `ArticleInput` içinde `sources` alanı.
//     Yeni makalede satır yoksa alan gönderilmeyebilir; düzenlemede bütün satırlar silinince `[]` gider.
//   - `EditorDraft.sources?: { name: string; url: string }[]`. Alanı olmayan kopya eski kopyadır.
//   - Editör satırlarının alanları `Kaynak adı` ve `Kaynak adresi` adlı metin kutularıdır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

type Source = { name: string; url: string };

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const jake = {
  username: 'jake',
  email: 'jake@example.com',
  bio: null,
  image: null,
  token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: '1', exp: 4102444800 })}.imza`,
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
};

const CREATED = '2026-12-25T10:00:00.000Z';

const A: Source = { name: 'Vikipedi', url: 'https://tr.wikipedia.org/wiki/Ejderha' };
const B: Source = { name: 'Ejderha Atlası', url: 'http://example.com/atlas?sayfa=2' };
const C: Source = { name: 'Arşiv', url: 'https://example.org/arsiv' };

const dragon = {
  slug: 'ejderha',
  title: 'Ejderha nasıl eğitilir',
  description: 'Hiç merak ettiniz mi?',
  body: 'Kayıtlı gövde',
  tagList: ['ejderha'],
  series: null as string | null,
  createdAt: CREATED,
  updatedAt: CREATED,
  draft: false,
  publishAt: null as string | null,
  favorited: false,
  favoritesCount: 0,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  sources: [] as Source[],
  author: { username: 'jake', bio: null, image: null, following: false },
};

const dragonValues = {
  title: dragon.title,
  description: dragon.description,
  body: dragon.body,
  tagList: dragon.tagList,
  series: '',
  publishAt: '',
};

const LINK_TOKEN = 'q7Zr-2mX_pL9vKc4TnB8sW';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (body: any) => Response | Promise<Response>;

let routes: Record<string, Handler>;
let sent: { route: string; article: any }[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  if (route === 'GET /api/user') return json(200, { user: jake });
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  if (body?.article) sent.push({ route, article: body.article });
  return routes[route]?.(body) ?? json(404, { errors: { article: ['not found'] } });
}

// Kaydedilen makale, sonraki okumada da aynı kaynaklarla döner.
const saved =
  (status: number): Handler =>
  (body) => {
    const article = { ...dragon, ...body.article };
    routes[`GET /api/articles/${dragon.slug}`] = () => json(200, { article });
    return json(status, { article });
  };

function serveArticle(overrides: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...overrides };
  routes[`GET /api/articles/${article.slug}`] = () => json(200, { article });
  routes[`GET /api/articles/${article.slug}/comments`] = () => json(200, { comments: [] });
}

beforeEach(() => {
  sent = [];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user/series': () => json(200, { series: [] }),
    'POST /api/articles': saved(201),
    [`PUT /api/articles/${dragon.slug}`]: saved(200),
  };
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  cleanup();
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  const Probe = () => <output data-testid="location">{useLocation().pathname}</output>;
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

async function openEditor(path = '/editor') {
  await openApp(path);
  await waitFor(() => expect(document.querySelector('input[name="title"]')).not.toBeNull());
  await act(async () => {});
}

const openExisting = (sources: Source[]) => {
  serveArticle({ sources });
  return openEditor(`/editor/${dragon.slug}`);
};

const drafts = () => import('../src/editorDrafts');

const address = () => screen.getByTestId('location').textContent;

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const buttons = (name: string) => screen.queryAllByRole<HTMLButtonElement>('button', { name });
const click = (name: string, row = 0) => {
  expect(buttons(name)[row], `${row + 1}. "${name}"`).toBeDefined();
  fireEvent.click(buttons(name)[row]);
};

const nameFields = () =>
  screen.queryAllByRole<HTMLInputElement>('textbox', { name: 'Kaynak adı' });
const urlFields = () =>
  screen.queryAllByRole<HTMLInputElement>('textbox', { name: 'Kaynak adresi' });

// Editördeki satırlar, ekrandaki sırayla.
const rows = (): Source[] => {
  const urls = urlFields();
  return nameFields().map((input, index) => ({ name: input.value, url: urls[index].value }));
};

function fillRow(row: number, source: Partial<Source>) {
  if (source.name !== undefined) {
    fireEvent.change(nameFields()[row], { target: { value: source.name } });
  }
  if (source.url !== undefined) {
    fireEvent.change(urlFields()[row], { target: { value: source.url } });
  }
}

function addRow(source: Partial<Source> = {}) {
  click('Kaynak ekle');
  fillRow(nameFields().length - 1, source);
}

async function publish() {
  const before = sent.length;
  fireEvent.click(button('Makaleyi Yayımla'));
  await waitFor(() => expect(sent).toHaveLength(before + 1));
  return sent[before].article;
}

// ---------------------------------------------------------------------------------------------
// 2.1: editör satırları
// ---------------------------------------------------------------------------------------------

test('[add-article-sources#2.1] added rows are sent in the entered order', async () => {
  await openEditor();
  expect(rows()).toEqual([]);

  addRow(A);
  addRow(B);
  expect(rows()).toEqual([A, B]);
  expect(buttons('Yukarı taşı')).toHaveLength(2);
  expect(buttons('Aşağı taşı')).toHaveLength(2);
  expect(buttons('Kaynağı sil')).toHaveLength(2);
  // Satır butonları formu göndermez.
  expect(sent).toEqual([]);

  expect((await publish()).sources).toEqual([A, B]);
});

test('[add-article-sources#2.1] rows move up and down; the outer directions are disabled', async () => {
  await openExisting([A, B, C]);
  expect(rows()).toEqual([A, B, C]);
  expect(buttons('Yukarı taşı').map((item) => item.disabled)).toEqual([true, false, false]);
  expect(buttons('Aşağı taşı').map((item) => item.disabled)).toEqual([false, false, true]);

  click('Yukarı taşı', 2);
  expect(rows()).toEqual([A, C, B]);
  click('Aşağı taşı', 0);
  expect(rows()).toEqual([C, A, B]);
  expect(buttons('Yukarı taşı').map((item) => item.disabled)).toEqual([true, false, false]);
  expect(buttons('Aşağı taşı').map((item) => item.disabled)).toEqual([false, false, true]);

  expect((await publish()).sources).toEqual([C, A, B]);
});

test('[add-article-sources#2.1] deleting removes that row only', async () => {
  await openExisting([A, B, C]);

  click('Kaynağı sil', 1);
  expect(rows()).toEqual([A, C]);

  expect((await publish()).sources).toEqual([A, C]);
});

test('[add-article-sources#2.1] deleting every row of an article sends an empty list', async () => {
  await openExisting([A]);

  click('Kaynağı sil');
  expect(rows()).toEqual([]);

  expect((await publish()).sources).toEqual([]);
});

test('[add-article-sources#2.1] there can be at most ten rows', async () => {
  await openEditor();
  for (let index = 0; index < 9; index++) addRow();
  expect(button('Kaynak ekle').disabled).toBe(false);

  addRow();
  expect(nameFields()).toHaveLength(10);
  expect(urlFields()).toHaveLength(10);
  expect(button('Kaynak ekle').disabled).toBe(true);

  click('Kaynağı sil', 9);
  expect(button('Kaynak ekle').disabled).toBe(false);
});

test('[add-article-sources#2.1] a fully empty row is not sent, a half filled one is', async () => {
  await openEditor();
  addRow();
  addRow(A);
  addRow({ name: 'Yalnız ad' });

  const { sources } = await publish();

  expect(sources).toHaveLength(2);
  expect(sources[0]).toEqual(A);
  expect(sources[1].name).toBe('Yalnız ad');
  expect(sources[1].url ?? '').toBe('');
});

test('[add-article-sources#2.1] a rejected save keeps the rows and shows a Turkish error', async () => {
  routes['POST /api/articles'] = () =>
    json(422, { errors: { sourceUrl: ["can't be blank"] } });
  await openEditor();
  addRow({ name: 'Yalnız ad' });

  await publish();

  await waitFor(() =>
    expect(screen.queryByText('Kaynak adresi boş bırakılamaz')).not.toBeNull(),
  );
  expect(rows()).toEqual([{ name: 'Yalnız ad', url: '' }]);
  expect(address()).toBe('/editor');
});

// ---------------------------------------------------------------------------------------------
// 2.2: hata cümleleri
// ---------------------------------------------------------------------------------------------

async function errorsFor(field: string, message: string): Promise<string[]> {
  routes['POST /api/articles'] = () => json(422, { errors: { [field]: [message] } });
  const { createArticle } = await import('../src/api');
  const result = await createArticle(jake.token, {
    title: 'b',
    description: 'a',
    body: 'm',
    tagList: [],
    draft: false,
  });
  if (result.ok) throw new Error('istek başarılı olmamalıydı');
  return result.errors;
}

test.each([
  ['sourceName', "can't be blank", 'Kaynak adı boş bırakılamaz'],
  ['sourceName', 'is too long (maximum is 200 characters)', 'Kaynak adı en fazla 200 karakter olabilir'],
  ['sourceUrl', "can't be blank", 'Kaynak adresi boş bırakılamaz'],
  ['sourceUrl', 'is invalid', 'Kaynak adresi geçersiz'],
  [
    'sourceUrl',
    'is too long (maximum is 2000 characters)',
    'Kaynak adresi en fazla 2000 karakter olabilir',
  ],
])('[add-article-sources#2.2] %s "%s" is shown in Turkish', async (field, message, sentence) => {
  expect(await errorsFor(field, message)).toEqual([sentence]);
});

test('[add-article-sources#2.2] an invalid source list has a Turkish field name', async () => {
  const errors = await errorsFor('sources', 'is invalid');

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/^Kaynak.* geçersiz$/);
});

test('[add-article-sources#2.2] the ten source limit has its own Turkish sentence', async () => {
  const errors = await errorsFor('sources', "can't have more than 10 items");

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/kaynak/i);
  expect(errors[0]).toContain('10');
  expect(errors[0]).not.toMatch(/can't|items|İstek tamamlanamadı/);
});

// ---------------------------------------------------------------------------------------------
// 2.3: tarayıcı kopyası
// ---------------------------------------------------------------------------------------------

test('[add-article-sources#2.3] a written draft keeps its sources in order', async () => {
  const { readDraft, writeDraft } = await drafts();

  writeDraft(jake.token, undefined, { ...dragonValues, sources: [B, A] });

  expect(readDraft(jake.token)).toEqual({ ...dragonValues, sources: [B, A] });
});

test('[add-article-sources#2.3] an old draft without sources is still read', async () => {
  const { readDraft, writeDraft } = await drafts();

  writeDraft(jake.token, undefined, dragonValues);

  const draft = readDraft(jake.token);
  expect(draft).not.toBeNull();
  expect(draft).toMatchObject(dragonValues);
});

test('[add-article-sources#2.3] changing only the sources stores a draft, which restores the rows', async () => {
  const { readDraft } = await drafts();
  await openEditor();
  const half = { name: 'Yalnız ad', url: '' };

  addRow(A);
  addRow(half);
  await waitFor(() => expect(readDraft(jake.token)?.sources).toEqual([A, half]));

  await openEditor();
  await screen.findByText('Kaydedilmemiş yazın var');
  fireEvent.click(button('Geri getir'));

  await waitFor(() => expect(rows()).toEqual([A, half]));
});

test('[add-article-sources#2.3] reordering stores a draft; the original order removes it', async () => {
  const { readDraft } = await drafts();
  await openExisting([A, B]);
  expect(readDraft(jake.token, CREATED)).toBeNull();

  click('Yukarı taşı', 1);
  await waitFor(() => expect(readDraft(jake.token, CREATED)?.sources).toEqual([B, A]));

  click('Yukarı taşı', 1);
  await waitFor(() => expect(readDraft(jake.token, CREATED)).toBeNull());
});

test('[add-article-sources#2.3] restoring a draft with every source deleted leaves no rows', async () => {
  const { readDraft } = await drafts();
  await openExisting([A]);
  click('Kaynağı sil');
  await waitFor(() => expect(readDraft(jake.token, CREATED)).not.toBeNull());

  await openExisting([A]);
  await screen.findByText('Kaydedilmemiş yazın var');
  fireEvent.click(button('Geri getir'));

  await waitFor(() => expect(screen.queryByText('Kaydedilmemiş yazın var')).toBeNull());
  expect(rows()).toEqual([]);
  expect((await publish()).sources).toEqual([]);
});

test('[add-article-sources#2.3] restoring an old draft keeps the saved sources of the article', async () => {
  const { writeDraft } = await drafts();
  writeDraft(jake.token, CREATED, { ...dragonValues, body: 'Yarım kalan gövde' });
  await openExisting([A, B]);
  await screen.findByText('Kaydedilmemiş yazın var');

  fireEvent.click(button('Geri getir'));

  await waitFor(() => expect(screen.queryByText('Kaydedilmemiş yazın var')).toBeNull());
  expect(rows()).toEqual([A, B]);
  const article = await publish();
  expect(article.body).toBe('Yarım kalan gövde');
  // Gönderilmeyen alan API'de değişmez.
  expect(article.sources ?? [A, B]).toEqual([A, B]);
});

// ---------------------------------------------------------------------------------------------
// 2.4: makale sayfası
// ---------------------------------------------------------------------------------------------

const sourcesHeading = () => screen.queryByRole('heading', { name: 'Kaynaklar' });

const follows = (first: Node, second: Node) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

// `Kaynaklar` başlığından sonraki ilk numaralı liste.
async function findSourceList() {
  await waitFor(() => expect(sourcesHeading()).not.toBeNull());
  const heading = sourcesHeading()!;
  const list = Array.from(document.querySelectorAll('ol')).find((item) => follows(heading, item));
  expect(list, 'numaralı liste').toBeDefined();
  return { heading, list: list! };
}

function expectSources(list: Element, sources: Source[]) {
  const items = Array.from(list.querySelectorAll(':scope > li'));
  expect(items).toHaveLength(sources.length);
  items.forEach((item, index) => {
    const { name, url } = sources[index];
    expect(item.textContent).toContain(name);
    const link = item.querySelector('a');
    expect(link?.textContent).toBe(url);
    expect(link?.getAttribute('href')).toBe(url);
  });
}

async function openArticle(sources: Source[]) {
  serveArticle({ sources });
  routes[`GET /api/articles/${dragon.slug}/poll`] = () =>
    json(200, {
      poll: {
        question: 'Hangi ejderha?',
        options: [
          { id: 1, text: 'Kızıl', percent: 0 },
          { id: 2, text: 'Yeşil', percent: 0 },
        ],
        totalVotes: 0,
        votedOptionId: null,
      },
    });
  await openApp(`/article/${dragon.slug}`);
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
  await waitFor(() => expect(document.querySelector('.poll')).not.toBeNull());
}

test('[add-article-sources#2.4] the numbered list is below the body, before the poll and tags', async () => {
  await openArticle([B, A]);

  const { heading, list } = await findSourceList();

  expectSources(list, [B, A]);
  const styles = computedStyles();
  expect(styles.displayed(heading)).toBe(true);
  for (const item of list.querySelectorAll('li')) {
    expect(styles.displayed(item)).toBe(true);
    expect(styles.value(item, 'list-style-type') ?? styles.value(list, 'list-style-type')).not.toBe(
      'none',
    );
  }
  expect(follows(document.querySelector('.article-content')!, heading)).toBe(true);
  expect(follows(list, document.querySelector('.poll')!)).toBe(true);
  expect(follows(list, document.querySelector('.article-main .tag-list')!)).toBe(true);
});

test('[add-article-sources#2.4] an article without sources has no heading', async () => {
  await openArticle([]);

  expect(sourcesHeading()).toBeNull();
});

const LONG: Source = { name: 'a'.repeat(100), url: `https://example.com/${'b'.repeat(100)}` };

// `overflow-wrap` ve `word-break` kalıtılır.
function wraps(element: Element) {
  const styles = computedStyles(360);
  const inherited = (property: string) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    return '';
  };
  return (
    /^(anywhere|break-word)$/.test(inherited('overflow-wrap')) ||
    /^(anywhere|break-word)$/.test(inherited('word-wrap')) ||
    /^(break-all|break-word)$/.test(inherited('word-break'))
  );
}

test('[add-article-sources#2.4] a long name and address wrap at 360px', async () => {
  await openArticle([LONG]);

  const { list } = await findSourceList();

  expectSources(list, [LONG]);
  const item = list.querySelector('li')!;
  for (const element of [item, item.querySelector('a')!]) {
    expect(wraps(element)).toBe(true);
    expect(computedStyles(360).value(element, 'white-space') ?? 'normal').not.toMatch(/nowrap|^pre$/);
  }
});

test('[add-article-sources#2.4] the source list is not printed', async () => {
  await openArticle([A]);

  const { heading, list } = await findSourceList();

  const print = computedStyles(800, 'print');
  expect(print.displayed(heading)).toBe(false);
  expect(print.displayed(list)).toBe(false);
  expect(print.displayed(document.querySelector('.article-content')!)).toBe(true);
});

// ---------------------------------------------------------------------------------------------
// 2.5: önizleme ve paylaşılan taslak
// ---------------------------------------------------------------------------------------------

async function openPreview() {
  fireEvent.click(button('Önizle'));
  await waitFor(() => expect(document.querySelector('.editor-preview')).not.toBeNull());
  return document.querySelector('.editor-preview')!;
}

test('[add-article-sources#2.5] the preview lists only the filled rows, in order', async () => {
  await openEditor();
  addRow(B);
  addRow({ name: 'Yalnız ad' });
  addRow();
  addRow({ url: 'https://example.com/adsiz' });
  addRow(A);

  const preview = await openPreview();
  const { heading, list } = await findSourceList();

  expect(preview.contains(heading)).toBe(true);
  expect(preview.contains(list)).toBe(true);
  expect(computedStyles().displayed(heading)).toBe(true);
  expectSources(list, [B, A]);
  expect(follows(preview.querySelector('.article-content')!, heading)).toBe(true);
  expect(follows(list, preview.querySelector('.tag-list')!)).toBe(true);
});

test('[add-article-sources#2.5] a preview without a filled row has no heading', async () => {
  await openEditor();

  await openPreview();

  expect(sourcesHeading()).toBeNull();
});

async function openSharedDraft(sources: Source[]) {
  localStorage.clear();
  routes[`GET /api/draft-links/${LINK_TOKEN}`] = () =>
    json(200, {
      article: {
        slug: dragon.slug,
        title: dragon.title,
        description: dragon.description,
        body: dragon.body,
        tagList: dragon.tagList,
        draft: true,
        createdAt: CREATED,
        updatedAt: CREATED,
        sources,
        author: { username: 'jake', image: null },
      },
    });
  await openApp(`/draft/${LINK_TOKEN}`);
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
}

test('[add-article-sources#2.5] the shared draft page lists the sources in order', async () => {
  await openSharedDraft([B, A]);

  const { heading, list } = await findSourceList();

  expectSources(list, [B, A]);
  expect(computedStyles().displayed(heading)).toBe(true);
  expect(follows(document.querySelector('.article-content')!, heading)).toBe(true);
  expect(follows(list, document.querySelector('.article-main .tag-list')!)).toBe(true);
});

test('[add-article-sources#2.5] a shared draft without sources has no heading', async () => {
  await openSharedDraft([]);

  expect(sourcesHeading()).toBeNull();
});

// ---------------------------------------------------------------------------------------------
// 2.6: dar ekran, koyu tema ve kâğıt zemin
// ---------------------------------------------------------------------------------------------

const APPEARANCES = [
  ['dark', 'off'],
  ['light', 'on'],
];

function expectReadable(elements: Element[]) {
  const styles = computedStyles(360);
  for (const element of elements) {
    const label = element.getAttribute('aria-label') ?? element.textContent ?? '';
    expect(styles.displayed(element), label).toBe(true);
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      label,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

function appearance(theme: string, paper: string) {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-paper', paper);
}

test.each(APPEARANCES)(
  '[add-article-sources#2.6] the editor buttons are readable at 360px (theme %s, paper %s)',
  async (theme, paper) => {
    await openEditor();
    addRow(A);
    addRow(B);
    appearance(theme, paper);

    const enabled = ['Kaynak ekle', 'Yukarı taşı', 'Aşağı taşı', 'Kaynağı sil'].flatMap((name) =>
      buttons(name).filter((item) => !item.disabled),
    );
    expect(enabled).toHaveLength(5);
    expectReadable(enabled);
  },
);

test.each(APPEARANCES)(
  '[add-article-sources#2.6] the source list is readable at 360px (theme %s, paper %s)',
  async (theme, paper) => {
    await openArticle([A, B]);
    const { heading, list } = await findSourceList();
    appearance(theme, paper);

    expectReadable([heading, ...list.querySelectorAll('li'), ...list.querySelectorAll('a')]);
  },
);
