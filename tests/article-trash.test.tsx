// add-article-trash unit test'leri. Uygulamaya <App /> (main.tsx'teki gibi StrictMode ve router
// içinde), fetch, localStorage ve public/styles.css üzerinden erişir.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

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
  readLater: false,
  pinned: false,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

type Deleted = {
  slug: string;
  title: string;
  draft: boolean;
  deletedAt: string;
  purgeAt: string;
};

const first: Deleted = {
  slug: 'ilk-silinen',
  title: 'İlk silinen yazı',
  draft: false,
  deletedAt: '2026-12-27T12:00:00.000Z',
  purgeAt: '2027-01-26T12:00:00.000Z',
};

const second: Deleted = {
  slug: 'ikinci-silinen',
  title: 'İkinci silinen yazı',
  draft: true,
  deletedAt: '2026-12-25T12:00:00.000Z',
  purgeAt: '2027-01-24T12:00:00.000Z',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });
const notFound = () => json(404, { errors: { article: ['not found'] } });
const serverError = () => new Response('Internal Server Error', { status: 500 });

type ApiCall = { method: string; path: string; headers: Headers };
type Handler = () => Response | Promise<Response>;

const LIST = 'GET /api/user/deleted-articles';
const restoreRoute = (slug: string) => `POST /api/user/deleted-articles/${slug}/restore`;
const purgeRoute = (slug: string) => `DELETE /api/user/deleted-articles/${slug}`;
const articlePath = `/api/articles/${dragon.slug}`;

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
  return handler ? handler() : notFound();
}

// Cevabı test verene kadar bekleyen istek.
function pending(route: string) {
  let respond!: (response: Response) => void;
  on(route, () => new Promise<Response>((resolve) => (respond = resolve)));
  return (response: Response) => act(async () => respond(response));
}

const listOf = (...articles: Deleted[]) =>
  on(LIST, () => json(200, { articles, articlesCount: articles.length }));

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/user', () => json(200, { user: jake }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/tags/muted', () => json(200, { tags: [] }));
  on('GET /api/user/muted-authors', () => json(200, { authors: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/articles/feed', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  listOf();
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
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
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

// Geçmiş kaydına dokunmadan uygulamayı açar; ikinci çağrı sayfa yenilemeye karşılık gelir.
async function renderApp() {
  vi.resetModules();
  const { BrowserRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    const navigate = useNavigate();
    navigateTo = navigate as (to: string | number) => unknown;
    return null;
  }

  render(
    <StrictMode>
      <BrowserRouter>
        <App />
        <Probe />
      </BrowserRouter>
    </StrictMode>,
  );
}

async function openSettings() {
  window.history.replaceState(null, '', '/settings');
  await renderApp();
  await waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe('jake'),
  );
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.deleted-article'));

const itemOf = (article: Deleted) =>
  items().find((item) => item.textContent?.includes(article.title));

async function findItem(article: Deleted) {
  await waitFor(() => expect(itemOf(article)).toBeDefined());
  return itemOf(article)!;
}

const buttonIn = (element: HTMLElement, name: string) =>
  within(element).getByRole<HTMLButtonElement>('button', { name });

const openDialogs = () =>
  screen
    .queryAllByRole('dialog')
    .filter((dialog) => !(dialog instanceof HTMLDialogElement) || dialog.open);

async function openPurgeDialog(article: Deleted) {
  fireEvent.click(buttonIn(await findItem(article), 'Kalıcı Sil'));
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  return openDialogs()[0];
}

// Tarayıcı gibi davranır: engellenmeyen Escape açık <dialog> üzerinde `cancel` üretir ve kapatır.
function pressEscape() {
  const target = document.activeElement ?? document.body;
  const allowed = fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' });
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (allowed && dialog && fireEvent(dialog, new Event('cancel', { cancelable: true }))) {
    act(() => dialog.close());
  }
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('.error-messages li'), (li) => li.textContent?.trim());

const heading = (name: string) =>
  Array.from(document.querySelectorAll('.settings-page h2')).find(
    (element) => element.textContent?.trim() === name,
  )!;

const follows = (before: Node, after: Node) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

function expectInTrashSection(element: Element) {
  expect(heading('Silinen yazılar'), '"Silinen yazılar" başlığı').toBeDefined();
  expect(follows(heading('Silinen yazılar'), element)).toBe(true);
  expect(follows(element, heading('Oturum'))).toBe(true);
}

// --- makale sayfasından silme ---

async function openDeleteConfirm() {
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [] }));
  on(`DELETE ${articlePath}`, noContent);
  window.history.replaceState(null, '', `/article/${dragon.slug}`);
  await renderApp();
  fireEvent.click(await screen.findByRole('button', { name: 'Diğer işlemler' }));
  fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Sil' }));
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  return openDialogs()[0];
}

