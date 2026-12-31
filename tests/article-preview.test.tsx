// add-article-preview unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir; kopya için mevcut `src/editorDrafts` modülünü kullanır. Önizlemeden
// beklenen DOM, acceptance example'lardaki `.editor-preview`, `.banner`, `.article-content`,
// `.tag-list` ve `.cover` adlarıdır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { PAL, art, hash } from './kanal-prototype';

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

const dragon = {
  slug: 'ejderha',
  title: 'Ejderha nasıl eğitilir',
  description: 'Hiç merak ettiniz mi?',
  body: 'Kayıtlı gövde [bağlantı](https://example.com/kayitli)',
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const typed = {
  title: 'Önizlenen başlık',
  description: 'Önizlenen açıklama',
  body: '## Ara başlık\n\nBu **kalın** bir sözcük.',
  series: 'Gece notları',
  publishAt: '2027-01-15T09:30',
  tag: 'önizleme',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response | Promise<Response>>;
let user: typeof jake;
// GET dışındaki bütün istekler.
let writes: string[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const route = `${method} ${url.pathname}`;
  if (method !== 'GET') writes.push(route);
  if (route === 'GET /api/user') return json(200, { user });
  return routes[route]?.() ?? json(404, { errors: { article: ['not found'] } });
}

// jsdom kaydırmaz: konum burada tutulur ve sayfanın okuyup yazdığı yollar buna bağlanır.
let scrollPosition = 0;
let restoreScreen: (() => void)[] = [];

function override(target: object, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restoreScreen.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  });
}

function scrollPageTo(top: number) {
  scrollPosition = Math.max(0, top);
  fireEvent.scroll(window);
}

function installScroll() {
  scrollPosition = 0;
  const top = (first: unknown, second: unknown) =>
    typeof first === 'object' && first !== null
      ? (first as ScrollToOptions).top
      : (second as number | undefined);
  for (const name of ['scrollTo', 'scroll', 'scrollBy']) {
    override(window, name, {
      writable: true,
      value(first?: unknown, second?: unknown) {
        const next = top(first, second);
        if (next !== undefined) {
          scrollPosition = Math.max(0, name === 'scrollBy' ? scrollPosition + next : next);
        }
      },
    });
  }
  for (const name of ['scrollY', 'pageYOffset']) {
    override(window, name, { get: () => scrollPosition });
  }
  for (const element of [document.documentElement, document.body]) {
    override(element, 'scrollTop', {
      get: () => scrollPosition,
      set: (value: number) => (scrollPosition = Math.max(0, value)),
    });
  }
  // Sayfanın başındaki bir öğeyi görünür kılmak sayfayı en üste getirir.
  override(Element.prototype, 'scrollIntoView', {
    writable: true,
    value: () => (scrollPosition = 0),
  });
}

beforeEach(() => {
  user = jake;
  writes = [];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user/series': () => json(200, { series: [] }),
    [`GET /api/articles/${dragon.slug}`]: () => json(200, { article: dragon }),
  };
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  installScroll();
});

