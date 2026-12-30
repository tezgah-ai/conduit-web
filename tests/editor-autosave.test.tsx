// add-editor-autosave unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden; kopya modülüne ise `src/editorDrafts` üzerinden erişir:
//
//   type EditorDraft = { title, description, body: string; tagList: string[];
//                        series: string; publishAt: string }   // publishAt: alanın yerel değeri
//   readDraft(token, id?: number): EditorDraft | null          // id (`article.id`) yoksa yeni makale
//   writeDraft(token, id: number | undefined, draft): void
//   removeDraft(token, id?: number): void
//   removeAccountDrafts(token): void                           // hesabın bütün kopyaları
//
// Kopyanın localStorage'daki anahtarı ve biçimi modüle aittir; testler bunlara bakmaz. Tek istisna
// keep-draft-copy-after-publish testleridir: kullanıcıların tarayıcısında bugün duran kopyayı
// (`editorDraft:<sub>:<createdAt | new>`, JSON) hazır koyarlar.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// `signature` aynı hesabın farklı oturum token'larını ayırır.
const makeToken = (sub: string, signature = 'signature') =>
  `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub, exp: 4102444800 })}.${signature}`;

const makeUser = (username: string, token: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token,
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

const jake = makeUser('jake', makeToken('1'));
// Kimliği "1" ile başlar: ön ek eşleşmesiyle silme yapılmadığını da gösterir.
const anna = makeUser('anna', makeToken('12'));

type TestUser = typeof jake;

const CREATED = '2026-12-25T10:00:00.000Z';
const OTHER_CREATED = '2026-12-26T10:00:00.000Z';
const ID = 7;
const OTHER_ID = 8;

const dragon = {
  id: ID,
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const typed = {
  title: 'Yarım kalan başlık',
  description: 'Yarım kalan açıklama',
  body: 'Yarım kalan gövde',
  tagList: ['otomatik'],
  series: 'Gece notları',
  publishAt: '2027-01-15T09:30',
};

const empty = { title: '', description: '', body: '', tagList: [], series: '', publishAt: '' };

const dragonValues = {
  title: dragon.title,
  description: dragon.description,
  body: dragon.body,
  tagList: dragon.tagList,
  series: '',
  publishAt: '',
};

const drafts = () => import('../src/editorDrafts');

// Kaynak yokken editörün yazdığı kopyada `sources` boş dizi de olabilir, hiç olmayabilir de.
// Aynısı boş içerik uyarısı için de geçerlidir.
function withoutNoSources(draft: object | null) {
  if (!draft) return draft;
  const result = { ...draft } as { sources?: unknown[]; contentWarning?: string };
  if (result.sources?.length === 0) delete result.sources;
  if (result.contentWarning === '') delete result.contentWarning;
  return result;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (body: any) => Response | Promise<Response>;

let routes: Record<string, Handler>;
let users: TestUser[];
let sent: { route: string; article: any }[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  if (route === 'GET /api/user') {
    const authorization = new Headers(init?.headers).get('Authorization');
    const user = users.find((item) => `Token ${item.token}` === authorization);
    return user ? json(200, { user }) : json(401, { errors: { token: ['is invalid'] } });
  }
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  if (body?.article) sent.push({ route, article: body.article });
  return routes[route]?.(body) ?? json(404, { errors: { article: ['not found'] } });
}

const saved =
  (status: number, slug = dragon.slug): Handler =>
  (body) =>
    json(status, { article: { ...dragon, ...body.article, slug } });

function serveArticle(overrides: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...overrides };
  routes[`GET /api/articles/${article.slug}`] = () => json(200, { article });
  return article;
}

beforeEach(() => {
  sent = [];
  users = [jake, anna];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user/series': () => json(200, { series: [] }),
    'POST /api/articles': saved(201),
    [`PUT /api/articles/${dragon.slug}`]: saved(200),
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openApp(path: string, user: TestUser) {
  cleanup();
  localStorage.setItem('jwtToken', user.token);
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    const navigate = useNavigate();
    return (
      <>
        <output data-testid="location">{useLocation().pathname}</output>
        <button type="button" data-testid="leave" onClick={() => navigate('/')}>
          ayrıl
        </button>
      </>
    );
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

// Sayfayı (yeniden) açar: önceki render kaldırılır, localStorage kalır.
async function openEditor(path = '/editor', user: TestUser = jake) {
  await openApp(path, user);
  await waitFor(() => expect(document.querySelector('input[name="title"]')).not.toBeNull());
  await act(async () => {});
}

const openArticle = (user: TestUser = jake) => openEditor(`/editor/${dragon.slug}`, user);

const address = () => screen.getByTestId('location').textContent;

function field(selector: string) {
  const element = document.querySelector<HTMLInputElement>(selector);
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

const fill = (name: keyof typeof FIELDS, value: string) =>
  fireEvent.change(field(FIELDS[name]), { target: { value } });

const valueOf = (name: keyof typeof FIELDS) => field(FIELDS[name]).value;

function addTag(tag: string) {
  fill('tag', tag);
  fireEvent.keyDown(field(FIELDS.tag), { key: 'Enter', code: 'Enter' });
}

const shownTags = () =>
  Array.from(document.querySelectorAll('.tag-list .tag-pill'), (pill) => pill.textContent?.trim());

function removeTag(tag: string) {
  const icon = Array.from(document.querySelectorAll('.tag-list .ion-close-round')).find(
    (element) => element.parentElement?.textContent?.trim() === tag,
  );
  expect(icon, `"${tag}" etiketinin silme ikonu`).toBeTruthy();
  fireEvent.click(icon!);
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const click = (name: string) => fireEvent.click(button(name));

const WARNING = 'Kaydedilmemiş yazın var';
const warning = () => screen.queryByText(WARNING);
const findWarning = () => screen.findByText(WARNING);

const isDisabled = (element: Element) =>
  (element as HTMLInputElement).disabled || element.closest('fieldset[disabled]') !== null;

const PUBLISH_BUTTONS = ['Makaleyi Yayımla', 'Taslak Kaydet', 'Makaleyi Zamanla'];

// Oturum token'ı dışında localStorage'da duran her şey.
const storedText = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!)
    .filter((key) => key !== 'jwtToken')
    .map((key) => localStorage.getItem(key))
    .join('\n');

// Yazılan en geç 1 saniye içinde saklanır (`waitFor`'un süresi).
const persisted = (text: string) =>
  waitFor(() => expect(storedText()).toContain(text), { timeout: 1000 });

async function typeAndLeave(user: TestUser = jake) {
  await openEditor('/editor', user);
  fill('title', typed.title);
  fill('body', typed.body);
  await persisted(typed.body);
  cleanup();
}

// ---------------------------------------------------------------------------------------------
// 1.1: kopya modülü
// ---------------------------------------------------------------------------------------------

test('[add-editor-autosave#1.1] a written draft is read back and can be removed', async () => {
  const { readDraft, writeDraft, removeDraft } = await drafts();
  expect(readDraft(jake.token)).toBeNull();

  writeDraft(jake.token, undefined, typed);
  expect(readDraft(jake.token)).toEqual(typed);

  writeDraft(jake.token, undefined, { ...typed, title: 'Son yazan' });
  expect(readDraft(jake.token)).toEqual({ ...typed, title: 'Son yazan' });

  removeDraft(jake.token);
  expect(readDraft(jake.token)).toBeNull();
});

test('[add-editor-autosave#1.1] drafts are separate per article and per account id', async () => {
  const { readDraft, writeDraft, removeDraft } = await drafts();

  writeDraft(jake.token, undefined, typed);
  writeDraft(jake.token, ID, { ...typed, title: 'Birinci makale' });

  expect(readDraft(jake.token)).toEqual(typed);
  expect(readDraft(jake.token, ID)?.title).toBe('Birinci makale');
  expect(readDraft(jake.token, OTHER_ID)).toBeNull();
  expect(readDraft(anna.token)).toBeNull();
  expect(readDraft(anna.token, ID)).toBeNull();
  // Aynı hesabın yeni oturum token'ı aynı kopyayı bulur.
  expect(readDraft(makeToken('1', 'yeni-oturum'), ID)?.title).toBe('Birinci makale');

  removeDraft(jake.token, ID);
  expect(readDraft(jake.token, ID)).toBeNull();
  expect(readDraft(jake.token)).toEqual(typed);
});

test('[add-editor-autosave#1.1] removeAccountDrafts removes only that account’s drafts', async () => {
  const { readDraft, writeDraft, removeAccountDrafts } = await drafts();
  writeDraft(jake.token, undefined, typed);
  writeDraft(jake.token, ID, typed);
  writeDraft(jake.token, OTHER_ID, typed);
  writeDraft(anna.token, undefined, typed);
  writeDraft(anna.token, ID, typed);
  localStorage.setItem('baska-ayar', 'kalır');

  removeAccountDrafts(jake.token);

  expect(readDraft(jake.token)).toBeNull();
  expect(readDraft(jake.token, ID)).toBeNull();
  expect(readDraft(jake.token, OTHER_ID)).toBeNull();
  expect(readDraft(anna.token)).toEqual(typed);
  expect(readDraft(anna.token, ID)).toEqual(typed);
  expect(localStorage.getItem('baska-ayar')).toBe('kalır');
});

// Saklanan JSON'da `from`'a eşit olan değeri `to` ile değiştirir; biçimin kalanına dokunmaz.
function replaceValue(node: unknown, from: unknown, to: unknown): unknown {
  if (JSON.stringify(node) === JSON.stringify(from)) return to;
  if (Array.isArray(node)) return node.map((item) => replaceValue(item, from, to));
  if (node !== null && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, replaceValue(value, from, to)]),
    );
  }
  return node;
}

test('[add-editor-autosave#1.1] an unparsable or wrongly typed draft is ignored', async () => {
  const { readDraft, writeDraft } = await drafts();
  writeDraft(jake.token, undefined, typed);
  const keys = Object.keys(localStorage);
  expect(keys.length).toBeGreaterThan(0);
  const originals = keys.map((key) => [key, localStorage.getItem(key)!] as const);

  for (const garbage of ['{bozuk', 'null', '42', '"metin"', '[]', '{}']) {
    for (const key of keys) localStorage.setItem(key, garbage);
    expect(readDraft(jake.token), garbage).toBeNull();
  }

  const wrong: [unknown, unknown][] = [
    [typed.title, 42],
    [typed.description, null],
    [typed.body, {}],
    [typed.tagList, 'otomatik'],
    [typed.tagList, [1]],
    [typed.series, ['seri']],
    [typed.publishAt, 5],
  ];
  for (const [from, to] of wrong) {
    for (const [key, value] of originals) {
      localStorage.setItem(key, JSON.stringify(replaceValue(JSON.parse(value), from, to)));
    }
    expect(readDraft(jake.token), `${JSON.stringify(from)} -> ${JSON.stringify(to)}`).toBeNull();
  }
});

test('[add-editor-autosave#1.1] a throwing localStorage does not break the module', async () => {
  const { readDraft, writeDraft, removeDraft, removeAccountDrafts } = await drafts();
  writeDraft(jake.token, undefined, typed);
  const fail = () => {
    throw new DOMException('kapalı', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(fail);

  expect(() => writeDraft(jake.token, undefined, typed)).not.toThrow();
  expect(readDraft(jake.token)).toBeNull();
  expect(() => removeDraft(jake.token)).not.toThrow();
  expect(() => removeAccountDrafts(jake.token)).not.toThrow();
});

test('[add-editor-autosave#1.1] the editor keeps working when the storage is full', async () => {
  const original = Storage.prototype.setItem;
  await openEditor();
  const full = () => {
    throw new DOMException('dolu', 'QuotaExceededError');
  };
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (key === 'jwtToken' || key === 'readerId') original.call(this, key, value);
    else full();
  });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(full);

  fill('title', typed.title);
  fill('body', typed.body);
  expect(valueOf('title')).toBe(typed.title);
  expect(valueOf('body')).toBe(typed.body);
  await waitFor(() => expect(set).toHaveBeenCalled(), { timeout: 1000 });
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  expect(sent).toHaveLength(1);
});

test('[add-editor-autosave#1.1] the draft is still found after the username changes', async () => {
  await typeAndLeave();
  const renamed = makeUser('jakob', makeToken('1', 'yeni-oturum'));
  users = [renamed];

  await openEditor('/editor', renamed);

  expect(await findWarning()).not.toBeNull();
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[add-editor-autosave#1.1] an article draft follows the article id, not the slug', async () => {
  serveArticle();
  await openArticle();
  fill('body', typed.body);
  await persisted(typed.body);
  cleanup();

  // Aynı adrese sahip başka bir makale bu kopyayı görmez.
  serveArticle({ id: OTHER_ID, createdAt: OTHER_CREATED, updatedAt: OTHER_CREATED });
  await openArticle();
  expect(warning()).toBeNull();

  // Adresi değişen aynı makale kopyasını bulur.
  serveArticle({ slug: 'yeni-adres' });
  await openEditor('/editor/yeni-adres');
  expect(await findWarning()).not.toBeNull();
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

// ---------------------------------------------------------------------------------------------
// 1.2: yazarken saklama
// ---------------------------------------------------------------------------------------------

test('[add-editor-autosave#1.2] all six values are stored as they are typed', async () => {
  const { readDraft } = await drafts();
  await openEditor();

  const stored = () => withoutNoSources(readDraft(jake.token));

  fill('title', typed.title);
  await waitFor(() => expect(stored()).toEqual({ ...empty, title: typed.title }));

  fill('description', typed.description);
  fill('body', typed.body);
  addTag(typed.tagList[0]);
  fill('series', typed.series);
  fill('publishAt', typed.publishAt);
  await waitFor(() => expect(stored()).toEqual(typed));

  removeTag(typed.tagList[0]);
  await waitFor(() => expect(stored()).toEqual({ ...typed, tagList: [] }));
});

test('[add-editor-autosave#1.2] each value on its own is enough to store a draft', async () => {
  const { readDraft, removeDraft } = await drafts();
  const changes: [() => void, object][] = [
    [() => fill('description', typed.description), { description: typed.description }],
    [() => fill('body', typed.body), { body: typed.body }],
    [() => addTag(typed.tagList[0]), { tagList: typed.tagList }],
    [() => fill('series', typed.series), { series: typed.series }],
    [() => fill('publishAt', typed.publishAt), { publishAt: typed.publishAt }],
  ];

  for (const [change, expected] of changes) {
    cleanup();
    removeDraft(jake.token);
    await openEditor();
    change();
    await waitFor(() =>
      expect(withoutNoSources(readDraft(jake.token))).toEqual({ ...empty, ...expected }),
    );
  }
});

test('[add-editor-autosave#1.2] the draft is removed when every value is back to its opening value', async () => {
  const { readDraft } = await drafts();
  serveArticle();
  await openArticle();
  expect(readDraft(jake.token, ID)).toBeNull();

  fill('body', typed.body);
  addTag('ikinci');
  await waitFor(() =>
    expect(withoutNoSources(readDraft(jake.token, ID))).toEqual({
      ...dragonValues,
      body: typed.body,
      tagList: [...dragon.tagList, 'ikinci'],
    }),
  );
  // Düzenlemenin kopyası yeni makaleninkine yazılmaz.
  expect(readDraft(jake.token)).toBeNull();

  fill('body', dragon.body);
  await waitFor(() => expect(readDraft(jake.token, ID)?.body).toBe(dragon.body));
  removeTag('ikinci');
  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
});

test('[add-editor-autosave#1.2] text waiting in the tag field is not stored', async () => {
  const { readDraft } = await drafts();
  await openEditor();

  fill('tag', 'henüz-eklenmedi');
  expect(readDraft(jake.token)).toBeNull();

  fill('title', typed.title);
  await waitFor(() =>
    expect(withoutNoSources(readDraft(jake.token))).toEqual({ ...empty, title: typed.title }),
  );
  expect(storedText()).not.toContain('henüz-eklenmedi');
});

// ---------------------------------------------------------------------------------------------
// 1.3: uyarı
// ---------------------------------------------------------------------------------------------

test('[add-editor-autosave#1.3] a stored draft shows the warning and locks the form', async () => {
  const { writeDraft, readDraft } = await drafts();
  writeDraft(jake.token, undefined, typed);

  await openEditor();

  expect(await findWarning()).not.toBeNull();
  expect(isDisabled(button('Geri getir'))).toBe(false);
  expect(isDisabled(button('At'))).toBe(false);
  for (const selector of Object.values(FIELDS)) {
    expect(isDisabled(field(selector)), selector).toBe(true);
  }
  for (const name of PUBLISH_BUTTONS) expect(isDisabled(button(name)), name).toBe(true);
  expect(valueOf('title')).toBe('');
  expect(readDraft(jake.token)).toEqual(typed);
});

test('[add-editor-autosave#1.3] existing tags cannot be removed before a choice', async () => {
  const { writeDraft, readDraft } = await drafts();
  const draft = { ...dragonValues, body: typed.body };
  writeDraft(jake.token, ID, draft);
  serveArticle();

  await openArticle();
  await findWarning();
  removeTag(dragon.tagList[0]);

  expect(shownTags()).toEqual(dragon.tagList);
  expect(valueOf('body')).toBe(dragon.body);
  expect(readDraft(jake.token, ID)).toEqual(draft);
});

test('[add-editor-autosave#1.3] "Geri getir" fills every field and unlocks the form', async () => {
  const { writeDraft, readDraft } = await drafts();
  writeDraft(jake.token, undefined, typed);
  await openEditor();
  await findWarning();

  click('Geri getir');

  await waitFor(() => expect(warning()).toBeNull());
  for (const name of ['title', 'description', 'body', 'series', 'publishAt'] as const) {
    expect(valueOf(name), name).toBe(typed[name]);
  }
  expect(shownTags()).toEqual(typed.tagList);
  for (const selector of Object.values(FIELDS)) {
    expect(isDisabled(field(selector)), selector).toBe(false);
  }
  for (const name of PUBLISH_BUTTONS) expect(isDisabled(button(name)), name).toBe(false);
  expect(withoutNoSources(readDraft(jake.token))).toEqual(typed);
});

test('[add-editor-autosave#1.3] "At" deletes the draft and leaves the opening values', async () => {
  const { writeDraft, readDraft } = await drafts();
  writeDraft(jake.token, ID, { ...dragonValues, body: typed.body });
  serveArticle();
  await openArticle();
  await findWarning();

  click('At');

  await waitFor(() => expect(warning()).toBeNull());
  expect(valueOf('body')).toBe(dragon.body);
  expect(shownTags()).toEqual(dragon.tagList);
  expect(isDisabled(field(FIELDS.body))).toBe(false);
  expect(isDisabled(button('Makaleyi Yayımla'))).toBe(false);
  expect(readDraft(jake.token, ID)).toBeNull();
});

test('[add-editor-autosave#1.3] a draft equal to the form values is removed without a warning', async () => {
  const { writeDraft, readDraft } = await drafts();
  writeDraft(jake.token, ID, dragonValues);
  serveArticle();

  await openArticle();

  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
  expect(warning()).toBeNull();
  expect(isDisabled(field(FIELDS.body))).toBe(false);
});

test.each(['light', 'dark'])(
  '[add-editor-autosave#1.3] the warning is readable and its buttons are 44px high (%s)',
  async (theme) => {
    const { writeDraft } = await drafts();
    writeDraft(jake.token, undefined, typed);
    await openEditor();
    const text = await findWarning();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    for (const element of [text, button('Geri getir'), button('At')]) {
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        element.textContent ?? '',
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const element of [button('Geri getir'), button('At')]) {
      expect(
        Math.max(styles.length(element, 'min-height'), styles.length(element, 'height')),
        element.textContent ?? '',
      ).toBeGreaterThanOrEqual(44);
    }
  },
);

// ---------------------------------------------------------------------------------------------
// 1.4: kayıttan sonra
// ---------------------------------------------------------------------------------------------

async function fillNewArticle() {
  const { readDraft } = await drafts();
  await openEditor();
  fill('title', typed.title);
  fill('description', typed.description);
  fill('body', typed.body);
  await waitFor(() => expect(readDraft(jake.token)?.body).toBe(typed.body));
  return readDraft;
}

test.each(['Makaleyi Yayımla', 'Taslak Kaydet'])(
  '[add-editor-autosave#1.4] a successful "%s" removes the draft',
  async (name) => {
    const readDraft = await fillNewArticle();

    click(name);

    await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
    await waitFor(() => expect(readDraft(jake.token)).toBeNull());
  },
);

test('[add-editor-autosave#1.4] a successful scheduling removes the draft', async () => {
  const readDraft = await fillNewArticle();
  fill('publishAt', typed.publishAt);

  click('Makaleyi Zamanla');

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  expect(sent[0].article.publishAt).toBe(new Date(typed.publishAt).toISOString());
  await waitFor(() => expect(readDraft(jake.token)).toBeNull());
});

test('[add-editor-autosave#1.4] saving an article removes only its own draft, even if the slug changes', async () => {
  const { readDraft, writeDraft } = await drafts();
  writeDraft(jake.token, undefined, typed);
  serveArticle();
  routes[`PUT /api/articles/${dragon.slug}`] = saved(200, 'yeni-adres');
  await openArticle();
  fill('title', typed.title);
  await waitFor(() => expect(readDraft(jake.token, ID)?.title).toBe(typed.title));

  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe('/article/yeni-adres'));
  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
  expect(readDraft(jake.token)).toEqual(typed);
});

test('[add-editor-autosave#1.4] the draft is removed even if the page was left before the response', async () => {
  let respond!: (response: Response) => void;
  routes['POST /api/articles'] = () => new Promise<Response>((resolve) => (respond = resolve));
  const readDraft = await fillNewArticle();

  click('Makaleyi Yayımla');
  await waitFor(() => expect(sent).toHaveLength(1));
  // Cevap gelmeden kopya silinmez.
  expect(readDraft(jake.token)?.body).toBe(typed.body);

  fireEvent.click(screen.getByTestId('leave'));
  await waitFor(() => expect(document.querySelector('.editor-page')).toBeNull());
  await act(async () => respond(json(201, { article: { ...dragon, ...sent[0].article } })));

  await waitFor(() => expect(readDraft(jake.token)).toBeNull());
});

test.each<[string, Handler]>([
  ['a rejected save', () => json(422, { errors: { description: ["can't be blank"] } })],
  ['a network error', () => Promise.reject(new TypeError('network error'))],
  ['a server error without JSON', () => new Response('hata', { status: 500 })],
])('[add-editor-autosave#1.4] %s keeps the draft', async (_name, handler) => {
  routes['POST /api/articles'] = handler;
  const readDraft = await fillNewArticle();

  click('Makaleyi Yayımla');

  await waitFor(() => expect(document.querySelector('.error-messages li')).not.toBeNull());
  expect(readDraft(jake.token)?.body).toBe(typed.body);
  await openEditor();
  expect(await findWarning()).not.toBeNull();
});

// ---------------------------------------------------------------------------------------------
// 1.5: hesap silme ve çıkış
// ---------------------------------------------------------------------------------------------

async function openSettingsWithDrafts() {
  const module = await drafts();
  module.writeDraft(jake.token, undefined, typed);
  module.writeDraft(jake.token, ID, typed);
  module.writeDraft(anna.token, undefined, typed);
  routes['DELETE /api/user'] = (body) =>
    body.user.password === 'jakejake'
      ? new Response(null, { status: 204 })
      : json(422, { errors: { password: ['is invalid'] } });
  await openApp('/settings', jake);
  await waitFor(() => expect(field('input[name="username"]').value).toBe(jake.username));
  return module;
}

function deleteAccount(password: string) {
  fireEvent.change(field('input[name="currentPassword"]'), { target: { value: password } });
  click('Hesabı Sil');
}

test('[add-editor-autosave#1.5] deleting the account removes all of its drafts in this browser', async () => {
  const { readDraft } = await openSettingsWithDrafts();

  deleteAccount('jakejake');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(readDraft(jake.token)).toBeNull());
  expect(readDraft(jake.token, ID)).toBeNull();
  expect(readDraft(anna.token)).toEqual(typed);
});

test('[add-editor-autosave#1.5] a failed account deletion keeps the drafts', async () => {
  const { readDraft } = await openSettingsWithDrafts();

  deleteAccount('yanlis');

  await waitFor(() => expect(document.querySelector('.error-messages li')).not.toBeNull());
  expect(readDraft(jake.token)).toEqual(typed);
  expect(readDraft(jake.token, ID)).toEqual(typed);
});

test('[add-editor-autosave#1.5] signing out keeps the drafts', async () => {
  const { readDraft } = await openSettingsWithDrafts();

  click('Çıkış Yap');

  await waitFor(() => expect(localStorage.getItem('jwtToken')).toBeNull());
  expect(readDraft(jake.token)).toEqual(typed);
  expect(readDraft(jake.token, ID)).toEqual(typed);
});

// ---------------------------------------------------------------------------------------------
// keep-draft-copy-after-publish: kopya makalenin `id` değerine bağlıdır
// ---------------------------------------------------------------------------------------------

// Bu işten önceki sürümün tarayıcıda bıraktığı kopyanın anahtarı (jake'in `sub` değeri "1").
const LEGACY_KEY = `editorDraft:1:${CREATED}`;
const PUBLISHED_AT = '2026-12-28T12:00:00.000Z';
const SCHEDULED_AT = '2027-02-01T08:00:00.000Z';

const unsaved = { ...dragonValues, body: typed.body };

// Yayımlanınca `createdAt` yayım anı olur, `id` aynı kalır.
const servePublished = () =>
  serveArticle({ createdAt: PUBLISHED_AT, updatedAt: PUBLISHED_AT, draft: false, publishAt: null });

async function expectEditable() {
  await waitFor(() => expect(isDisabled(field(FIELDS.body))).toBe(false));
  expect(warning()).toBeNull();
}

test('[keep-draft-copy-after-publish#2.1] the copy of an article is written under its id', async () => {
  const { readDraft } = await drafts();
  serveArticle({ draft: true });
  await openArticle();

  fill('body', typed.body);

  await waitFor(() => expect(readDraft(jake.token, ID)?.body).toBe(typed.body));
  expect(readDraft(jake.token)).toBeNull();
});

test('[keep-draft-copy-after-publish#2.1] saving the restored text of a published article removes the copy', async () => {
  const { readDraft, writeDraft } = await drafts();
  writeDraft(jake.token, ID, unsaved);
  servePublished();
  await openArticle();
  await findWarning();
  click('Geri getir');

  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${dragon.slug}`));
  expect(sent[0].article.body).toBe(typed.body);
  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
});

test('[keep-draft-copy-after-publish#2.1] the copy of a new article stays where it was', async () => {
  localStorage.setItem('editorDraft:1:new', JSON.stringify(typed));

  await openEditor();

  expect(await findWarning()).not.toBeNull();
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[keep-draft-copy-after-publish#2.2] a copy stored under createdAt is moved to the id', async () => {
  const { readDraft } = await drafts();
  localStorage.setItem(LEGACY_KEY, JSON.stringify(unsaved));
  serveArticle({ draft: true });

  await openArticle();

  expect(await findWarning()).not.toBeNull();
  expect(withoutNoSources(readDraft(jake.token, ID))).toEqual(unsaved);
  expect(localStorage.getItem(LEGACY_KEY)).toBeNull();

  // Taşınan kopya yazı yayımlandıktan sonra da bulunur.
  servePublished();
  await openArticle();
  expect(await findWarning()).not.toBeNull();
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[keep-draft-copy-after-publish#2.2] an old copy does not overwrite the copy stored under the id', async () => {
  const { readDraft, writeDraft } = await drafts();
  localStorage.setItem(LEGACY_KEY, JSON.stringify({ ...dragonValues, body: 'Eski gövde' }));
  writeDraft(jake.token, ID, unsaved);
  serveArticle({ draft: true });

  await openArticle();
  await findWarning();

  expect(withoutNoSources(readDraft(jake.token, ID))).toEqual(unsaved);
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[keep-draft-copy-after-publish#2.2] the old copy survives when the storage is full', async () => {
  const { readDraft } = await drafts();
  const legacy = JSON.stringify(unsaved);
  localStorage.setItem(LEGACY_KEY, legacy);
  serveArticle({ draft: true });
  const original = Storage.prototype.setItem;
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (key.startsWith('editorDraft:')) throw new DOMException('dolu', 'QuotaExceededError');
    original.call(this, key, value);
  });

  await openArticle();

  expect(valueOf('body')).toBe(dragon.body);
  expect(localStorage.getItem(LEGACY_KEY)).toBe(legacy);

  // Yer açılınca kopya kaybolmamıştır ve taşınır.
  set.mockRestore();
  await openArticle();
  expect(await findWarning()).not.toBeNull();
  expect(withoutNoSources(readDraft(jake.token, ID))).toEqual(unsaved);
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[keep-draft-copy-after-publish#2.2] the editor opens when the stored copies cannot be accessed', async () => {
  const legacy = JSON.stringify(unsaved);
  localStorage.setItem(LEGACY_KEY, legacy);
  serveArticle({ draft: true });
  const originals = {
    getItem: Storage.prototype.getItem,
    setItem: Storage.prototype.setItem,
    removeItem: Storage.prototype.removeItem,
  };
  // Oturum okunabilsin diye yalnızca kopya anahtarları kapalıdır.
  const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
    vi.spyOn(Storage.prototype, method).mockImplementation(function (
      this: Storage,
      ...args: any[]
    ): any {
      if (String(args[0]).startsWith('editorDraft:')) {
        throw new DOMException('kapalı', 'SecurityError');
      }
      return (originals[method] as (...values: any[]) => any).apply(this, args);
    }),
  );

  await openArticle();

  expect(valueOf('body')).toBe(dragon.body);
  await expectEditable();
  fill('body', 'Depo kapalıyken yazılan');
  expect(valueOf('body')).toBe('Depo kapalıyken yazılan');
  spies.forEach((spy) => spy.mockRestore());
  expect(localStorage.getItem(LEGACY_KEY)).toBe(legacy);
});

test('[keep-draft-copy-after-publish#2.3] a publish time difference alone removes the copy of a published article', async () => {
  const { readDraft, writeDraft } = await drafts();
  writeDraft(jake.token, ID, { ...dragonValues, publishAt: typed.publishAt });
  servePublished();

  await openArticle();

  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
  await expectEditable();
});

test('[keep-draft-copy-after-publish#2.3] restoring on a published article ignores the stored publish time', async () => {
  const { readDraft, writeDraft } = await drafts();
  writeDraft(jake.token, ID, { ...unsaved, publishAt: typed.publishAt });
  servePublished();
  await openArticle();
  await findWarning();

  click('Geri getir');

  expect(valueOf('body')).toBe(typed.body);
  expect(document.querySelector(FIELDS.publishAt)).toBeNull();
  // Gövde yayımlanana dönünce form açılış hâlindedir; saklanacak bir şey kalmaz.
  fill('body', dragon.body);
  await waitFor(() => expect(readDraft(jake.token, ID)).toBeNull());
});

test('[keep-draft-copy-after-publish#2.3] a publish time difference still counts before publishing', async () => {
  const { writeDraft } = await drafts();
  writeDraft(jake.token, ID, { ...dragonValues, publishAt: typed.publishAt });
  serveArticle({ draft: true, publishAt: SCHEDULED_AT });
  await openArticle();

  expect(await findWarning()).not.toBeNull();
  click('Geri getir');
  expect(valueOf('publishAt')).toBe(typed.publishAt);
});

test('[keep-draft-copy-after-publish#2.4] publishing changes createdAt and the warning still appears', async () => {
  serveArticle({ draft: true });
  await openArticle();
  fill('body', typed.body);
  await persisted(typed.body);
  cleanup();
  servePublished();

  await openArticle();

  expect(await findWarning()).not.toBeNull();
  expect(valueOf('body')).toBe(dragon.body);
  click('Geri getir');
  expect(valueOf('body')).toBe(typed.body);
});

test('[keep-draft-copy-after-publish#2.4] deleting the account removes the copy the editor stored under the id', async () => {
  const { readDraft } = await drafts();
  serveArticle({ draft: true });
  await openArticle();
  fill('body', typed.body);
  await waitFor(() => expect(readDraft(jake.token, ID)?.body).toBe(typed.body));
  routes['DELETE /api/user'] = () => new Response(null, { status: 204 });
  await openApp('/settings', jake);
  await waitFor(() => expect(field('input[name="username"]').value).toBe(jake.username));

  fireEvent.change(field('input[name="currentPassword"]'), { target: { value: 'jakejake' } });
  click('Hesabı Sil');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(storedText()).not.toContain(typed.body));
});
