// add-comments unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve localStorage
// üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';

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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = (id: number, body: string, username: string, image: string | null = null) => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    author: { username, bio: null, image, following: false },
  } satisfies Comment;
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;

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
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  Reflect.deleteProperty(window, '__xss');
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları saklar (en yeni başta); GET, POST ve DELETE aynı listeyi görür.
function withComments(initial: Comment[] = [], poster: User = jake) {
  let current = [...initial];
  on(`GET ${commentsPath}`, () => json(200, { comments: current }));
  on(`POST ${commentsPath}`, (call) => {
    const created = comment(50, JSON.parse(call.body).comment.body, poster.username, poster.image);
    current = [created, ...current];
    return json(201, { comment: created });
  });
  for (const { id } of initial) {
    on(`DELETE ${commentsPath}/${id}`, () => {
      current = current.filter((item) => item.id !== id);
      return new Response(null, { status: 204 });
    });
  }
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

const cards = () => Array.from(document.querySelectorAll('.card:not(.comment-form)'));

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

const trashIcon = (body: string) => cardOf(body).querySelector('.mod-options .ion-trash-a');

const commentField = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[placeholder="Yorum yazın..."]');

async function formField() {
  await waitFor(() => expect(commentField()).not.toBeNull());
  return commentField()!;
}

const postComment = () => fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

const linkInPage = (href: string) => document.querySelector(`.article-page a[href="${href}"]`);

// 2.1: API client

test('[add-comments#2.1] the article page reads the comments with GET /api/articles/:slug/comments', async () => {
  withComments();
  await openArticle();

  await waitFor(() => expect(callsTo(`GET ${commentsPath}`).length).toBeGreaterThan(0));
});

test('[add-comments#2.1] posting sends POST with the token and a JSON comment body', async () => {
  signedIn();
  withComments();
  await openArticle();

  fireEvent.change(await formField(), { target: { value: 'Harika yazı' } });
  postComment();

  await waitFor(() => expect(callsTo(`POST ${commentsPath}`)).toHaveLength(1));
  const [call] = callsTo(`POST ${commentsPath}`);
  expect(call.headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(call.body)).toEqual({ comment: { body: 'Harika yazı' } });
});

test('[add-comments#2.1] deleting sends DELETE /api/articles/:slug/comments/:id with the token', async () => {
  signedIn();
  withComments([comment(7, 'benim yorumum', 'jake')]);
  await openArticle();
  await waitFor(() => expect(trashIcon('benim yorumum')).not.toBeNull());

  fireEvent.click(trashIcon('benim yorumum')!);

  const route = `DELETE ${commentsPath}/7`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

// 2.2: yorum listesi

test('[add-comments#2.2] a visitor sees the comments newest first with their authors', async () => {
  withComments([comment(2, 'ikinci', 'anna'), comment(1, 'ilk', 'jake')]);
  await openArticle();

  await waitFor(() => expect(shownBodies()).toEqual(['ikinci', 'ilk']));
  expect(cardOf('ikinci').textContent).toContain('anna');
  expect(cardOf('ilk').textContent).toContain('jake');
});

test('[add-comments#2.2] each comment shows the avatar of its author or the initial', async () => {
  const image = 'https://example.com/anna.png';
  withComments([comment(2, 'resimli', 'anna', image), comment(1, 'resimsiz', 'jake')]);
  await openArticle();
  await waitFor(() => expect(cards()).toHaveLength(2));

  const avatar = (body: string) =>
    cardOf(body).querySelector('img.comment-author-img')?.getAttribute('src');
  expect(avatar('resimli')).toBe(image);
  expect(avatarLetter(avatar('resimsiz'))).toBe('J');
});

test('[add-comments#2.2] HTML and unsupported Markdown in a comment are shown as plain text', async () => {
  const body = '<img src="x" onerror="window.__xss = 1"> ~~çizik~~ `kod`';
  withComments([comment(1, body, 'anna')]);
  await openArticle();

  await waitFor(() => expect(shownBodies()).toEqual([body]));
  const block = document.querySelector('.card:not(.comment-form) .card-block')!;
  expect(block.querySelector('img, del, s, code')).toBeNull();
  expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
});

// 2.3: yorum formu

test('[add-comments#2.3] a posted comment is listed first and the field is cleared', async () => {
  signedIn(anna);
  withComments([comment(1, 'eski yorum', 'jake')], anna);
  await openArticle();
  await waitFor(() => expect(shownBodies()).toEqual(['eski yorum']));

  fireEvent.change(await formField(), { target: { value: 'Harika yazı' } });
  postComment();

  await waitFor(() => expect(shownBodies()).toEqual(['Harika yazı', 'eski yorum']));
  expect(cardOf('Harika yazı').textContent).toContain('anna');
  await waitFor(() => expect(commentField()!.value).toBe(''));
});

test('[add-comments#2.3] the API error of a rejected comment is listed and nothing is added', async () => {
  signedIn();
  withComments();
  on(`POST ${commentsPath}`, () => json(422, { errors: { body: ["can't be blank"] } }));
  await openArticle();
  await formField();

  postComment();

  await waitFor(() => expect(errorMessages()).toEqual(['Metin boş bırakılamaz']));
  expect(cards()).toHaveLength(0);
});

// 2.4: silme simgesi

test('[add-author-comment-deletion#2.1] the delete icon is shown only to the comment owner and the article author', async () => {
  const comments = [comment(2, 'anna yorumu', 'anna'), comment(1, 'jake yorumu', 'jake')];
  const anyIcon = (body: string) => cardOf(body).querySelector('.ion-trash-a');

  // anna makalenin yazarı değildir: simge yalnızca kendi yorumundadır.
  signedIn(anna);
  withComments(comments);
  await openArticle();
  await waitFor(() => expect(trashIcon('anna yorumu')).not.toBeNull());
  expect(anyIcon('jake yorumu')).toBeNull();

  // Ziyaretçi hiçbir yorumda simge görmez.
  cleanup();
  localStorage.clear();
  await openArticle();
  await waitFor(() => expect(cards()).toHaveLength(2));
  expect(document.querySelector('.ion-trash-a')).toBeNull();

  // jake makalenin yazarıdır: simge her yorumdadır.
  cleanup();
  signedIn(jake);
  await openArticle();
  await waitFor(() => expect(trashIcon('jake yorumu')).not.toBeNull());
  expect(trashIcon('anna yorumu')).not.toBeNull();
});

test('[add-author-comment-deletion#2.1] the article author gets no Edit button next to the delete icon of others', async () => {
  signedIn(jake);
  withComments([comment(2, 'anna yorumu', 'anna'), comment(1, 'jake yorumu', 'jake')]);
  await openArticle();

  const editButton = (body: string) =>
    within(cardOf(body) as HTMLElement).queryByRole('button', { name: 'Düzenle' });

  await waitFor(() => expect(trashIcon('anna yorumu')).not.toBeNull());
  expect(editButton('anna yorumu')).toBeNull();
  expect(editButton('jake yorumu')).not.toBeNull();
});

test('[add-author-comment-deletion#2.2] the article author deletes a comment of another user from the page', async () => {
  signedIn(jake);
  withComments([comment(2, 'spam yorum', 'anna'), comment(1, 'kalacak', 'anna')]);
  await openArticle();
  await waitFor(() => expect(trashIcon('spam yorum')).not.toBeNull());

  fireEvent.click(trashIcon('spam yorum')!);

  await waitFor(() => expect(shownBodies()).toEqual(['kalacak']));
  const route = `DELETE ${commentsPath}/2`;
  expect(callsTo(route)).toHaveLength(1);
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(errorMessages()).toEqual([]);
});

test('[add-comments#2.4] clicking the delete icon removes only that comment from the list', async () => {
  signedIn();
  withComments([comment(2, 'silinecek', 'jake'), comment(1, 'kalacak', 'jake')]);
  await openArticle();
  await waitFor(() => expect(trashIcon('silinecek')).not.toBeNull());

  fireEvent.click(trashIcon('silinecek')!);

  await waitFor(() => expect(shownBodies()).toEqual(['kalacak']));
  expect(callsTo(`DELETE ${commentsPath}/2`)).toHaveLength(1);
});

// 2.5: oturumsuz ziyaretçi

test('[add-comments#2.5] a visitor gets login and register links instead of the form', async () => {
  withComments([comment(1, 'ilk', 'jake')]);
  await openArticle();

  await waitFor(() => expect(linkInPage('/login')).not.toBeNull());
  expect(linkInPage('/register')).not.toBeNull();
  expect(commentField()).toBeNull();
  expect(screen.queryByRole('button', { name: 'Yorum Gönder' })).toBeNull();
});