const undoRow = () => document.querySelector<HTMLElement>('.undo-delete');
const undoButton = () => buttonIn(undoRow()!, 'Geri al');

// Zamanlayıcılar silmeden önce sahtelenir ki satırın süresi ileri alınabilsin.
async function deleteFromArticlePage() {
  const dialog = await openDeleteConfirm();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fireEvent.click(buttonIn(dialog, 'Makaleyi Sil'));
  await waitFor(() => expect(window.location.pathname).toBe('/'));
  await waitFor(() => expect(undoRow()).not.toBeNull());
}

const advance = (milliseconds: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });

const restored = () => json(200, { article: dragon });

// --- 2.1: ayarlar sayfasındaki bölüm ---

test('[add-article-trash#2.1] the section sits between Verileriniz and Oturum with its description', async () => {
  await openSettings();

  const names = Array.from(document.querySelectorAll('.settings-page h2'), (h2) =>
    h2.textContent?.trim(),
  );
  expect(names).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
  expectInTrashSection(screen.getByText('Silinenler 30 gün saklanır.'));
});

test('[add-article-trash#2.1] each deleted article has its title, purge date and both buttons', async () => {
  listOf(first, second);
  await openSettings();
  await findItem(second);

  expect(items()).toHaveLength(2);
  for (const [index, article, date] of [
    [0, first, '26 Ocak 2027'],
    [1, second, '24 Ocak 2027'],
  ] as const) {
    const item = items()[index];
    expectInTrashSection(item);
    expect(item.textContent).toContain(article.title);
    expect(item.textContent).toContain(date);
    expect(buttonIn(item, 'Geri Getir')).toBeTruthy();
    expect(buttonIn(item, 'Kalıcı Sil')).toBeTruthy();
  }
  expect(screen.queryByText('Silinen yazı yok')).toBeNull();
  expect(callsTo(LIST)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-article-trash#2.1] without deleted articles the empty text is shown', async () => {
  await openSettings();

  expectInTrashSection(await screen.findByText('Silinen yazı yok'));
  expect(items()).toHaveLength(0);
});

test('[add-article-trash#2.1] Geri Getir restores the article and removes it from the list', async () => {
  listOf(first, second);
  on(restoreRoute(first.slug), restored);
  on(restoreRoute(second.slug), restored);
  await openSettings();

  fireEvent.click(buttonIn(await findItem(second), 'Geri Getir'));

  await waitFor(() => expect(itemOf(second)).toBeUndefined());
  expect(itemOf(first)).toBeDefined();
  expect(callsTo(restoreRoute(second.slug))).toHaveLength(1);
  expect(callsTo(restoreRoute(second.slug))[0].headers.get('Authorization')).toBe(
    `Token ${jake.token}`,
  );
  expect(window.location.pathname).toBe('/settings');

  fireEvent.click(buttonIn(itemOf(first)!, 'Geri Getir'));

  await waitFor(() => expect(screen.queryByText('Silinen yazı yok')).not.toBeNull());
  expect(items()).toHaveLength(0);
  expect(errorMessages()).toEqual([]);
});

// --- 2.2: kalıcı silme onayı ---

test('[add-article-trash#2.2] Kalıcı Sil asks first; Vazgeç and Escape keep the article', async () => {
  listOf(first);
  on(purgeRoute(first.slug), noContent);
  await openSettings();

  const dialog = await openPurgeDialog(first);
  expect(within(dialog).getByText('Yazı kalıcı olarak silinsin mi?')).toBeTruthy();
  expect(within(dialog).getByText('Yazı ve yorumları geri getirilemez.')).toBeTruthy();
  expect(buttonIn(dialog, 'Kalıcı Sil')).toBeTruthy();
  fireEvent.click(buttonIn(dialog, 'Vazgeç'));
  await waitFor(() => expect(openDialogs()).toHaveLength(0));

  await openPurgeDialog(first);
  pressEscape();
  await waitFor(() => expect(openDialogs()).toHaveLength(0));

  await settle();
  expect(callsTo(purgeRoute(first.slug))).toHaveLength(0);
  expect(itemOf(first)).toBeDefined();
});

test('[add-article-trash#2.2] confirming deletes only the chosen article and keeps the page', async () => {
  listOf(first, second);
  on(purgeRoute(second.slug), noContent);
  await openSettings();

  fireEvent.click(buttonIn(await openPurgeDialog(second), 'Kalıcı Sil'));

  await waitFor(() => expect(itemOf(second)).toBeUndefined());
  await waitFor(() => expect(openDialogs()).toHaveLength(0));
  expect(itemOf(first)).toBeDefined();
  expect(callsTo(purgeRoute(second.slug))).toHaveLength(1);
  expect(callsTo(purgeRoute(second.slug))[0].headers.get('Authorization')).toBe(
    `Token ${jake.token}`,
  );
  expect(callsTo(purgeRoute(first.slug))).toHaveLength(0);
  expect(window.location.pathname).toBe('/settings');
});

// --- 2.3: geri alma satırı ---

test('[add-article-trash#2.3] deleting from the article page shows the undo row on the home page', async () => {
  await deleteFromArticlePage();

  expect(undoRow()!.textContent).toContain('Yazı silindi');
  expect(undoRow()!.closest('[role="status"]')).not.toBeNull();
  expect(undoButton().disabled).toBe(false);
});

test('[add-article-trash#2.3] the row stays for ten seconds and then goes away', async () => {
  await deleteFromArticlePage();

  await advance(8000);
  expect(undoRow()).not.toBeNull();

  await advance(4000);
  expect(undoRow()).toBeNull();
  expect(calls.filter((call) => call.path.endsWith('/restore'))).toHaveLength(0);
});

test('[add-article-trash#2.3] Geri al restores the article and opens its page', async () => {
  await deleteFromArticlePage();
  on(restoreRoute(dragon.slug), restored);

  fireEvent.click(undoButton());

  await waitFor(() => expect(window.location.pathname).toBe(`/article/${dragon.slug}`));
  await waitFor(() =>
    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title),
  );
  expect(callsTo(restoreRoute(dragon.slug))).toHaveLength(1);
});