afterEach(() => {
  cleanup();
  for (const restore of restoreScreen.reverse()) restore();
  restoreScreen = [];
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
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

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}

const FIELDS = {
  title: 'input[name="title"]',
  description: 'input[name="description"]',
  body: 'textarea[name="body"]',
  series: 'input[name="series"]',
  publishAt: 'input[name="publishAt"]',
  tag: 'input[placeholder="Etiket girin"]',
};

const field = (name: keyof typeof FIELDS) => find<HTMLInputElement>(FIELDS[name]);

const fill = (name: keyof typeof FIELDS, value: string) =>
  fireEvent.change(field(name), { target: { value } });

function addTag(tag: string) {
  fill('tag', tag);
  fireEvent.keyDown(field('tag'), { key: 'Enter', code: 'Enter' });
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

const barButtons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.publish-bar button'));

const barLabels = () => barButtons().map((item) => item.textContent?.trim());

async function openPreview() {
  fireEvent.click(button('Önizle'));
  await waitFor(() => expect(document.querySelector('.editor-preview')).not.toBeNull());
  return find('.editor-preview');
}

const backButton = () => button('Yazmaya dön');

const isShown = (element: Element) => computedStyles().displayed(element);

async function backToWriting() {
  fireEvent.click(backButton());
  await waitFor(() => {
    const preview = document.querySelector('.editor-preview');
    expect(preview === null || !isShown(preview), '.editor-preview görünmez').toBe(true);
  });
}

function fillAll() {
  fill('title', typed.title);
  fill('description', typed.description);
  fill('body', typed.body);
  addTag(typed.tag);
}

const coverPaths = () =>
  Array.from(find('.editor-preview .banner .cover').querySelectorAll('svg path'), (path) =>
    path.getAttribute('d'),
  );

// Varsayılan kapak ölçüsü (10x7), yani makale sayfasındaki kapak.
const articlePaths = (title: string) =>
  Array.from(
    new DOMParser().parseFromString(art(title), 'text/html').querySelectorAll('svg path'),
    (path) => path.getAttribute('d'),
  );

function coverColors() {
  const cover = find('.editor-preview .banner .cover');
  const styled = [
    cover as HTMLElement,
    ...cover.querySelectorAll<HTMLElement>('[style]'),
    cover.closest<HTMLElement>('[style*="--cb"]'),
  ].find((candidate) => candidate?.style.getPropertyValue('--cb'));
  return ['--cb', '--cp', '--ch', '--ct'].map((name) =>
    styled?.style.getPropertyValue(name).trim().toLowerCase(),
  );
}

// ---------------------------------------------------------------------------------------------
// 1.1: Önizle butonu
// ---------------------------------------------------------------------------------------------

test('[add-article-preview#1.1] "Önizle" is the fourth, non-primary, non-submitting button', async () => {
  await openEditor();

  expect(barLabels()).toEqual([
    'Makaleyi Yayımla',
    'Taslak Kaydet',
    'Makaleyi Zamanla',
    'Önizle',
  ]);
  const preview = button('Önizle');
  expect(preview.type).toBe('button');
  expect(preview.classList.contains('btn-primary')).toBe(false);
  expect(preview.disabled).toBe(false);
});

test('[add-article-preview#1.1] a published article also has "Önizle"', async () => {
  await openEditor(`/editor/${dragon.slug}`);

  expect(barLabels()).toEqual(['Makaleyi Yayımla', 'Önizle']);
  expect(button('Önizle').disabled).toBe(false);
});

test('[add-article-preview#1.1] "Önizle" is disabled while a stored copy waits for a choice', async () => {
  const { writeDraft } = await import('../src/editorDrafts');
  writeDraft(jake.token, undefined, {
    title: 'Yarım kalan',
    description: '',
    body: '',
    tagList: [],
    series: '',
    publishAt: '',
  });
  await openEditor();
  await screen.findByText('Kaydedilmemiş yazın var');

  expect(button('Önizle').disabled).toBe(true);

  fireEvent.click(button('At'));
  await waitFor(() => expect(button('Önizle').disabled).toBe(false));
});

test('[add-article-preview#1.1] "Önizle" is disabled while a save is in progress', async () => {
  routes['POST /api/articles'] = () => new Promise<Response>(() => {});
  await openEditor();
  fillAll();

  fireEvent.click(button('Makaleyi Yayımla'));

  await waitFor(() => expect(button('Önizle').disabled).toBe(true));
});

// ---------------------------------------------------------------------------------------------
// 1.2: önizleme görünümü
// ---------------------------------------------------------------------------------------------

test('[add-article-preview#1.2] the preview shows the written article like the article page', async () => {
  await openEditor();
  fillAll();

  const preview = await openPreview();

  expect(
    preview.closest('.article-page') ?? preview.querySelector('.article-page'),
    '.article-page stilleri',
  ).not.toBeNull();

  const banner = find('.editor-preview .banner');
  expect(banner.querySelector('h1')?.textContent).toBe(typed.title);
  expect(banner.textContent).toContain(typed.description);
  expect(banner.textContent).toContain(jake.username);
  expect(banner.textContent).toContain('1 dk okuma');
  expect(banner.querySelector('img')).not.toBeNull();
  expect(banner.querySelector('a'), 'yazar link değildir').toBeNull();

  expect(find('.editor-preview .article-content h2').textContent).toBe('Ara başlık');
  expect(find('.editor-preview .article-content strong').textContent).toBe('kalın');
  expect(find('.editor-preview .tag-list').textContent).toContain(typed.tag);
});

test('[add-article-preview#1.2] the reading time follows the body', async () => {
  await openEditor();
  fill('body', Array.from({ length: 401 }, () => 'sözcük').join(' '));

  await openPreview();

  expect(find('.editor-preview .banner').textContent).toContain('3 dk okuma');
});

test('[add-article-preview#1.2] the cover has the article page size and the first tag colour', async () => {
  const tags = ['ekip', 'mimari', 'test', 'devops', 'performans', 'inceleme', 'operasyon'];
  const first = tags.find((tag) => hash(tag) % 6 !== 0)!;
  const second = tags.find((tag) => hash(tag) % 6 !== hash(first) % 6)!;
  await openEditor();
  fill('title', typed.title);
  addTag(first);
  addTag(second);

  await openPreview();

  expect(coverPaths()).toEqual(articlePaths(typed.title));
  expect(coverColors()).toEqual(PAL[hash(first) % 6]);
});

test('[add-article-preview#1.2] an author who hides covers still sees the cover in the preview', async () => {
  user = { ...jake, hideCovers: true };
  await openEditor();
  fill('title', typed.title);

  await openPreview();

  const cover = find('.editor-preview .banner .cover');
  expect(isShown(cover)).toBe(true);
  expect(coverPaths()).toEqual(articlePaths(typed.title));
});

test('[add-article-preview#1.2] raw HTML in the body stays plain text', async () => {
  await openEditor();
  fill('body', '<b id="ham">metin</b>');

  await openPreview();

  expect(find('.editor-preview .article-content').textContent).toContain('<b id="ham">metin</b>');
  expect(document.querySelector('#ham')).toBeNull();
});

test('[add-article-preview#1.2] an empty form can be previewed without errors', async () => {
  await openEditor();

  await openPreview();

  expect(isShown(find('.editor-preview .cover'))).toBe(true);
  expect(find('.editor-preview').contains(backButton())).toBe(true);
  expect(document.querySelector('.error-messages')).toBeNull();
});

test('[add-article-preview#1.2] the preview has no date, article actions or comments', async () => {
  await openEditor(`/editor/${dragon.slug}`);

  const preview = await openPreview();

  expect(preview.querySelector('.date')).toBeNull();
  expect(preview.textContent).not.toContain('2026');
  expect(preview.querySelector('textarea, input, .article-toolbar')).toBeNull();
  expect(
    Array.from(preview.querySelectorAll('button'), (item) => item.textContent?.trim()),
  ).toEqual(['Yazmaya dön']);
});

// ---------------------------------------------------------------------------------------------
// 1.3: linkler
// ---------------------------------------------------------------------------------------------

test('[add-article-preview#1.3] body links in the preview open in a new tab', async () => {
  await openEditor();
  fill('body', '[bir](https://example.com/bir) ve [iki](/profile/jake)\n\n- [üç](https://example.com/3)');

  await openPreview();

  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('.editor-preview .article-content a'),
  );
  expect(links).toHaveLength(3);
  for (const link of links) {
    expect(link.getAttribute('target'), link.textContent!).toBe('_blank');
    expect(link.getAttribute('rel')?.split(/\s+/), link.textContent!).toContain('noopener');
  }
});

// Dış linkler add-external-link-marks ile yeni sekmede açılır; burada sitenin kendi linkleri sınanır.
test('[add-article-preview#1.3] site links on the article page are unchanged', async () => {
  const body = `[göreli](/profile/jake) ve [tam](${window.location.origin}/login)`;
  routes[`GET /api/articles/${dragon.slug}`] = () =>
    json(200, { article: { ...dragon, body } });
  await openApp(`/article/${dragon.slug}`);

  await waitFor(() => expect(document.querySelector('.article-content a')).not.toBeNull());

  const links = Array.from(document.querySelectorAll('.article-content a'));
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link.getAttribute('target'), link.textContent!).toBeNull();
    expect(link.getAttribute('rel'), link.textContent!).toBeNull();
  }
});

