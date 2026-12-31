// add-article-download unit test'leri. Dosya metni `src/articleMarkdown.ts`'teki `articleMarkdown`
// ile; buton ve indirme <App /> (router içinde), fetch, localStorage ve public/styles.css üzerinden
// sınanır. İndirme, tarayıcının indirme yolu (nesne adresi ve `<a download>`) izlenerek yakalanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const body = [
  '## Şehirde yürümek',
  'Bu **kalın** metin ve [bağlantı](https://example.com/a?b=1&c=2): çğıöşü ÇĞİÖŞÜ.',
  '```\nconst a = "<b>";\n\n\n  girinti\n```',
  'Son paragraf.',
].join('\n\n');

// Makalenin yazarı jake'tir.
const walking = {
  id: 1,
  slug: 'sehirde-yurumek',
  title: 'Şehirde Yürümek',
  description: 'Yürüyüş notları',
  body,
  tagList: ['gezi', 'şehir'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null as string | null,
  commentsClosed: false,
  readingProgress: 0,
  series: null as string | null,
  contentWarning: null as string | null,
  sources: [] as { name: string; url: string }[],
  author: { username: 'jake', bio: null, image: null, following: false },
};

const DATE = '25 Aralık 2026';
const HEAD = `# Şehirde Yürümek\n\n- Yazar: jake\n- Tarih: ${DATE}\n`;
const FILE_TYPE = 'text/markdown;charset=utf-8';

// --- 1.1: dosya metni ---

async function fileText(changes: Partial<typeof walking> = {}): Promise<string> {
  const { articleMarkdown } = await import('../src/articleMarkdown');
  return articleMarkdown({ ...walking, ...changes });
}

test('[add-article-download#1.1] the file has the title, author, date and unchanged body', async () => {
  expect(await fileText()).toBe(`${HEAD}\n${body}\n`);
});

test('[add-article-download#1.1] the content warning follows the date line', async () => {
  expect(await fileText({ contentWarning: 'Yükseklik korkusu' })).toBe(
    `${HEAD}- İçerik uyarısı: Yükseklik korkusu\n\n${body}\n`,
  );
});

test.each(['Metin', 'Metin\n', 'Metin\n\n\n'])(
  '[add-article-download#1.1] the body %j ends the file with a single line break',
  async (source) => {
    expect(await fileText({ body: source })).toBe(`${HEAD}\nMetin\n`);
  },
);

test('[add-article-download#1.1] only the line breaks at the end of the body are removed', async () => {
  const source = '    girintili kod\n\n\nikinci  satır  ';

  expect(await fileText({ body: `${source}\n\n` })).toBe(`${HEAD}\n${source}\n`);
});

test('[add-article-download#1.1] line breaks in title, username and warning become spaces', async () => {
  const text = await fileText({
    title: 'Şehirde\nYürümek',
    author: { ...walking.author, username: 'ja\nke' },
    contentWarning: 'Yükseklik\nkorkusu',
    body: 'Metin',
  });

  expect(text).toBe(
    `# Şehirde Yürümek\n\n- Yazar: ja ke\n- Tarih: ${DATE}\n- İçerik uyarısı: Yükseklik korkusu\n\nMetin\n`,
  );
});

// --- Uygulama ---

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article: typeof walking;
let user: User | null;
// Başlığı değiştirilmiş makaleye API'nin hâlâ yanıt verdiği eski `slug` değerleri.
let oldSlugs: string[];
let downloads: { name: string; href: string }[];
let objects: Map<string, Blob>;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/user' && user) return json(200, { user });
  for (const slug of [article.slug, ...oldSlugs]) {
    if (url.pathname === `/api/articles/${slug}`) return json(200, { article });
    if (url.pathname === `/api/articles/${slug}/comments`) return json(200, { comments: [] });
  }
  return json(404, { errors: { article: ['not found'] } });
}

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