test('[add-article-trash#2.3] the row does not come back after a reload', async () => {
  await deleteFromArticlePage();
  vi.useRealTimers();

  cleanup();
  await renderApp();
  await waitFor(() => expect(document.querySelector('.home-page')).not.toBeNull());
  await settle();

  expect(window.location.pathname).toBe('/');
  expect(undoRow()).toBeNull();
});

test('[add-article-trash#2.3] the row does not come back with back and forward navigation', async () => {
  await deleteFromArticlePage();
  vi.useRealTimers();

  await act(async () => {
    await navigateTo('/settings');
  });
  await screen.findByRole('button', { name: 'Ayarları Kaydet' });
  expect(undoRow()).toBeNull();

  await act(async () => {
    await navigateTo(-1);
  });
  await waitFor(() => expect(document.querySelector('.home-page')).not.toBeNull());
  await settle();
  expect(window.location.pathname).toBe('/');
  expect(undoRow()).toBeNull();

  await act(async () => {
    await navigateTo(1);
  });
  await screen.findByRole('button', { name: 'Ayarları Kaydet' });
  await act(async () => {
    await navigateTo(-1);
  });
  await waitFor(() => expect(document.querySelector('.home-page')).not.toBeNull());
  await settle();
  expect(undoRow()).toBeNull();
});

