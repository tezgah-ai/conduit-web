// close-article-comments unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type Comment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  hidden: boolean;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = (call: ApiCall) => Response | Promise<Response>;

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

const comment = (id: number, body: string, username: string): Comment => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    editedAt: null,
    hidden: false,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const lockPath = `${articlePath}/comment-lock`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;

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
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: makalenin yorum durumunu ve yorumları saklar; bütün istekler aynı durumu görür.
function withArticle({
  closed = false,
  draft = false,
  comments = [] as Comment[],
  poster = anna,
} = {}) {
  const state = { closed, comments: [...comments] };
  const article = () => ({ ...dragon, draft, commentsClosed: state.closed });

  on(`GET ${articlePath}`, () => json(200, { article: article() }));
  const setClosed = (value: boolean) => () => {
    state.closed = value;
    return json(200, { article: article() });
  };
  on(`POST ${lockPath}`, setClosed(true));
  on(`DELETE ${lockPath}`, setClosed(false));

  on(`GET ${commentsPath}`, () => json(200, { comments: state.comments }));
  on(`POST ${commentsPath}`, (call) => {
    if (state.closed) return json(403, { errors: { comments: ['closed'] } });
    const created = comment(50, JSON.parse(call.body).comment.body, poster.username);
    state.comments = [created, ...state.comments];
    return json(201, { comment: created });
  });

  for (const { id } of comments) {
    const change = (changes: Partial<Comment>) => {
      state.comments = state.comments.map((item) =>
        item.id === id ? { ...item, ...changes } : item,
      );
      return json(200, { comment: state.comments.find((item) => item.id === id) });
    };
    on(`PUT ${commentsPath}/${id}`, (call) =>
      change({ body: JSON.parse(call.body).comment.body }),
    );
    on(`POST ${commentsPath}/${id}/hide`, () => change({ hidden: true }));
    on(`DELETE ${commentsPath}/${id}`, () => {
      state.comments = state.comments.filter((item) => item.id !== id);
      return new Response(null, { status: 204 });
    });
  }

  return state;
}

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${dragon.slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(dragon.title),
  );
}

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

const shownBodies = () =>
  Array.from(
    document.querySelectorAll('.card:not(.comment-form) .card-block'),
    (block) => block.textContent?.trim(),
  );

