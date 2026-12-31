// add-content-warnings unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. Eski editör kopyası `src/editorDrafts` ile hazırlanır.
// jsdom yerleşim yapmadığı ve yazdırmadığı için sarma ve `print` medyası, stil dosyasının
// sayfanın öğelerine uygulanmasıyla sınanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import type { SharedArticle } from '../src/api';
import { sectionNames } from '../src/sectionNames';

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const makeToken = (sub: string) =>
  `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub, exp: 4102444800 })}.signature`;

const makeUser = (username: string, sub: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: makeToken(sub),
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

// Yazıların yazarı jake'tir; anna okuyucudur.
const jake = makeUser('jake', '1');
const anna = makeUser('anna', '2');

type User = typeof jake;

const WARNING = 'Kayıp ve yas anlatılıyor';
const LABEL = `İçerik uyarısı: ${WARNING}`;
const LONG_WARNING = 'x'.repeat(200);
const DESCRIPTION = 'Zor bir yılın kısa özeti';
const BODY_TEXT = 'Gövdenin ilk paragrafı burada.';
const SECTION = 'Sonrası';
const COMMENT = 'Başınız sağ olsun';
const READ = 'Yine de oku';

const author = { username: 'jake', bio: null, image: null, following: false };

const article = {
  id: 1,
  slug: 'zor-bir-yil',
  title: 'Zor bir yıl',
  description: DESCRIPTION,
  body: `${BODY_TEXT}\n\n## ${SECTION}\n\nBölümün metni.`,
  tagList: ['ejderha'],
  series: null as string | null,
  sources: [],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  draft: false,
  publishAt: null as string | null,
  favorited: false,
  favoritesCount: 0,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  contentWarning: WARNING as string | null,
  author,
};

type Article = typeof article;

const plain: Article = {
  ...article,
  id: 2,
  slug: 'sakin-bir-gun',
  title: 'Sakin bir gün',
  createdAt: '2026-12-26T10:00:00.000Z',
  contentWarning: null,
};

const comment = {
  id: 1,
  body: COMMENT,
  createdAt: '2026-12-26T11:00:00.000Z',
  updatedAt: '2026-12-26T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  likesCount: 0,
  liked: false,
  author: { username: 'carol', bio: null, image: null, following: false },
};

// `id` yalnızca tek makale cevabında vardır.
const preview = ({ id: _id, body: _body, ...rest }: Article) => rest;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (body: any) => Response | Promise<Response>;

let routes: Record<string, Handler>;
let calls: { route: string; body: any }[];
let scrolledTo: Element[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const route = `${method} ${url.pathname}`;
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  calls.push({ route, body });
  return routes[route]?.(body) ?? json(404, { errors: { article: ['not found'] } });
}

const on = (route: string, handler: Handler) => {
  routes[route] = handler;
};

const callsTo = (route: string) => calls.filter((call) => call.route === route);

function serve(item: Article, next: Article | null = null) {
  const path = `/api/articles/${item.slug}`;
  on(`GET ${path}`, () => json(200, { article: item }));
  on(`GET ${path}/comments`, () => json(200, { comments: [comment] }));
  on(`GET ${path}/next`, () => json(200, { article: next ? preview(next) : null }));
  on(`GET ${path}/reads`, () => json(200, { readCount: 0 }));
  on(`POST ${path}/reads`, () => new Response(null, { status: 204 }));
  on(`PUT ${path}/progress`, () => new Response(null, { status: 204 }));
}

beforeEach(() => {
  calls = [];
  scrolledTo = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/user/series', () => json(200, { series: [] }));
  serve(article);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledTo.push(this);
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(user: User) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sayfayı (yeniden) açar: önceki render kaldırılır, localStorage kalır.
async function open(path: string) {
  cleanup();
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const openArticle = (item: Article = article, hash = '') => open(`/article/${item.slug}${hash}`);

const address = () => screen.getByTestId('location').textContent;

const eventually = (check: () => void) => waitFor(check, { timeout: 3000 });

const settle = (ms = 100) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const pageText = () => document.body.textContent ?? '';
const gate = () => document.querySelector('.content-warning-gate');
const note = () => document.querySelector('.content-warning-note');
const readButton = () => screen.queryByRole('button', { name: READ });

async function shownGate() {
  await eventually(() => expect(gate()).not.toBeNull());
  return gate()!;
}

async function shownBody() {
  await eventually(() => expect(pageText()).toContain(BODY_TEXT));
}

async function accept() {
  await shownGate();
  fireEvent.click(readButton()!);
  await shownBody();
}

// `.content-warning-gate` bir an bile çizildiyse `true` döner.
function watchGate() {
  let seen = false;
  const observer = new MutationObserver(() => {
    if (gate()) seen = true;
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  return () => {
    observer.disconnect();
    return seen || gate() !== null;
  };
}

function holdSession(user: User) {
  localStorage.setItem('jwtToken', user.token);
  let release!: () => void;
  on(
    'GET /api/user',
    () => new Promise<Response>((resolve) => (release = () => resolve(json(200, { user })))),
  );
  return () => act(async () => release());
}

// --- 2.1: editör --------------------------------------------------------------------------------

const PLACEHOLDER = 'İçerik uyarısı (isteğe bağlı)';

const warningField = () => screen.getByPlaceholderText<HTMLInputElement>(PLACEHOLDER);
const input = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;
const fill = (element: Element, value: string) =>
  fireEvent.change(element, { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

async function openEditor(path = '/editor') {
  signedIn(jake);
  await open(path);
  await eventually(() => expect(input('input[name="title"]')).not.toBeNull());
  await act(async () => {});
}

const openEdit = () => openEditor(`/editor/${article.slug}`);

function fillRequired() {
  fill(input('input[name="title"]'), 'Yeni başlık');
  fill(input('input[name="description"]'), 'Yeni açıklama');
  fill(input('textarea[name="body"]'), 'Yeni gövde');
}

// Oturum token'ı dışında localStorage'da duran her şey.
const storedText = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!)
    .filter((key) => key !== 'jwtToken')
    .map((key) => localStorage.getItem(key))
    .join('\n');

test('[add-content-warnings#2.1] the editor sends the typed warning', async () => {
  on('POST /api/articles', () => json(201, { article }));
  await openEditor();
  const field = warningField();
  expect(field.tagName).toBe('INPUT');
  expect(field.type).toBe('text');
  expect(field.value).toBe('');

  fillRequired();
  fill(field, WARNING);
  click('Makaleyi Yayımla');

  await eventually(() => expect(callsTo('POST /api/articles')).toHaveLength(1));
  expect(callsTo('POST /api/articles')[0].body.article.contentWarning).toBe(WARNING);
});

test('[add-content-warnings#2.1] a too long warning is sent whole and the Turkish error is shown', async () => {
  on('POST /api/articles', () =>
    json(422, { errors: { contentWarning: ['is too long (maximum is 200 characters)'] } }),
  );
  await openEditor();
  const field = warningField();
  expect(field.maxLength === -1 || field.maxLength > 200).toBe(true);
  fillRequired();
  fill(field, 'x'.repeat(201));

  click('Makaleyi Yayımla');

  await eventually(() =>
    expect(document.querySelector('.error-messages li')?.textContent).toBe(
      'İçerik uyarısı en fazla 200 karakter olabilir',
    ),
  );
  expect(callsTo('POST /api/articles')[0].body.article.contentWarning).toHaveLength(201);
  expect(address()).toBe('/editor');
});

test('[add-content-warnings#2.1] editing shows the saved warning and emptying the field removes it', async () => {
  on(`PUT /api/articles/${article.slug}`, () => json(200, { article }));
  await openEdit();
  expect(warningField().value).toBe(WARNING);

  fill(warningField(), '');
  click('Makaleyi Yayımla');

  await eventually(() => expect(callsTo(`PUT /api/articles/${article.slug}`)).toHaveLength(1));
  const sent = callsTo(`PUT /api/articles/${article.slug}`)[0].body.article;
  expect(sent).toHaveProperty('contentWarning');
  expect(['', null]).toContain(sent.contentWarning);
});

test('[add-content-warnings#2.1] the warning alone is autosaved and restored', async () => {
  const typed = 'Yarım kalan uyarı';
  await openEditor();
  fill(warningField(), typed);
  await waitFor(() => expect(storedText()).toContain(typed), { timeout: 1000 });

  await openEditor();
  expect(await screen.findByText('Kaydedilmemiş yazın var')).toBeTruthy();
  expect(warningField().disabled).toBe(true);
  click('Geri getir');

  await eventually(() => expect(warningField().value).toBe(typed));
  expect(warningField().disabled).toBe(false);
});

const oldCopy = {
  title: article.title,
  description: article.description,
  body: 'Eski kopyadaki gövde',
  tagList: article.tagList,
  series: '',
  publishAt: '',
};

test('[add-content-warnings#2.1] an old copy without the warning opens in the new article editor', async () => {
  const { writeDraft } = await import('../src/editorDrafts');
  writeDraft(jake.token, undefined, oldCopy);
  await openEditor();
  expect(await screen.findByText('Kaydedilmemiş yazın var')).toBeTruthy();

  click('Geri getir');

  await eventually(() => expect(input('textarea[name="body"]').value).toBe(oldCopy.body));
  expect(warningField().value).toBe('');
});

test('[add-content-warnings#2.1] restoring an old copy keeps the saved warning of the article', async () => {
  const { writeDraft } = await import('../src/editorDrafts');
  writeDraft(jake.token, article.id, oldCopy);
  await openEdit();
  expect(await screen.findByText('Kaydedilmemiş yazın var')).toBeTruthy();

  click('Geri getir');

  await eventually(() => expect(input('textarea[name="body"]').value).toBe(oldCopy.body));
  expect(warningField().value).toBe(WARNING);
});

// --- 2.2: kart ve sıradaki yazı -----------------------------------------------------------------

function cardOf(title: string) {
  return Array.from(document.querySelectorAll<HTMLElement>('.article-preview')).find((card) =>
    card.textContent?.includes(title),
  )!;
}

async function openCards(items: Article[]) {
  on('GET /api/articles', () =>
    json(200, { articles: items.map(preview), articlesCount: items.length }),
  );
  await open('/tag/ejderha');
  await eventually(() => expect(cardOf(items[0].title)).toBeTruthy());
}

function expectWraps(element: Element) {
  const styles = computedStyles(360);
  const inherited = (property: string) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  expect(
    /anywhere/.test(inherited('overflow-wrap') ?? '') ||
      /break-word/.test(inherited('overflow-wrap') ?? inherited('word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited('word-break') ?? ''),
  ).toBe(true);
  expect(inherited('white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
}

test('[add-content-warnings#2.2] only the card of a warned article shows the label', async () => {
  await openCards([article, plain]);

  const label = cardOf(article.title).querySelector('.content-warning-label')!;
  expect(label).not.toBeNull();
  expect(label.textContent?.trim()).toBe(LABEL);
  expect(computedStyles().displayed(label)).toBe(true);
  expect(cardOf(plain.title).querySelector('.content-warning-label')).toBeNull();
});

test('[add-content-warnings#2.2] a 200 character warning without spaces wraps on a card', async () => {
  await openCards([{ ...article, contentWarning: LONG_WARNING }]);

  const label = document.querySelector('.article-preview .content-warning-label')!;
  expect(label).not.toBeNull();
  expectWraps(label);
});

test('[add-content-warnings#2.2] the next article area shows the label and wraps it', async () => {
  serve(plain, { ...article, contentWarning: LONG_WARNING });

  await openArticle(plain);

  await eventually(() =>
    expect(document.querySelector('.next-article .content-warning-label')).not.toBeNull(),
  );
  const label = document.querySelector('.next-article .content-warning-label')!;
  expect(label.textContent?.trim()).toBe(`İçerik uyarısı: ${LONG_WARNING}`);
  expectWraps(label);
});

test('[add-content-warnings#2.2] the next article area has no label for an article without warning', async () => {
  serve(plain, { ...plain, slug: 'bir-baska-gun', title: 'Bir başka gün' });

  await openArticle(plain);

  await eventually(() => expect(document.querySelector('.next-article')).not.toBeNull());
  expect(document.querySelector('.content-warning-label')).toBeNull();
});

// --- 2.3: uyarı ekranı --------------------------------------------------------------------------

test('[add-content-warnings#2.3] a visitor first sees only the title, author, warning and button', async () => {
  await openArticle();

  const shown = await shownGate();
  expect(shown.textContent).toContain(article.title);
  expect(shown.textContent).toContain(author.username);
  expect(shown.textContent).toContain(WARNING);
  expect(shown.contains(readButton())).toBe(true);
  await settle();
  expect(pageText()).not.toContain(DESCRIPTION);
  expect(pageText()).not.toContain(BODY_TEXT);
  expect(pageText()).not.toContain(COMMENT);
  expect(document.querySelector('.article-page .cover')).toBeNull();
});

test('[add-content-warnings#2.3] "Yine de oku" opens the article and removes the gate', async () => {
  signedIn(anna);
  await openArticle();

  await accept();

  expect(gate()).toBeNull();
  expect(pageText()).toContain(DESCRIPTION);
  await eventually(() => expect(pageText()).toContain(COMMENT));
});

test('[add-content-warnings#2.3] an article without warning opens directly', async () => {
  serve(plain);

  await openArticle(plain);

  await shownBody();
  expect(gate()).toBeNull();
  expect(note()).toBeNull();
  expect(readButton()).toBeNull();
});

test('[add-content-warnings#2.3] no read, progress or next article request is made before the button', async () => {
  // Gövde ekrandan uzun sayılır; kaydırınca ilerleme oluşur.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 660,
    bottom: 5000,
    width: 660,
    height: 5000,
    toJSON: () => ({}),
  });
  signedIn(anna);
  await openArticle();
  await shownGate();

  await settle();
  fireEvent.scroll(window);
  await settle(1300);

  const path = `/api/articles/${article.slug}`;
  expect(callsTo(`POST ${path}/reads`)).toHaveLength(0);
  expect(callsTo(`PUT ${path}/progress`)).toHaveLength(0);
  expect(callsTo(`GET ${path}/next`)).toHaveLength(0);

  await accept();
  await eventually(() => expect(callsTo(`POST ${path}/reads`)).toHaveLength(1));
  await eventually(() => expect(callsTo(`GET ${path}/next`)).toHaveLength(1));
  await settle();
  fireEvent.scroll(window);
  await eventually(() => expect(callsTo(`PUT ${path}/progress`).length).toBeGreaterThan(0));
}, 15000);

test('[add-content-warnings#2.3] a section link goes to the section after the button', async () => {
  await openArticle(article, `#${sectionNames([SECTION])[0]}`);
  await shownGate();
  expect(scrolledTo).toEqual([]);

  await accept();

  await eventually(() =>
    expect(scrolledTo.some((element) => element.matches('h2'))).toBe(true),
  );
  expect(scrolledTo.find((element) => element.matches('h2'))!.textContent).toContain(SECTION);
});

// --- 2.4: oturum yüklenirken --------------------------------------------------------------------

test('[add-content-warnings#2.4] the author never sees the gate while the session is loading', async () => {
  const resolveSession = holdSession(jake);
  const gateSeen = watchGate();

  await openArticle();
  await eventually(() =>
    expect(callsTo(`GET /api/articles/${article.slug}`).length).toBeGreaterThan(0),
  );
  await settle(300);
  expect(readButton()).toBeNull();
  expect(pageText()).not.toContain(BODY_TEXT);

  await resolveSession();
  await shownBody();
  expect(gateSeen()).toBe(false);
});

test('[add-content-warnings#2.4] another reader sees the gate once the session is loaded', async () => {
  const resolveSession = holdSession(anna);

  await openArticle();
  await settle(300);
  expect(pageText()).not.toContain(BODY_TEXT);
  expect(callsTo(`POST /api/articles/${article.slug}/reads`)).toHaveLength(0);

  await resolveSession();
  await shownGate();
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[add-content-warnings#2.4] the author opens the own article without being asked', async () => {
  signedIn(jake);

  await openArticle();

  await shownBody();
  expect(gate()).toBeNull();
  expect(readButton()).toBeNull();
  expect(note()?.textContent).toContain(LABEL);
});

// --- 2.5: onayın saklanması ---------------------------------------------------------------------

test('[add-content-warnings#2.5] an accepted article is not asked again, even with a new title and slug', async () => {
  await openArticle();
  await accept();

  await openArticle();
  await shownBody();
  expect(gate()).toBeNull();

  const renamed = { ...article, slug: 'yeni-baslik', title: 'Yeni başlık' };
  serve(renamed);
  await openArticle(renamed);
  await shownBody();
  expect(gate()).toBeNull();
});

test('[add-content-warnings#2.5] a changed warning is asked again', async () => {
  await openArticle();
  await accept();

  serve({ ...article, contentWarning: 'Şiddet anlatılıyor' });
  await openArticle();

  expect((await shownGate()).textContent).toContain('Şiddet anlatılıyor');
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[add-content-warnings#2.5] accepting one article does not accept another with the same warning', async () => {
  const other = {
    ...article,
    id: 3,
    slug: 'baska-yazi',
    title: 'Başka yazı',
    createdAt: '2026-12-27T10:00:00.000Z',
  };
  serve(other);
  await openArticle();
  await accept();

  await openArticle(other);

  await shownGate();
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[add-content-warnings#2.9] the button still opens the article when localStorage fails', async () => {
  await openArticle();
  await shownGate();
  // Bu işten önce de korumasız okunan anahtarlar dışındaki her erişim hata verir.
  const known = ['jwtToken', 'readerId', 'theme', 'paper', 'reading-size', 'reading-font'];
  const originalGet = Storage.prototype.getItem;
  const originalSet = Storage.prototype.setItem;
  const fail = () => {
    throw new DOMException('kapalı', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
    return known.includes(key) ? originalGet.call(this, key) : fail();
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (known.includes(key)) originalSet.call(this, key, value);
    else fail();
  });

  fireEvent.click(readButton()!);

  await shownBody();
  expect(gate()).toBeNull();
});

// --- 2.6: gövdenin üstündeki satır --------------------------------------------------------------

async function shownNote() {
  await openArticle();
  await accept();
  expect(note()).not.toBeNull();
  return note()!;
}

test('[add-content-warnings#2.6] the opened article shows the warning above the body', async () => {
  const line = await shownNote();

  expect(line.textContent?.trim()).toBe(LABEL);
  expect(computedStyles().displayed(line)).toBe(true);
  const content = document.querySelector('.article-content')!;
  expect(line.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-content-warnings#2.9] the warning line is hidden in print', async () => {
  const line = await shownNote();

  expect(computedStyles(794, 'print').displayed(line)).toBe(false);
});

// --- 2.7: paylaşılan taslak ---------------------------------------------------------------------

const TOKEN = 'paylasim-token';

function serveShared(item: Article) {
  on(`GET /api/draft-links/${TOKEN}`, () => json(200, { article: item }));
}

async function openShared() {
  serveShared({ ...article, draft: true });
  await open(`/draft/${TOKEN}`);
}

test('[add-content-warnings#2.7] a shared draft shows the same gate until the button is pressed', async () => {
  await openShared();

  const shown = await shownGate();
  expect(shown.textContent).toContain(article.title);
  expect(shown.textContent).toContain(author.username);
  expect(shown.textContent).toContain(WARNING);
  expect(pageText()).not.toContain(DESCRIPTION);
  expect(pageText()).not.toContain(BODY_TEXT);

  await accept();
  expect(gate()).toBeNull();
  expect(note()?.textContent).toContain(LABEL);
});

test('[add-content-warnings#2.7] the author is not asked on the own shared draft', async () => {
  const resolveSession = holdSession(jake);
  const gateSeen = watchGate();

  await openShared();
  await settle(300);
  await resolveSession();

  await shownBody();
  expect(gateSeen()).toBe(false);
  expect(note()?.textContent).toContain(LABEL);
});

// --- keep-warning-acceptance-after-publish ------------------------------------------------------

// Yayım `createdAt` değerini yeniler; `id` değişmez. Başlık ve `slug` da burada değişir.
const published: Article = {
  ...article,
  slug: 'yayimlanan-yazi',
  title: 'Yayımlanan yazı',
  createdAt: '2026-12-30T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
};

function publish(item: Article = published) {
  serve(item);
  serveShared(item);
}

// Bu işten önce verilmiş onayın tarayıcıdaki kaydı.
const acceptBefore = (createdAt: string, warning: string) =>
  localStorage.setItem(`contentWarningAccepted:${createdAt}`, warning);

async function shownWithoutGate() {
  await shownBody();
  expect(gate()).toBeNull();
}

test('[keep-warning-acceptance-after-publish#2.1] the id of the shared draft carries the acceptance to the published article', async () => {
  // `tsc --noEmit` paylaşılan taslak tipinde `id` alanını arar.
  const id: SharedArticle['id'] = article.id;
  serveShared({ ...article, id, draft: true });
  await open(`/draft/${TOKEN}`);
  await accept();

  publish();
  await openArticle(published);

  await shownWithoutGate();
});

test('[keep-warning-acceptance-after-publish#2.2] the draft link of the published article is not asked again either', async () => {
  await openShared();
  await accept();

  publish();
  await open(`/draft/${TOKEN}`);

  await shownWithoutGate();
  expect(address()).toBe(`/article/${published.slug}`);
});

test('[keep-warning-acceptance-after-publish#2.2] an acceptance on the article page survives a new createdAt', async () => {
  await openArticle();
  await accept();

  publish();
  await openArticle(published);

  await shownWithoutGate();
});

test('[keep-warning-acceptance-after-publish#2.2] an article with another id is asked even with the same createdAt', async () => {
  const other = { ...article, id: 3, slug: 'baska-yazi', title: 'Başka yazı' };
  serve(other);
  await openArticle();
  await accept();

  await openArticle(other);

  await shownGate();
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[keep-warning-acceptance-after-publish#2.2] a warning changed at publication is asked again', async () => {
  const changed = 'Şiddet anlatılıyor';
  await openShared();
  await accept();

  publish({ ...published, contentWarning: changed });
  await openArticle(published);

  expect((await shownGate()).textContent).toContain(changed);
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[keep-warning-acceptance-after-publish#2.3] an old acceptance on the article page is kept and survives a new createdAt', async () => {
  acceptBefore(article.createdAt, WARNING);
  await openArticle();
  await shownWithoutGate();
  await settle();

  publish();
  await openArticle(published);

  await shownWithoutGate();
});

test('[keep-warning-acceptance-after-publish#2.3] an old acceptance of a shared draft is kept after publication', async () => {
  acceptBefore(article.createdAt, WARNING);
  await openShared();
  await shownWithoutGate();
  await settle();

  publish();
  await openArticle(published);

  await shownWithoutGate();
});

test('[keep-warning-acceptance-after-publish#2.3] an old acceptance of another warning text does not count', async () => {
  acceptBefore(article.createdAt, 'Eski uyarı');
  await openShared();
  await shownGate();
  expect(pageText()).not.toContain(BODY_TEXT);

  publish();
  await openArticle(published);

  await shownGate();
  expect(pageText()).not.toContain(BODY_TEXT);
});

test('[keep-warning-acceptance-after-publish#2.3] the old record is ignored once the article has a newer acceptance', async () => {
  const changed = 'Şiddet anlatılıyor';
  acceptBefore(article.createdAt, WARNING);
  serve({ ...article, contentWarning: changed });
  await openArticle();
  await accept();

  serve(article);
  await openArticle();

  expect((await shownGate()).textContent).toContain(WARNING);
  expect(pageText()).not.toContain(BODY_TEXT);
});

// --- 2.8: okuma geçmişi -------------------------------------------------------------------------

const entry = (item: Article) => ({
  article: {
    slug: item.slug,
    title: item.title,
    author: { username: item.author.username },
    contentWarning: item.contentWarning,
  },
  readAt: '2026-12-29T12:00:00.000Z',
});

async function openHistory(items: Article[]) {
  signedIn(anna);
  on('GET /api/user/history', () =>
    json(200, { history: items.map(entry), historyCount: items.length, enabled: true }),
  );
  await open('/history');
  await eventually(() => expect(pageText()).toContain(items[0].title));
}

const rowOf = (item: Article) =>
  document.querySelector(`a[href="/article/${item.slug}"]`)!.closest('li')!;

test('[add-content-warnings#2.8] only the history row of a warned article shows the label', async () => {
  await openHistory([article, plain]);

  const label = rowOf(article).querySelector('.content-warning-label')!;
  expect(label).not.toBeNull();
  expect(label.textContent?.trim()).toBe(LABEL);
  expect(computedStyles().displayed(label)).toBe(true);
  expect(rowOf(plain).querySelector('.content-warning-label')).toBeNull();
});

test('[add-content-warnings#2.9] a 200 character warning without spaces wraps in a narrow history row', async () => {
  await openHistory([{ ...article, contentWarning: LONG_WARNING }]);

  const label = rowOf(article).querySelector('.content-warning-label')!;
  expect(label).not.toBeNull();
  expectWraps(label);
});