test('[add-article-trash#2.3] a restore slower than the row still opens the article', async () => {
  await deleteFromArticlePage();
  const respond = pending(restoreRoute(dragon.slug));

  fireEvent.click(undoButton());
  await advance(15000);
  await respond(restored());

  await waitFor(() => expect(window.location.pathname).toBe(`/article/${dragon.slug}`));
});

test('[add-article-trash#2.3] an error arriving after the ten seconds is still shown', async () => {
  await deleteFromArticlePage();
  const respond = pending(restoreRoute(dragon.slug));

  fireEvent.click(undoButton());
  await advance(15000);
  await respond(notFound());

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  expect(window.location.pathname).toBe('/');
});

// --- 2.4: hatalar ve süren istekler ---

test('[add-article-trash#2.4] a failed Geri al lists the error and was sent once', async () => {
  await deleteFromArticlePage();
  const respond = pending(restoreRoute(dragon.slug));
  const undo = undoButton();

  fireEvent.click(undo);
  await waitFor(() => expect(undo.disabled).toBe(true));
  fireEvent.click(undo);
  expect(callsTo(restoreRoute(dragon.slug))).toHaveLength(1);
  await respond(notFound());

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  expect(window.location.pathname).toBe('/');
});

test.each([
  ['a server error', serverError],
  ['a network error', () => Promise.reject(new TypeError('network error'))],
])('[add-article-trash#2.4] %s while listing is shown in the section', async (_case, handler) => {
  on(LIST, handler);
  await openSettings();

  await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
  expectInTrashSection(document.querySelector('.error-messages')!);
});

test('[add-article-trash#2.4] restoring an article that is already back reports it in Turkish', async () => {
  listOf(first);
  on(restoreRoute(first.slug), notFound);
  await openSettings();

  fireEvent.click(buttonIn(await findItem(first), 'Geri Getir'));

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  expectInTrashSection(document.querySelector('.error-messages')!);
});

test('[add-article-trash#2.4] the item buttons are disabled while restoring, and can retry', async () => {
  listOf(first);
  const respond = pending(restoreRoute(first.slug));
  await openSettings();
  const item = await findItem(first);
  const restore = buttonIn(item, 'Geri Getir');
  const purge = buttonIn(item, 'Kalıcı Sil');

  fireEvent.click(restore);
  await waitFor(() => expect(restore.disabled).toBe(true));
  expect(purge.disabled).toBe(true);
  fireEvent.click(restore);
  expect(callsTo(restoreRoute(first.slug))).toHaveLength(1);
  await respond(serverError());

  await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
  await waitFor(() => expect(buttonIn(itemOf(first)!, 'Geri Getir').disabled).toBe(false));

  on(restoreRoute(first.slug), restored);
  fireEvent.click(buttonIn(itemOf(first)!, 'Geri Getir'));
  await waitFor(() => expect(itemOf(first)).toBeUndefined());
});