function cardOf(body: string) {
  const card = cards().find(
    (element) => element.querySelector('.card-block')?.textContent?.trim() === body,
  );
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

const commentField = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[placeholder="Yorum yazın..."]');

async function formField() {
  await waitFor(() => expect(commentField()).not.toBeNull());
  return commentField()!;
}

const postButton = () => screen.queryByRole('button', { name: 'Yorum Gönder' });

// Yazar düğmeleri `Diğer işlemler` menüsündedir; sorgudan önce menü açılır.
function openMenu() {
  const toggle = screen.queryByRole('button', { name: 'Diğer işlemler' });
  if (toggle && toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
}

const lockButton = (name: 'Yorumları Kapat' | 'Yorumları Aç') => {
  openMenu();
  return screen.queryByRole('button', { name });
};

async function press(name: 'Yorumları Kapat' | 'Yorumları Aç') {
  await waitFor(() => expect(lockButton(name)).not.toBeNull());
  fireEvent.click(lockButton(name)!);
}

const showsClosed = () =>
  document.querySelector('.article-page')!.textContent!.includes('Yorumlar kapalı');

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// Yorum eklemek için giriş ya da kayıt linki veren paragraf.
const signInParagraphLinks = () =>
  document.querySelectorAll('.article-page p a[href="/login"], .article-page p a[href="/register"]');

// 2.1: Article tipindeki alan ve kapatma/açma API çağrısı

test('[close-article-comments#2.1] Close Comments sends POST .../comment-lock with the token', async () => {
  signedIn();
  withArticle();
  await openArticle();

  await press('Yorumları Kapat');

  const route = `POST ${lockPath}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[close-article-comments#2.1] Open Comments sends DELETE .../comment-lock with the token', async () => {
  signedIn();
  withArticle({ closed: true });
  await openArticle();

  await press('Yorumları Aç');

  const route = `DELETE ${lockPath}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

// 2.2: yazarın düğmesi ve hata gösterimi

test('[close-article-comments#2.2] the author of an open article gets only Close Comments', async () => {
  signedIn();
  withArticle();
  await openArticle();

  await waitFor(() => expect(lockButton('Yorumları Kapat')).not.toBeNull());
  await formField();
  expect(lockButton('Yorumları Aç')).toBeNull();
  expect(showsClosed()).toBe(false);
});

test('[close-article-comments#2.2] the author of a closed article gets only Open Comments', async () => {
  signedIn();
  withArticle({ closed: true });
  await openArticle();

  await waitFor(() => expect(lockButton('Yorumları Aç')).not.toBeNull());
  expect(lockButton('Yorumları Kapat')).toBeNull();
});

test('[close-article-comments#2.2] another user and a draft author get no comment lock button', async () => {
  // Önce düğmenin yayımlanmış makalede yazara göründüğünü doğrularız.
  signedIn(jake);
  withArticle();
  await openArticle();
  await waitFor(() => expect(lockButton('Yorumları Kapat')).not.toBeNull());

  cleanup();
  signedIn(anna);
  withArticle({ comments: [comment(1, 'anna yorumu', 'anna')] });
  await openArticle();
  // Oturumun yüklendiğini kendi yorumundaki Edit düğmesinden anlarız.
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Düzenle' })).not.toBeNull());
  expect(lockButton('Yorumları Kapat')).toBeNull();
  expect(lockButton('Yorumları Aç')).toBeNull();

  cleanup();
  signedIn(jake);
  withArticle({ draft: true });
  await openArticle();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Diğer işlemler' })).not.toBeNull(),
  );
  expect(lockButton('Yorumları Kapat')).toBeNull();
  expect(lockButton('Yorumları Aç')).toBeNull();
});

test('[close-article-comments#2.2] a rejected Close Comments lists the API error', async () => {
  signedIn();
  withArticle();
  on(`POST ${lockPath}`, () => json(403, { errors: { article: ['forbidden'] } }));
  await openArticle();

  await press('Yorumları Kapat');

  await waitFor(() => expect(errorMessages()).toEqual(['Bu makale için yetkiniz yok']));
  expect(lockButton('Yorumları Kapat')).not.toBeNull();
  expect(lockButton('Yorumları Aç')).toBeNull();
  expect(showsClosed()).toBe(false);
});

test('[close-article-comments#2.2] a rejected Open Comments lists the API error', async () => {
  signedIn();
  withArticle({ closed: true });
  on(`DELETE ${lockPath}`, () => json(404, { errors: { article: ['not found'] } }));
  await openArticle();

  await press('Yorumları Aç');

  await waitFor(() => expect(errorMessages()).toEqual(['Makale bulunamadı']));
  expect(lockButton('Yorumları Aç')).not.toBeNull();
  expect(lockButton('Yorumları Kapat')).toBeNull();
  expect(showsClosed()).toBe(true);
});

// 2.3: kapalı makalenin görünümü

test('[close-article-comments#2.3] a visitor sees the closed text and the comments, without login links', async () => {
  withArticle({ closed: true, comments: [comment(1, 'eski yorum', 'anna')] });
  await openArticle();

  await waitFor(() => expect(showsClosed()).toBe(true));
  await waitFor(() => expect(shownBodies()).toEqual(['eski yorum']));
  expect(commentField()).toBeNull();
  expect(postButton()).toBeNull();
  expect(signInParagraphLinks()).toHaveLength(0);
  expect(lockButton('Yorumları Kapat')).toBeNull();
  expect(lockButton('Yorumları Aç')).toBeNull();
});

test('[close-article-comments#2.3] a signed in user sees the closed text instead of the form and can still edit and delete', async () => {
  signedIn(anna);
  withArticle({ closed: true, comments: [comment(1, 'eski yorum', 'anna')] });
  await openArticle();

  await waitFor(() => expect(showsClosed()).toBe(true));
  await waitFor(() =>
    expect(within(cardOf('eski yorum')).queryByRole('button', { name: 'Düzenle' })).not.toBeNull(),
  );
  expect(commentField()).toBeNull();
  expect(postButton()).toBeNull();

  fireEvent.click(within(cardOf('eski yorum')).getByRole('button', { name: 'Düzenle' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Yorumu düzenle' }), {
    target: { value: 'yeni metin' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  await waitFor(() => expect(shownBodies()).toEqual(['yeni metin']));

  fireEvent.click(cardOf('yeni metin').querySelector('.ion-trash-a')!);
  await waitFor(() => expect(cards()).toHaveLength(0));
  expect(showsClosed()).toBe(true);
});

test('[close-article-comments#2.3] the author can still hide a comment of a closed article', async () => {
  signedIn(jake);
  withArticle({ closed: true, comments: [comment(1, 'eski yorum', 'anna')] });
  await openArticle();

  await waitFor(() => expect(showsClosed()).toBe(true));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Gizle' })).not.toBeNull(),
  );
  expect(commentField()).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Gizle' }));

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Göster' })).not.toBeNull());
  expect(shownBodies()).toEqual(['eski yorum']);
});

// 2.4: sayfa açıkken kapatılan makale

test('[close-article-comments#2.4] a comment rejected as closed keeps its error and text', async () => {
  signedIn(anna);
  const state = withArticle();
  await openArticle();
  const field = await formField();

  // Yazar, sayfa açıkken yorumları kapatır.
  state.closed = true;
  fireEvent.change(field, { target: { value: 'geç kaldım' } });
  fireEvent.click(postButton()!);

  await waitFor(() => expect(errorMessages()).toEqual(['Yorumlar kapalı']));
  expect(commentField()?.value).toBe('geç kaldım');
  expect(cards()).toHaveLength(0);

  // Sayfa yeniden açıldığında kapalı görünüm gelir.
  cleanup();
  await openArticle();
  await waitFor(() => expect(showsClosed()).toBe(true));
  expect(commentField()).toBeNull();
});

// 2.2 ve 2.3: düğme sayfa yenilenmeden çalışır

test('[close-article-comments#2.2] Close Comments replaces the form with the closed text on the same page', async () => {
  signedIn();
  withArticle({ comments: [comment(1, 'eski yorum', 'anna')] });
  await openArticle();
  await formField();

  await press('Yorumları Kapat');

  await waitFor(() => expect(showsClosed()).toBe(true));
  expect(commentField()).toBeNull();
  expect(postButton()).toBeNull();
  expect(lockButton('Yorumları Aç')).not.toBeNull();
  expect(lockButton('Yorumları Kapat')).toBeNull();
  expect(shownBodies()).toEqual(['eski yorum']);
});

test('[close-article-comments#2.5] the author closes and reopens the comments and then posts one', async () => {
  signedIn(jake);
  withArticle({ poster: jake });
  await openArticle();
  await formField();

  await press('Yorumları Kapat');
  await waitFor(() => expect(showsClosed()).toBe(true));
  await press('Yorumları Aç');

  const field = await formField();
  expect(showsClosed()).toBe(false);
  expect(lockButton('Yorumları Kapat')).not.toBeNull();
  fireEvent.change(field, { target: { value: 'yeniden açık' } });
  fireEvent.click(postButton()!);
  await waitFor(() => expect(shownBodies()).toEqual(['yeniden açık']));
});