// ---------------------------------------------------------------------------------------------
// 1.4: form gizlenir, geri gelir; hiçbir şey kaydedilmez
// ---------------------------------------------------------------------------------------------

test('[add-article-preview#1.4] the form is hidden, not removed, and comes back as it was', async () => {
  await openEditor();
  fillAll();
  fill('series', typed.series);
  fill('publishAt', typed.publishAt);
  fill('tag', 'yarım');
  const names = Object.keys(FIELDS) as (keyof typeof FIELDS)[];
  const before = names.map((name) => field(name));
  const values = before.map((element) => element.value);
  (field('body') as unknown as HTMLTextAreaElement).setSelectionRange(3, 7);

  await openPreview();

  for (const [index, element] of before.entries()) {
    expect(element.isConnected, names[index]).toBe(true);
    expect(isShown(element), names[index]).toBe(false);
  }
  // `getByText`: gizlenen buton erişilebilirlik ağacında olmayabilir.
  expect(isShown(screen.getByText('Makaleyi Yayımla'))).toBe(false);
  expect(screen.getByTestId('location').textContent).toBe('/editor');

  await backToWriting();

  for (const [index, element] of before.entries()) {
    expect(field(names[index]), names[index]).toBe(element);
    expect(element.value, names[index]).toBe(values[index]);
    expect(isShown(element), names[index]).toBe(true);
  }
  const body = field('body') as unknown as HTMLTextAreaElement;
  expect([body.selectionStart, body.selectionEnd]).toEqual([3, 7]);
  expect(find('.editor-page .tag-list').textContent).toContain(typed.tag);
});

