// add-article-notes unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için satır sonu, sarma, koyu tema
// ve yazdırma, stil dosyasının sayfanın öğelerine uygulanmasıyla sınanır.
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

// Makalelerin yazarı jake'tir; anna ve bob okuyucudur.
const jake = user('jake');
const anna = user('anna');
const bob = user('bob');

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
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

const second = { ...dragon, slug: 'second-article', title: 'İkinci makale' };

const nextArticle = { ...dragon, slug: 'next-one', title: 'Sonraki makale başlığı' };

const notePath = (slug: string) => `/api/articles/${slug}/note`;

type ApiCall = { method: string; path: string; headers: Headers; body: any };
type Handler = (call: ApiCall) => Response | Promise<Response>;

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = () => Promise.reject(new TypeError('Failed to fetch'));

let calls: ApiCall[];
let routes: Record<string, Handler>;
// Anahtar: `<kullanıcı adı> <slug>`.
let notes: Map<string, string>;
let navigateTo: (path: string) => unknown;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const caller = (call: ApiCall) =>
  [jake, anna, bob].find((item) => call.headers.get('Authorization') === `Token ${item.token}`);

// `/api/articles/:slug/note` altındaki sahte API.
function noteApi(call: ApiCall): Response | undefined {
  const slug = /^\/api\/articles\/([^/]+)\/note$/.exec(call.path)?.[1];
  if (slug === undefined) return undefined;
  const owner = caller(call);
  if (!owner) return json(401, { errors: { token: ['is missing'] } });
  const key = `${owner.username} ${decodeURIComponent(slug)}`;
  if (call.method === 'GET') {
    const body = notes.get(key);
    return json(200, { note: body === undefined ? null : { body } });
  }
  if (call.method === 'PUT') {
    const body = call.body?.note?.body;
    if (typeof body !== 'string' || body.trim() === '') {
      return json(422, { errors: { body: ["can't be blank"] } });
    }
    if (body.length > 5000) {
      return json(422, { errors: { body: ['is too long (maximum is 5000 characters)'] } });
    }
    notes.set(key, body);
    return json(200, { note: { body } });
  }
  if (call.method === 'DELETE') {
    notes.delete(key);
    return new Response(null, { status: 204 });
  }
  return undefined;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  if (handler) return handler(call);
  return noteApi(call) ?? notFound();
}

function withArticle(article: Omit<typeof dragon, 'publishAt'> & { publishAt: string | null }) {
  const path = `/api/articles/${article.slug}`;
  on(`GET ${path}`, () => json(200, { article }));
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
}

