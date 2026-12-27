// add-comment-moderation unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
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
  hidden: boolean;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = { method: string; path: string; headers: Headers };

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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = (id: number, body: string, username: string, hidden = false): Comment => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    hidden,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const hidePath = (id: number) => `${commentsPath}/${id}/hide`;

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
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları saklar; GET, gizleme ve açma aynı listeyi görür.
function withComments(initial: Comment[]) {
  let current = [...initial];
  on(`GET ${commentsPath}`, () => json(200, { comments: current }));
  for (const { id } of initial) {
    const setHidden = (hidden: boolean) => () => {
      current = current.map((item) => (item.id === id ? { ...item, hidden } : item));
      return json(200, { comment: current.find((item) => item.id === id) });
    };
    on(`POST ${hidePath(id)}`, setHidden(true));
    on(`DELETE ${hidePath(id)}`, setHidden(false));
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

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

function cardOf(body: string) {
  const card = cards().find((element) =>
    element.querySelector('.card-block')?.textContent?.includes(body),
  );
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

const button = (body: string, name: 'Gizle' | 'Göster') =>
  within(cardOf(body)).queryByRole('button', { name });

const isMarkedHidden = (body: string) => cardOf(body).textContent!.includes('Gizli');

const moderationButtons = () =>
  within(document.body).queryAllByRole('button', { name: /^(Gizle|Göster)$/ });

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

async function press(body: string, name: 'Gizle' | 'Göster') {
  await waitFor(() => expect(button(body, name)).not.toBeNull());
  fireEvent.click(button(body, name)!);
}

// 2.1: API client

test('[add-comment-moderation#2.1] a signed in user reads the comments with the session token', async () => {
  signedIn(anna);
  withComments([comment(1, 'ilk yorum', 'anna')]);
  await openArticle();
  await waitFor(() => expect(cards()).toHaveLength(1));

  const reads = callsTo(`GET ${commentsPath}`);
  expect(reads[reads.length - 1].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-comment-moderation#2.1] Hide sends POST .../comments/:id/hide with the token', async () => {
  signedIn();
  withComments([comment(7, 'anna yorumu', 'anna')]);
  await openArticle();

  await press('anna yorumu', 'Gizle');

  const route = `POST ${hidePath(7)}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-comment-moderation#2.1] Unhide sends DELETE .../comments/:id/hide with the token', async () => {
  signedIn();
  withComments([comment(7, 'anna yorumu', 'anna', true)]);
  await openArticle();

  await press('anna yorumu', 'Göster');

  const route = `DELETE ${hidePath(7)}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  expect(callsTo(route)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

// 2.2: düğmeler, `Hidden` yazısı ve hata gösterimi

test('[add-comment-moderation#2.2] the article author gets Hide or Unhide on every comment', async () => {
  signedIn(jake);
  withComments([
    comment(3, 'gizli yorum', 'anna', true),
    comment(2, 'açık yorum', 'anna'),
    comment(1, 'yazarın yorumu', 'jake'),
  ]);
  await openArticle();

  await waitFor(() => expect(button('gizli yorum', 'Göster')).not.toBeNull());
  expect(button('gizli yorum', 'Gizle')).toBeNull();
  expect(isMarkedHidden('gizli yorum')).toBe(true);
  for (const body of ['açık yorum', 'yazarın yorumu']) {
    expect(button(body, 'Gizle')).not.toBeNull();
    expect(button(body, 'Göster')).toBeNull();
    expect(isMarkedHidden(body)).toBe(false);
  }
});

test('[add-comment-moderation#2.2] others see the Hidden label but no moderation buttons', async () => {
  signedIn(anna);
  withComments([comment(2, 'gizli yorum', 'anna', true), comment(1, 'açık yorum', 'anna')]);
  await openArticle();

  await waitFor(() => expect(isMarkedHidden('gizli yorum')).toBe(true));
  expect(isMarkedHidden('açık yorum')).toBe(false);
  // Oturumun yüklendiğini sahibin silme simgesinden anlarız.
  await waitFor(() =>
    expect(cardOf('gizli yorum').querySelector('.ion-trash-a')).not.toBeNull(),
  );
  expect(moderationButtons()).toHaveLength(0);

  cleanup();
  localStorage.clear();
  withComments([comment(1, 'açık yorum', 'anna')]);
  await openArticle();
  await waitFor(() => expect(cards()).toHaveLength(1));
  expect(moderationButtons()).toHaveLength(0);
});

test('[add-comment-moderation#2.2] Hide marks only that comment and turns into Unhide', async () => {
  signedIn();
  withComments([comment(2, 'gizlenecek', 'anna'), comment(1, 'kalacak', 'anna')]);
  await openArticle();

  await press('gizlenecek', 'Gizle');

  await waitFor(() => expect(button('gizlenecek', 'Göster')).not.toBeNull());
  expect(button('gizlenecek', 'Gizle')).toBeNull();
  expect(isMarkedHidden('gizlenecek')).toBe(true);
  expect(button('kalacak', 'Gizle')).not.toBeNull();
  expect(isMarkedHidden('kalacak')).toBe(false);
});

test('[add-comment-moderation#2.2] a rejected Hide lists the API error', async () => {
  signedIn();
  withComments([comment(7, 'silinmiş yorum', 'anna')]);
  on(`POST ${hidePath(7)}`, () => json(404, { errors: { comment: ['not found'] } }));
  await openArticle();

  await press('silinmiş yorum', 'Gizle');

  await waitFor(() => expect(errorMessages()).toEqual(['Yorum bulunamadı']));
});

test('[add-comment-moderation#2.2] a rejected Unhide lists the API error and stays hidden', async () => {
  signedIn();
  withComments([comment(7, 'gizli yorum', 'anna', true)]);
  on(`DELETE ${hidePath(7)}`, () => json(403, { errors: { comment: ['forbidden'] } }));
  await openArticle();

  await press('gizli yorum', 'Göster');

  await waitFor(() => expect(errorMessages()).toEqual(['Bu yorum için yetkiniz yok']));
  expect(isMarkedHidden('gizli yorum')).toBe(true);
  expect(button('gizli yorum', 'Göster')).not.toBeNull();
});

// add-author-comment-deletion 2.2: yazar gizli yorumu da sayfadan siler

test('[add-author-comment-deletion#2.2] the article author deletes a hidden comment from the page', async () => {
  signedIn();
  withComments([comment(7, 'gizli yorum', 'anna', true), comment(1, 'açık yorum', 'anna')]);
  on(`DELETE ${commentsPath}/7`, () => new Response(null, { status: 204 }));
  await openArticle();
  const icon = () => cardOf('gizli yorum').querySelector('.mod-options .ion-trash-a');
  await waitFor(() => expect(icon()).not.toBeNull());

  fireEvent.click(icon()!);

  await waitFor(() => expect(cards()).toHaveLength(1));
  expect(cardOf('açık yorum')).toBeTruthy();
  expect(callsTo(`DELETE ${commentsPath}/7`)).toHaveLength(1);
});

// 2.3: gizleme ve açma birlikte

test('[add-comment-moderation#2.3] a comment can be hidden and opened again on the same page', async () => {
  signedIn();
  withComments([comment(7, 'anna yorumu', 'anna')]);
  await openArticle();

  await press('anna yorumu', 'Gizle');
  await waitFor(() => expect(isMarkedHidden('anna yorumu')).toBe(true));
  await press('anna yorumu', 'Göster');

  await waitFor(() => expect(button('anna yorumu', 'Gizle')).not.toBeNull());
  expect(button('anna yorumu', 'Göster')).toBeNull();
  expect(isMarkedHidden('anna yorumu')).toBe(false);
});