test('[add-article-trash#2.4] a permanent delete is sent once and a failure is listed', async () => {
  listOf(first);
  const respond = pending(purgeRoute(first.slug));
  await openSettings();
  const confirm = buttonIn(await openPurgeDialog(first), 'Kalıcı Sil');

  fireEvent.click(confirm);
  // Pencere açık kalıyorsa onun butonu, kapanıyorsa öğenin butonu devre dışıdır.
  await waitFor(() => {
    const dialog = openDialogs()[0];
    expect(buttonIn(dialog ?? itemOf(first)!, 'Kalıcı Sil').disabled).toBe(true);
  });
  fireEvent.click(confirm);
  expect(callsTo(purgeRoute(first.slug))).toHaveLength(1);
  await respond(serverError());

  await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
  expect(itemOf(first)).toBeDefined();

  on(purgeRoute(first.slug), noContent);
  if (openDialogs().length === 0) await openPurgeDialog(first);
  await waitFor(() => expect(buttonIn(openDialogs()[0], 'Kalıcı Sil').disabled).toBe(false));
  fireEvent.click(buttonIn(openDialogs()[0], 'Kalıcı Sil'));
  await waitFor(() => expect(itemOf(first)).toBeUndefined());
});

// --- fix-undo-error-alignment: hata listesinin kapsayıcısı ---

const undoErrorList = () => document.querySelector<HTMLElement>('.home-page .error-messages');

const emptyContainers = () =>
  Array.from(document.querySelectorAll('.home-page .container')).filter(
    (container) => container.children.length === 0 && !container.textContent?.trim(),
  );

test('[fix-undo-error-alignment#1.1] the undo error is listed inside a home page container', async () => {
  await deleteFromArticlePage();
  const respond = pending(restoreRoute(dragon.slug));

  expect(undoErrorList()).toBeNull();
  expect(emptyContainers(), 'hata yokken boş kapsayıcı').toHaveLength(0);

  fireEvent.click(undoButton());
  await waitFor(() => expect(undoButton().disabled).toBe(true));
  expect(emptyContainers(), 'istek sürerken boş kapsayıcı').toHaveLength(0);
  await respond(notFound());

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  const container = undoErrorList()!.closest('.container');
  expect(container, 'hata listesinin .container kapsayıcısı').not.toBeNull();
  expect(container!.closest('.home-page')).not.toBeNull();
});

test('[fix-undo-error-alignment#1.2] the error stays in the same container after the row goes away', async () => {
  await deleteFromArticlePage();
  on(restoreRoute(dragon.slug), notFound);

  fireEvent.click(undoButton());
  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  const list = undoErrorList()!;
  const container = list.closest('.container');
  expect(container, 'hata listesinin .container kapsayıcısı').not.toBeNull();

  await advance(11000);

  expect(undoRow()).toBeNull();
  expect(errorMessages()).toEqual(['Makale bulunamadı']);
  expect(undoErrorList()!.closest('.container')).toBe(container);
});

test('[fix-undo-error-alignment#1.1] an error arriving after the row is gone is also in a container', async () => {
  await deleteFromArticlePage();
  const respond = pending(restoreRoute(dragon.slug));

  fireEvent.click(undoButton());
  await advance(15000);
  expect(undoRow()).toBeNull();
  expect(emptyContainers(), 'hata yokken boş kapsayıcı').toHaveLength(0);
  await respond(notFound());

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  expect(undoErrorList()!.closest('.container')).not.toBeNull();
});

// --- 2.5: buton biçimi, koyu tema ve dar ekran ---

type Styles = ReturnType<typeof computedStyles>;

function expectPill(styles: Styles, element: Element) {
  const label = element.textContent?.trim();
  expect(element.classList.contains('btn'), label).toBe(true);
  const height = Math.max(styles.length(element, 'min-height'), styles.length(element, 'height'));
  expect(height, label).toBeGreaterThanOrEqual(44);
  expect(styles.length(element, 'border-top-left-radius'), label).toBeGreaterThanOrEqual(height / 2);
}

function expectReadable(element: Element) {
  const styles = computedStyles(360);
  expect(
    contrast(styles.color(element), styles.visibleBackground(element)),
    element.textContent ?? '',
  ).toBeGreaterThanOrEqual(4.5);
}