test('[add-article-preview#1.4] the preview opens at the top and returns to the old scroll position', async () => {
  await openEditor();
  fillAll();

  for (const position of [900, 350]) {
    scrollPageTo(position);
    await openPreview();
    await waitFor(() => expect(window.scrollY).toBe(0));

    scrollPageTo(120);
    await backToWriting();
    await waitFor(() => expect(window.scrollY).toBe(position));
  }
});

test('[add-article-preview#1.4] "Yazmaya dön" sticks to the bottom and is at least 44px high', async () => {
  await openEditor();
  await openPreview();

  const styles = computedStyles(360);
  const back = backButton();
  expect(
    Math.max(styles.length(back, 'min-height'), styles.length(back, 'height')),
  ).toBeGreaterThanOrEqual(44);

  let stuck = false;
  for (let node: Element | null = back; node && node !== document.body; node = node.parentElement) {
    if (
      /^(sticky|fixed)$/.test(styles.value(node, 'position') ?? '') &&
      (styles.value(node, 'bottom') ?? styles.value(node, 'inset')) !== undefined
    ) {
      stuck = true;
    }
  }
  expect(stuck, 'ekranın altında yapışık').toBe(true);
});

test('[add-article-preview#1.4] previewing sends nothing to the server and keeps the stored copy', async () => {
  const { readDraft } = await import('../src/editorDrafts');
  await openEditor();
  fillAll();
  await waitFor(() => expect(readDraft(jake.token)?.body).toBe(typed.body));
  const stored = readDraft(jake.token);

  await openPreview();
  expect(readDraft(jake.token)).toEqual(stored);
  await backToWriting();

  expect(readDraft(jake.token)).toEqual(stored);
  expect(writes).toEqual([]);
});

test('[add-article-preview#1.4] previewing an edited article shows the change without saving it', async () => {
  await openEditor(`/editor/${dragon.slug}`);
  fill('body', 'Değiştirilen gövde');

  await openPreview();

  expect(find('.editor-preview .article-content').textContent).toContain('Değiştirilen gövde');
  await backToWriting();
  expect(field('body').value).toBe('Değiştirilen gövde');
  expect(writes).toEqual([]);
});

// ---------------------------------------------------------------------------------------------
// 1.5: tema ve dar ekran
// ---------------------------------------------------------------------------------------------

test.each(['light', 'dark'])(
  '[add-article-preview#1.5] the preview text is readable (%s)',
  async (theme) => {
    await openEditor();
    fillAll();
    await openPreview();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    for (const selector of [
      '.editor-preview .banner h1',
      '.editor-preview .article-content p',
      '.editor-preview .article-content h2',
    ]) {
      const element = find(selector);
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        selector,
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-article-preview#1.5] long words and code do not scroll the preview sideways at 360px', async () => {
  const long = 'a'.repeat(200);
  await openEditor();
  fill('title', long);
  fill('description', long);
  fill('body', `${long}\n\n\`\`\`\n${long}\n\`\`\``);

  await openPreview();

  const styles = computedStyles(360);
  const wraps = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, 'overflow-wrap') ?? styles.value(node, 'word-break');
      if (value) return /anywhere|break-word|break-all/.test(value);
    }
    return false;
  };
  for (const selector of [
    '.editor-preview .banner h1',
    '.editor-preview .article-content p',
  ]) {
    expect(wraps(find(selector)), selector).toBe(true);
  }
  const code = find('.editor-preview .article-content pre');
  expect(
    wraps(code) ||
      /auto|scroll/.test(styles.value(code, 'overflow-x') ?? styles.value(code, 'overflow') ?? ''),
    'kod bloğu',
  ).toBe(true);
  for (const element of find('.editor-preview').querySelectorAll('*')) {
    // SVG öğelerinin ölçüsü kendi viewBox'ına göredir.
    if (element.closest('svg')) continue;
    expect(styles.fixedWidth(element, 'width'), element.outerHTML.slice(0, 80)).toBeLessThanOrEqual(
      360,
    );
    expect(
      styles.fixedWidth(element, 'min-width'),
      element.outerHTML.slice(0, 80),
    ).toBeLessThanOrEqual(360);
  }
});

test('[add-article-preview#1.5] on a narrow screen publish has its own row and all four buttons are 44px', async () => {
  await openEditor();

  const styles = computedStyles(360);
  const buttons = barButtons();
  expect(buttons).toHaveLength(4);
  for (const item of buttons) {
    expect(styles.length(item, 'min-height'), item.textContent!).toBeGreaterThanOrEqual(44);
  }
  const bar = find('.publish-bar');
  expect(styles.value(bar, 'flex-wrap')).toBe('wrap');
  expect(styles.length(bar, 'column-gap')).toBeGreaterThanOrEqual(8);
  expect(styles.length(bar, 'row-gap')).toBeGreaterThanOrEqual(8);
  expect(styles.value(button('Makaleyi Yayımla'), 'flex-basis')).toBe('100%');
});