// jsdom dosya indirmez: `download` özniteliği olan bağlantının tıklanması kaydedilir.
function captureDownloads() {
  URL.createObjectURL = (object: Blob | MediaSource) => {
    const href = `blob:http://localhost/${objects.size + 1}`;
    objects.set(href, object as Blob);
    return href;
  };
  URL.revokeObjectURL = () => {};

  const record = (element: EventTarget) => {
    if (!(element instanceof HTMLAnchorElement) || !element.hasAttribute('download')) return false;
    downloads.push({ name: element.download, href: element.href });
    return true;
  };
  const click = HTMLElement.prototype.click;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (!record(this)) click.call(this);
  });
  const dispatch = EventTarget.prototype.dispatchEvent;
  vi.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent').mockImplementation(function (
    this: HTMLAnchorElement,
    event: Event,
  ) {
    if (event.type === 'click' && record(this)) return true;
    return dispatch.call(this, event);
  });
}

// İndirilen dosyanın adı, türü ve metni.
async function downloaded(index = 0) {
  await waitFor(() => expect(downloads.length).toBeGreaterThan(index));
  const { name, href } = downloads[index];
  if (href.startsWith('data:')) {
    const comma = href.indexOf(',');
    const meta = href.slice('data:'.length, comma);
    const data = href.slice(comma + 1);
    const base64 = meta.endsWith(';base64');
    return {
      name,
      type: meta.replace(/;base64$/, ''),
      text: base64 ? Buffer.from(data, 'base64').toString('utf8') : decodeURIComponent(data),
    };
  }
  const blob = objects.get(href);
  expect(blob, `indirilen içerik: ${href}`).toBeDefined();
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob!);
  });
  return { name, type: blob!.type, text };
}

beforeEach(() => {
  article = walking;
  user = null;
  oldSlugs = [];
  downloads = [];
  objects = new Map();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  captureDownloads();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, '__conduit_debug__');
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function signedIn(account: User) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
}

async function openArticle(slug = article.slug) {
  window.history.replaceState(null, '', `/article/${slug}`);
  vi.resetModules();
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
  await waitFor(() => {
    expect(document.querySelector('.article-page h1')?.textContent).toBe(article.title);
    expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0');
  });
}

const downloadButton = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'İndir' });

async function findDownloadButton() {
  await waitFor(() => expect(downloadButton()).not.toBeNull());
  return downloadButton()!;
}

// Sayfanın yüklenirken başlattığı istekler bitsin.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

// --- 1.2: buton ve indirme ---

// `display` bildirilmemişse tarayıcının blok gösterdiği öğeler.
const BLOCK_TAGS =
  'address, article, aside, blockquote, details, dialog, div, dl, dd, dt, fieldset, figure, footer, form, h1, h2, h3, h4, h5, h6, header, hr, main, nav, ol, p, pre, section, table, ul, li';
const BLOCK_DISPLAYS = ['block', 'flex', 'grid', 'flow-root', 'list-item', 'table'];

function isBlock(styles: Styles, element: Element): boolean {
  const display = styles.value(element, 'display');
  return display === undefined ? element.matches(BLOCK_TAGS) : BLOCK_DISPLAYS.includes(display);
}

// jsdom yerleşim yapmaz: DOM'da `first`'ten sonra gelen `second`'ın alt satıra geçtiği,
// cascade'i kazanan `display` ve `flex-direction` değerlerinden çıkarılır.
function startsOnNewLine(styles: Styles, first: Element, second: Element): boolean {
  let common = first.parentElement!;
  while (!common.contains(second)) common = common.parentElement!;

  const display = styles.value(common, 'display');
  if (display === 'flex' || display === 'inline-flex') {
    const direction =
      styles.value(common, 'flex-direction') ?? styles.value(common, 'flex-flow') ?? 'row';
    return /(^|\s)column($|\s)/.test(direction);
  }
  if (display === 'grid' || display === 'inline-grid') {
    // Sütun tanımlanmamış grid, çocuklarını alt alta dizer.
    return (
      styles.value(common, 'grid-template-columns') === undefined &&
      !styles.value(common, 'grid-auto-flow')?.includes('column')
    );
  }

  for (const end of [first, second]) {
    for (let node = end; node !== common; node = node.parentElement!) {
      if (isBlock(styles, node)) return true;
    }
  }
  return Array.from(common.querySelectorAll('*')).some(
    (element) =>
      // `first`'ten sonra, `second`'dan önce; ikisinin atası ya da torunu olmayan öğe.
      first.compareDocumentPosition(element) === Node.DOCUMENT_POSITION_FOLLOWING &&
      element.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING &&
      shown(styles, element) &&
      (element.matches('br') || isBlock(styles, element)),
  );
}