beforeEach(() => {
  calls = [];
  routes = {};
  notes = new Map();
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  withArticle(dragon);
  withArticle(second);
  on(`GET /api/articles/${dragon.slug}/next`, () => json(200, { article: nextArticle }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
  // jsdom <dialog> yöntemlerini sağlamayabilir.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(account: User = anna) {
  localStorage.setItem('jwtToken', account.token);
  on('GET /api/user', () => json(200, { user: account }));
}

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    navigateTo = useNavigate();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

async function goTo(path: string) {
  await act(async () => {
    await navigateTo(path);
  });
}

const heading = () => document.querySelector('.article-page h1')?.textContent;

async function shownArticle(title: string) {
  await waitFor(() => expect(heading()).toBe(title));
}

async function openArticle(article: { slug: string; title: string } = dragon) {
  await renderApp(`/article/${article.slug}`);
  await shownArticle(article.title);
}

// Bekleyen cevapların ve ardından gelen çizimlerin bitmesini bekler.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const area = () => document.querySelector<HTMLElement>('.article-note');

// Butonların sırası önemli değildir.
const buttonNames = () =>
  Array.from(area()?.querySelectorAll('button') ?? [], (item) => item.textContent?.trim()).sort();

const button = (name: string) =>
  within(area()!).getByRole<HTMLButtonElement>('button', { name });

async function find(name: string) {
  await waitFor(() => expect(buttonNames()).toContain(name));
  return button(name);
}

const press = async (name: string) => fireEvent.click(await find(name));

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Notunuz' });
const queryField = () => screen.queryByRole('textbox', { name: 'Notunuz' });

const type = (value: string) => fireEvent.change(field(), { target: { value } });

const errors = () =>
  Array.from(area()?.querySelectorAll('.error-messages li') ?? [], (li) => li.textContent?.trim());

// Notun kayıtlı hali gösteriliyor: düzenleme alanı kapalı, metin ve iki buton görünür.
async function shownNote(text: string) {
  await waitFor(() => {
    expect(area()?.textContent).toContain(text);
    expect(queryField()).toBeNull();
    expect(buttonNames()).toEqual(['Notu Düzenle', 'Notu Sil']);
  });
}

async function emptyArea() {
  await waitFor(() => expect(buttonNames()).toEqual(['Not Ekle']));
  expect(queryField()).toBeNull();
}

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const PUT = `PUT ${notePath(dragon.slug)}`;
const GET = `GET ${notePath(dragon.slug)}`;
const DELETE = `DELETE ${notePath(dragon.slug)}`;

// --- 2.1: alanın yeri ve kimlere gösterildiği ---

test('[add-article-notes#2.1] a signed in reader without a note sees only Not Ekle', async () => {
  signedIn();
  await openArticle();

  await emptyArea();
  expect(area()!.textContent).toContain('Notum');
  expect(area()!.textContent).toContain('Bu notu yalnızca siz görürsünüz');
  expect(queryField()).toBeNull();
  expect(errors()).toEqual([]);
  expect(callsTo(GET)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-notes#2.1] the area is below the tags and above the next article', async () => {
  signedIn();
  await openArticle();
  await emptyArea();
  await waitFor(() => expect(document.querySelector('.next-article')).not.toBeNull());

  const tags = document.querySelector('.article-main .tag-list')!;
  const next = document.querySelector('.next-article')!;
  expect(tags.compareDocumentPosition(area()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(area()!.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('[add-article-notes#2.1] the author keeps their own note on their own article', async () => {
  notes.set(`anna ${dragon.slug}`, 'annanın notu');
  notes.set(`jake ${dragon.slug}`, 'yazarın notu');
  signedIn(jake);
  await openArticle();

  await shownNote('yazarın notu');
  expect(document.body.textContent).not.toContain('annanın notu');
});

test('[add-article-notes#2.1] a visitor has no note area', async () => {
  await openArticle();
  await settle();

  expect(area()).toBeNull();
});

test.each([
  { name: 'draft', publishAt: null },
  { name: 'scheduled draft', publishAt: '2027-01-15T10:00:00.000Z' },
])('[add-article-notes#2.1] a $name has no note area', async ({ publishAt }) => {
  withArticle({ ...dragon, draft: true, publishAt });
  signedIn(jake);
  await openArticle();
  await screen.findByRole('button', { name: 'Diğer işlemler' });
  await settle();

  expect(area()).toBeNull();
});

// --- 2.2: ekleme, düzenleme, silme, Vazgeç ---

test('[add-article-notes#2.2] a note is added and is still there after reopening', async () => {
  signedIn();
  await openArticle();

  await press('Not Ekle');
  expect(field().value).toBe('');
  expect(field().getAttribute('maxlength')).toBeNull();
  type('ilk satır\nikinci satır');
  await press('Notu Kaydet');

  await shownNote('ikinci satır');
  expect(callsTo(PUT)).toHaveLength(1);
  expect(callsTo(PUT)[0].body).toEqual({ note: { body: 'ilk satır\nikinci satır' } });
  expect(callsTo(PUT)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);

  cleanup();
  await openArticle();
  await shownNote('ikinci satır');
});

test('[add-article-notes#2.2] Vazgeç while adding sends nothing', async () => {
  signedIn();
  await openArticle();

  await press('Not Ekle');
  type('vazgeçilen metin');
  await press('Vazgeç');

  await emptyArea();
  expect(area()!.textContent).not.toContain('vazgeçilen metin');
  expect(callsTo(PUT)).toHaveLength(0);
});

test('[add-article-notes#2.2] editing starts from the saved text and saves the new one', async () => {
  notes.set(`anna ${dragon.slug}`, 'ilk not');
  signedIn();
  await openArticle();

  await press('Notu Düzenle');
  expect(field().value).toBe('ilk not');
  type('yeni metin');
  await press('Notu Kaydet');

  await shownNote('yeni metin');
  expect(area()!.textContent).not.toContain('ilk not');
  expect(callsTo(PUT)[0].body).toEqual({ note: { body: 'yeni metin' } });
});

test('[add-article-notes#2.2] Vazgeç while editing discards the change', async () => {
  notes.set(`anna ${dragon.slug}`, 'ilk not');
  signedIn();
  await openArticle();

  await press('Notu Düzenle');
  type('atılacak metin');
  await press('Vazgeç');

  await shownNote('ilk not');
  expect(area()!.textContent).not.toContain('atılacak metin');
  expect(callsTo(PUT)).toHaveLength(0);
  await press('Notu Düzenle');
  expect(field().value).toBe('ilk not');
});

test('[add-article-notes#2.2] Notu Sil deletes without asking', async () => {
  notes.set(`anna ${dragon.slug}`, 'silinecek not');
  signedIn();
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  await openArticle();

  await press('Notu Sil');

  await emptyArea();
  expect(area()!.textContent).not.toContain('silinecek not');
  expect(callsTo(DELETE)).toHaveLength(1);
  expect(callsTo(DELETE)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(confirm).not.toHaveBeenCalled();
  expect(document.querySelector('dialog[open]')).toBeNull();
  await press('Not Ekle');
  expect(field().value).toBe('');
});

// --- 2.2: hatalar ve süren istekler ---

test.each([
  {
    name: 'a too long text',
    text: 'a'.repeat(5001),
    handler: undefined,
    message: 'Metin en fazla 5000 karakter olabilir',
  },
  { name: 'a blank text', text: '  \n ', handler: undefined, message: 'Metin boş bırakılamaz' },
  { name: 'a server error', text: 'not', handler: serverError, message: 'İstek tamamlanamadı' },
  { name: 'a network error', text: 'not', handler: networkError, message: 'İstek tamamlanamadı' },
  {
    name: 'an article deleted meanwhile',
    text: 'not',
    handler: notFound,
    message: 'Makale bulunamadı',
  },
])(
  '[add-article-notes#2.2] saving with $name shows the error and keeps the text',
  async ({ text, handler, message }) => {
    signedIn();
    if (handler) on(PUT, handler);
    await openArticle();

    await press('Not Ekle');
    type(text);
    await press('Notu Kaydet');

    await waitFor(() => expect(errors()).toEqual([message]));
    expect(area()!.querySelector('.error-messages')).not.toBeNull();
    expect(field().value).toBe(text);
    await waitFor(() => expect(button('Notu Kaydet').disabled).toBe(false));
  },
);

test('[add-article-notes#2.2] the error goes away when saving succeeds', async () => {
  signedIn();
  on(PUT, serverError);
  await openArticle();
  await press('Not Ekle');
  type('kalıcı metin');
  await press('Notu Kaydet');
  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));
  await waitFor(() => expect(button('Notu Kaydet').disabled).toBe(false));

  delete routes[PUT];
  await press('Notu Kaydet');

  await shownNote('kalıcı metin');
  expect(errors()).toEqual([]);
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-article-notes#2.2] deleting with $name keeps the note', async ({ handler }) => {
  notes.set(`anna ${dragon.slug}`, 'duran not');
  signedIn();
  on(DELETE, handler);
  await openArticle();

  await press('Notu Sil');

  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));
  expect(area()!.textContent).toContain('duran not');
  await waitFor(() => expect(button('Notu Sil').disabled).toBe(false));
  expect(buttonNames()).toEqual(['Notu Düzenle', 'Notu Sil']);
});

test.each([
  { name: 'a server error', handler: serverError },
  { name: 'a network error', handler: networkError },
])('[add-article-notes#2.2] loading with $name offers no Not Ekle', async ({ handler }) => {
  signedIn();
  on(GET, handler);
  await openArticle();

  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));
  expect(buttonNames()).not.toContain('Not Ekle');
  expect(queryField()).toBeNull();
});

// 404: not tutulabilecek bir makale yoktur; sayfada hata gösterilmez.
test.each([
  { name: 'a JSON body', handler: notFound },
  { name: 'a plain body', handler: () => new Response('not found', { status: 404 }) },
])('[add-article-notes#2.2] a 404 with $name on loading stays quiet', async ({ handler }) => {
  signedIn();
  on(GET, handler);
  await openArticle();
  await waitFor(() => expect(callsTo(GET).length).toBeGreaterThan(0));
  await settle();

  expect(document.querySelector('.error-messages')).toBeNull();
  expect(buttonNames()).not.toContain('Not Ekle');
});

test('[add-article-notes#2.2] the buttons are disabled while saving', async () => {
  signedIn();
  const pending = deferred();
  on(PUT, () => pending.promise);
  await openArticle();
  await press('Not Ekle');
  type('bekleyen not');

  await press('Notu Kaydet');

  await waitFor(() => expect(button('Notu Kaydet').disabled).toBe(true));
  expect(button('Vazgeç').disabled).toBe(true);
  fireEvent.click(button('Notu Kaydet'));
  expect(callsTo(PUT)).toHaveLength(1);

  await act(async () => pending.resolve(json(200, { note: { body: 'bekleyen not' } })));
  await shownNote('bekleyen not');
  expect(button('Notu Düzenle').disabled).toBe(false);
  expect(button('Notu Sil').disabled).toBe(false);
});

test('[add-article-notes#2.2] the buttons are disabled while deleting', async () => {
  notes.set(`anna ${dragon.slug}`, 'silinen not');
  signedIn();
  const pending = deferred();
  on(DELETE, () => pending.promise);
  await openArticle();

  await press('Notu Sil');

  await waitFor(() => expect(button('Notu Sil').disabled).toBe(true));
  expect(button('Notu Düzenle').disabled).toBe(true);
  fireEvent.click(button('Notu Sil'));
  expect(callsTo(DELETE)).toHaveLength(1);

  await act(async () => pending.resolve(new Response(null, { status: 204 })));
  await emptyArea();
  expect(button('Not Ekle').disabled).toBe(false);
});

// --- 2.3: makale ya da oturum değişince ---

test('[add-article-notes#2.3] another article shows its own note, not the open editor', async () => {
  notes.set(`anna ${dragon.slug}`, 'ejderha notu');
  notes.set(`anna ${second.slug}`, 'ikinci yazının notu');
  signedIn();
  await openArticle();
  await press('Notu Düzenle');
  type('yarım kalan metin');

  await goTo(`/article/${second.slug}`);
  await shownArticle(second.title);

  await shownNote('ikinci yazının notu');
  expect(document.body.textContent).not.toContain('ejderha notu');
  expect(document.body.textContent).not.toContain('yarım kalan metin');
});

test('[add-article-notes#2.3] an error does not follow to another article', async () => {
  signedIn();
  on(PUT, serverError);
  await openArticle();
  await press('Not Ekle');
  type('kaydedilemeyen');
  await press('Notu Kaydet');
  await waitFor(() => expect(errors()).toEqual(['İstek tamamlanamadı']));

  await goTo(`/article/${second.slug}`);
  await shownArticle(second.title);

  await emptyArea();
  expect(errors()).toEqual([]);
});

test('[add-article-notes#2.3] a late note of the previous article is not shown', async () => {
  signedIn();
  const pending = deferred();
  on(GET, () => pending.promise);
  await openArticle();
  await waitFor(() => expect(callsTo(GET).length).toBeGreaterThan(0));

  await goTo(`/article/${second.slug}`);
  await shownArticle(second.title);
  await emptyArea();
  await act(async () => pending.resolve(json(200, { note: { body: 'geç gelen not' } })));
  await settle();

  await emptyArea();
  expect(document.body.textContent).not.toContain('geç gelen not');
});

test('[add-article-notes#2.3] a late save of the previous article is not shown', async () => {
  signedIn();
  const pending = deferred();
  on(PUT, () => pending.promise);
  await openArticle();
  await press('Not Ekle');
  type('önceki yazının notu');
  await press('Notu Kaydet');
  await waitFor(() => expect(callsTo(PUT)).toHaveLength(1));

  await goTo(`/article/${second.slug}`);
  await shownArticle(second.title);
  await emptyArea();
  await act(async () => pending.resolve(json(200, { note: { body: 'önceki yazının notu' } })));
  await settle();

  await emptyArea();
  expect(document.body.textContent).not.toContain('önceki yazının notu');
});

test('[add-article-notes#2.3] signing out and in as another user never shows the old note', async () => {
  notes.set(`anna ${dragon.slug}`, 'yalnız annanın notu');
  signedIn();
  await openArticle();
  await shownNote('yalnız annanın notu');

  await goTo('/settings');
  fireEvent.click(await screen.findByRole('button', { name: 'Çıkış Yap' }, { timeout: 3000 }));
  await waitFor(() => expect(localStorage.getItem('jwtToken')).toBeNull());

  await goTo(`/article/${dragon.slug}`);
  await shownArticle(dragon.title);
  await settle();
  expect(area()).toBeNull();
  expect(document.body.textContent).not.toContain('yalnız annanın notu');

  on('POST /api/users/login', () => json(200, { user: bob }));
  on('GET /api/user', () => json(200, { user: bob }));
  await goTo('/login');
  fireEvent.change(await screen.findByPlaceholderText('E-posta', {}, { timeout: 3000 }), {
    target: { value: bob.email },
  });
  fireEvent.change(screen.getByPlaceholderText('Şifre'), { target: { value: 'password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));
  await waitFor(() => expect(localStorage.getItem('jwtToken')).toBe(bob.token));

  // bob'un cevabı gelmeden de anna'nın notu görünmez.
  const pending = deferred();
  on(GET, () => pending.promise);
  await goTo(`/article/${dragon.slug}`);
  await shownArticle(dragon.title);
  await waitFor(() =>
    expect(callsTo(GET).at(-1)?.headers.get('Authorization')).toBe(`Token ${bob.token}`),
  );
  expect(document.body.textContent).not.toContain('yalnız annanın notu');

  await act(async () => pending.resolve(json(200, { note: null })));
  await emptyArea();
  expect(document.body.textContent).not.toContain('yalnız annanın notu');
});

// --- 2.4: görünüm ---

const MARKUP = '<b>kalın</b>';
const LONG = 'x'.repeat(300);

type Styles = ReturnType<typeof computedStyles>;

function inherited(styles: Styles, element: Element, ...properties: string[]): string | undefined {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
    // Tarayıcının `pre` için varsayılanı.
    if (properties.includes('white-space') && node.tagName === 'PRE') return 'pre';
  }
  return undefined;
}

// Ekranda görüneceği gibi satırlar: `white-space`, `<br>` ve blok öğeler hesaba katılır.
function renderedText(styles: Styles, node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const space = inherited(styles, node.parentElement!, 'white-space') ?? 'normal';
    const text = node.textContent ?? '';
    return /^(pre|break-spaces)/.test(space) ? text : text.replace(/\s+/g, ' ');
  }
  const element = node as Element;
  if (element.tagName === 'BR') return '\n';
  const inner = Array.from(element.childNodes, (child) => renderedText(styles, child)).join('');
  const display = styles.value(element, 'display');
  const block = display ? display === 'block' : /^(P|DIV|LI|PRE)$/.test(element.tagName);
  return block ? `\n${inner}\n` : inner;
}

// Metni içeren en içteki not öğesi.
function holder(text: string): Element {
  const found = Array.from(area()!.querySelectorAll('*')).filter(
    (element) =>
      element.textContent!.includes(text) &&
      !Array.from(element.children).some((child) => child.textContent!.includes(text)),
  );
  expect(found, text.slice(0, 20)).toHaveLength(1);
  return found[0];
}

function shown(styles: Styles, element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (styles.value(node, 'display') === 'none') return false;
  }
  return styles.value(element, 'visibility') !== 'hidden';
}

async function openStyledNote() {
  notes.set(`anna ${dragon.slug}`, `${MARKUP}\n${LONG}`);
  signedIn();
  await openArticle();
  await shownNote(LONG);
}

test('[add-article-notes#2.4] the note is shown as plain text with its line breaks', async () => {
  await openStyledNote();

  expect(area()!.textContent).toContain(MARKUP);
  expect(area()!.querySelector('b')).toBeNull();
  const lines = renderedText(computedStyles(360), area()!);
  expect(lines).toMatch(/<b>kalın<\/b>[ \t]*\n\s*x{300}/);
});

test('[add-article-notes#2.4] a long word wraps on a narrow screen', async () => {
  await openStyledNote();

  const styles = computedStyles(360);
  const element = holder(LONG);

  expect(
    /anywhere|break-word/.test(inherited(styles, element, 'overflow-wrap', 'word-wrap') ?? '') ||
      /break-all|break-word/.test(inherited(styles, element, 'word-break') ?? ''),
  ).toBe(true);
  expect(inherited(styles, element, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
});

test('[add-article-notes#2.4] the note is readable in the dark theme', async () => {
  await openStyledNote();
  document.documentElement.setAttribute('data-theme', 'dark');

  const styles = computedStyles(1280);
  const element = holder(MARKUP);

  expect(
    contrast(styles.color(element), styles.visibleBackground(element)),
  ).toBeGreaterThanOrEqual(4.5);
});

test('[add-article-notes#2.4] the note area is shown on screen but not printed', async () => {
  await openStyledNote();

  expect(shown(computedStyles(1280), area()!)).toBe(true);
  expect(shown(computedStyles(794, 'print'), area()!)).toBe(false);

  await press('Notu Düzenle');
  expect(shown(computedStyles(794, 'print'), area()!)).toBe(false);
});
