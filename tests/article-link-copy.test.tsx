// add-article-link-copy unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve navigator.clipboard üzerinden erişir. Adres çubuğu da sınansın diye
// BrowserRouter kullanılır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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
  token: 'header.payload.signature',
};

const anna: User = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir.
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article = dragon;
let user: User | null = null;
// Başlığı değiştirilmiş makaleye API'nin hâlâ yanıt verdiği eski `slug` değerleri.
let oldSlugs: string[] = [];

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

beforeEach(() => {
  article = dragon;
  user = null;
  oldSlugs = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(account: User) {
  user = account;
  localStorage.setItem('jwtToken', account.token);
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

const linkTo = (slug: string) => `${window.location.origin}/article/${slug}`;

async function openArticle(path = `/article/${article.slug}`) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(article.title),
  );
}

const copyButton = () => screen.queryByRole('button', { name: 'Linki Kopyala' });
const copiedButton = () => screen.queryByRole('button', { name: 'Link Kopyalandı' });

async function findCopyButton() {
  await waitFor(() => expect(copyButton()).not.toBeNull());
  return copyButton()!;
}

// Sahte saati ilerletir ve bekleyen state güncellemelerini işler.
async function advance(milliseconds: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

// Butonu gerçek saatle bekler, sonra sahte saate geçip basar (`waitFor` sahte saatle kullanılmaz).
async function pressCopyWithFakeClock() {
  const button = await findCopyButton();
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(0);
}

// Verilen linki taşıyan metin alanı.
const linkField = (link: string) =>
  screen
    .queryAllByRole<HTMLInputElement | HTMLTextAreaElement>('textbox')
    .find((field) => field.value === link);

// 1.1: butonun yeri ve görünürlüğü

test.each([
  ['a visitor', null],
  ['a signed in reader', anna],
  ['the author', jake],
])('[add-article-link-copy#1.1] %s gets Copy Link inside the toolbar', async (_who, account) => {
  if (account) signedIn(account);
  await openArticle();
  if (account) {
    // Oturumun yüklendiğini gezinme çubuğundaki profil linkinden anlarız.
    await waitFor(() =>
      expect(
        document.querySelector(`.navbar a[href="/profile/${account.username}"]`),
      ).not.toBeNull(),
    );
  }

  const button = await findCopyButton();

  expect(screen.getByRole('toolbar', { name: 'İşlemler' }).contains(button)).toBe(true);
});

test('[add-article-link-copy#1.1] a draft has no Copy Link button', async () => {
  // Önce butonun yayımlanmış makalede yazara göründüğünü doğrularız.
  signedIn(jake);
  await openArticle();
  await findCopyButton();

  cleanup();
  article = { ...dragon, draft: true };
  await openArticle();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Diğer işlemler' })).not.toBeNull(),
  );

  expect(copyButton()).toBeNull();
  expect(copiedButton()).toBeNull();
});

// 1.2: kopyalanan adres

test('[add-article-link-copy#1.2] the full article address is written to the clipboard', async () => {
  const writeText = workingClipboard();
  await openArticle();

  fireEvent.click(await findCopyButton());

  await waitFor(() => expect(writeText).toHaveBeenCalledWith(linkTo(dragon.slug)));
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(window.location.pathname).toBe(`/article/${dragon.slug}`);
});

test('[add-article-link-copy#1.2] the query and the fragment are not copied', async () => {
  const writeText = workingClipboard();
  await openArticle(`/article/${dragon.slug}?ref=x#bolum`);

  fireEvent.click(await findCopyButton());

  await waitFor(() => expect(writeText).toHaveBeenCalledWith(linkTo(dragon.slug)));
});

test('[add-article-link-copy#1.2] an old address copies the link with the current slug', async () => {
  const writeText = workingClipboard();
  const oldSlug = 'how-to-train-your-old-dragon';
  oldSlugs = [oldSlug];
  await openArticle(`/article/${oldSlug}`);
  await waitFor(() => expect(window.location.pathname).toBe(`/article/${dragon.slug}`));

  fireEvent.click(await findCopyButton());

  await waitFor(() => expect(writeText).toHaveBeenCalledWith(linkTo(dragon.slug)));
});

// 1.3: geri bildirim

test('[add-article-link-copy#1.3] the button shows Link Copied for about 2 seconds', async () => {
  workingClipboard();
  await openArticle();

  await pressCopyWithFakeClock();

  expect(copiedButton()).not.toBeNull();
  expect(copyButton()).toBeNull();
  await advance(1500);
  expect(copiedButton()).not.toBeNull();
  await advance(1500);
  expect(copyButton()).not.toBeNull();
  expect(copiedButton()).toBeNull();
});

test('[add-article-link-copy#1.3] pressing again copies again and restarts the time', async () => {
  const writeText = workingClipboard();
  await openArticle();
  await pressCopyWithFakeClock();
  await advance(1500);

  fireEvent.click(copiedButton()!);
  await advance(0);

  expect(writeText).toHaveBeenCalledTimes(2);
  expect(writeText).toHaveBeenLastCalledWith(linkTo(dragon.slug));
  // İlk basıştan 3 saniye, ikinciden 1,5 saniye sonra.
  await advance(1500);
  expect(copiedButton()).not.toBeNull();
  await advance(1500);
  expect(copyButton()).not.toBeNull();
  expect(copiedButton()).toBeNull();
});

// 1.4: panoya yazılamayan tarayıcı

test.each([
  ['there is no Clipboard API', () => setClipboard(undefined)],
  [
    'writing is rejected',
    () =>
      setClipboard({
        writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      }),
  ],
])('[add-article-link-copy#1.4] the link is shown in a read-only field when %s', async (_case, arrange) => {
  arrange();
  await openArticle();

  fireEvent.click(await findCopyButton());

  await waitFor(() => expect(linkField(linkTo(dragon.slug))).toBeDefined());
  const field = linkField(linkTo(dragon.slug))!;
  expect(field.readOnly).toBe(true);
  expect(field.disabled).toBe(false);
  expect(copiedButton()).toBeNull();
  expect(document.querySelector('.article-page')!.textContent).not.toContain('Link Kopyalandı');
});

// 1.5: görevde sayılan davranışlar tek akışta

test('[add-article-link-copy#1.5] the author copies the link and the button text comes back', async () => {
  signedIn(jake);
  const writeText = workingClipboard();
  await openArticle();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Diğer işlemler' })).not.toBeNull(),
  );

  await pressCopyWithFakeClock();

  expect(writeText).toHaveBeenCalledWith(linkTo(dragon.slug));
  expect(copiedButton()).not.toBeNull();
  await advance(3000);
  expect(copyButton()).not.toBeNull();
});