test('[add-article-download#1.2] the button with the text İndir is below the tag list', async () => {
  await openArticle();

  const button = await findDownloadButton();

  expect(button.textContent!.trim()).toBe('İndir');
  const tags = document.querySelector('.article-page ul.tag-list')!;
  expect(tags.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  for (const width of [390, 1280]) {
    expect(startsOnNewLine(computedStyles(width), tags, button), `${width}`).toBe(true);
  }
});

test('[add-article-download#1.2] a visitor downloads <slug>.md without a new request', async () => {
  await openArticle();
  const button = await findDownloadButton();
  await settle();
  const requests = vi.mocked(fetch).mock.calls.length;

  fireEvent.click(button);
  const file = await downloaded();
  await settle();

  expect(file.name).toBe('sehirde-yurumek.md');
  expect(file.type).toBe(FILE_TYPE);
  expect(file.text).toBe(`${HEAD}\n${body}\n`);
  expect(downloads).toHaveLength(1);
  expect(vi.mocked(fetch).mock.calls).toHaveLength(requests);
  expect(window.location.pathname).toBe('/article/sehirde-yurumek');
});

test('[add-article-download#1.2] the author downloads their own draft', async () => {
  signedIn(jake);
  article = { ...walking, draft: true };
  await openArticle();

  fireEvent.click(await findDownloadButton());

  const file = await downloaded();
  expect(file.name).toBe('sehirde-yurumek.md');
  expect(file.text).toBe(`${HEAD}\n${body}\n`);
});

test('[add-article-download#1.2] an old address downloads a file named by the current slug', async () => {
  oldSlugs = ['eski-baslik'];
  await openArticle('eski-baslik');
  await waitFor(() => expect(window.location.pathname).toBe(`/article/${walking.slug}`));

  fireEvent.click(await findDownloadButton());

  expect((await downloaded()).name).toBe('sehirde-yurumek.md');
});

test('[add-article-download#1.2] the button appears only after the warning is accepted', async () => {
  article = { ...walking, contentWarning: 'Yükseklik korkusu' };
  await openArticle();
  const accept = await screen.findByRole('button', { name: 'Yine de oku' });
  expect(downloadButton()).toBeNull();

  fireEvent.click(accept);
  fireEvent.click(await findDownloadButton());

  expect((await downloaded()).text).toBe(
    `${HEAD}- İçerik uyarısı: Yükseklik korkusu\n\n${body}\n`,
  );
});

// --- 1.3: yazdırma ---

type Styles = ReturnType<typeof computedStyles>;

function shown(styles: Styles, element: Element): boolean {
  let visibility: string | undefined;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const display = styles.value(node, 'display');
    if (display === 'none') return false;
    if (node.hasAttribute('hidden') && display === undefined) return false;
    visibility ??= styles.value(node, 'visibility');
  }
  return visibility !== 'hidden' && visibility !== 'collapse';
}

test.each([false, true])(
  '[add-article-download#1.3] the button is shown on screen but not printed (draft: %s)',
  async (draft) => {
    if (draft) signedIn(jake);
    article = { ...walking, draft };
    await openArticle();

    const button = await findDownloadButton();

    for (const width of [390, 1280]) {
      expect(shown(computedStyles(width), button), `${width}`).toBe(true);
    }
    expect(shown(computedStyles(794, 'print'), button)).toBe(false);
  },
);

// --- 1.4: yeniden indirme ---

test('[add-article-download#1.4] pressing again downloads the same file again', async () => {
  await openArticle();
  fireEvent.click(await findDownloadButton());
  const first = await downloaded(0);

  fireEvent.click(await findDownloadButton());
  const second = await downloaded(1);

  expect(second).toEqual(first);
  expect(second.name).toBe('sehirde-yurumek.md');
  expect(downloads).toHaveLength(2);
});