test('[add-article-trash#2.5] the list and dialog buttons use the common pill style', async () => {
  listOf(first);
  await openSettings();
  const item = await findItem(first);
  const styles = computedStyles(360);

  expectPill(styles, buttonIn(item, 'Geri Getir'));
  expectPill(styles, buttonIn(item, 'Kalıcı Sil'));

  const dialog = await openPurgeDialog(first);
  const open = computedStyles(360);
  expectPill(open, buttonIn(dialog, 'Kalıcı Sil'));
  expectPill(open, buttonIn(dialog, 'Vazgeç'));
});

test('[add-article-trash#2.5] the section and dialog are readable in the dark theme', async () => {
  listOf(first);
  await openSettings();
  const item = await findItem(first);
  document.documentElement.setAttribute('data-theme', 'dark');

  expectReadable(within(item).getByText(first.title, { exact: false }));
  expectReadable(screen.getByText('Silinenler 30 gün saklanır.'));

  const dialog = await openPurgeDialog(first);
  // Tarayıcının beyaz <dialog> zemini kalmasın: pencere kendi zeminini boyar.
  const styles = computedStyles(360);
  const panels = [dialog, ...dialog.querySelectorAll(':not(button)')];
  expect(panels.some((element) => styles.background(element)[3] > 0)).toBe(true);
  expectReadable(within(dialog).getByText('Yazı kalıcı olarak silinsin mi?'));
  expectReadable(within(dialog).getByText('Yazı ve yorumları geri getirilemez.'));
});

test('[add-article-trash#2.5] the undo row has a pill button and is readable in the dark theme', async () => {
  await deleteFromArticlePage();
  document.documentElement.setAttribute('data-theme', 'dark');

  expectPill(computedStyles(360), undoButton());
  expectReadable(within(undoRow()!).getByText('Yazı silindi', { exact: false }));
});

test('[add-article-trash#2.5] a long title wraps or is cut inside a narrow screen', async () => {
  const long = { ...first, title: 'uzunbaşlık'.repeat(30) };
  listOf(long);
  await openSettings();
  const item = await findItem(long);
  const styles = computedStyles(360);
  let title: Element | null = within(item).getByText(long.title, { exact: false });

  const cut = styles.value(title, 'text-overflow') === 'ellipsis';
  let wraps = false;
  for (; title; title = title.parentElement) {
    wraps ||= ['overflow-wrap', 'word-wrap', 'word-break'].some((property) =>
      /anywhere|break-word|break-all/.test(styles.value(title!, property) ?? ''),
    );
  }
  expect(wraps || cut).toBe(true);
});

test('[add-article-trash#2.5] the last buttons stay at least 16px above the Oturum heading', async () => {
  listOf(first);
  await openSettings();
  const item = await findItem(first);
  const styles = computedStyles(360);
  const next = heading('Oturum');

  for (const name of ['Geri Getir', 'Kalıcı Sil']) {
    const button = buttonIn(item, name);
    let space = 0;
    let node: Element = button;
    for (; !node.contains(next); node = node.parentElement!) {
      space += styles.length(node, 'margin-bottom');
      if (node !== button) space += styles.length(node, 'padding-bottom');
    }
    const common = node;
    for (node = next; node.parentElement && node !== common; node = node.parentElement) {
      space += styles.length(node, 'margin-top');
      if (node !== next) space += styles.length(node, 'padding-top');
    }
    expect(space, name).toBeGreaterThanOrEqual(16);
  }
});

// --- 2.6: makale silme onayının metni ---

test('[add-article-trash#2.6] the delete dialog says the article is kept for 30 days', async () => {
  const dialog = await openDeleteConfirm();

  expect(dialog.textContent).toContain(
    'Yazı 30 gün saklanır, bu sürede geri alabilirsiniz.',
  );
  expect(dialog.textContent).not.toMatch(/kalıcı/i);
  expect(dialog.textContent).toContain('Makale silinsin mi?');
});
