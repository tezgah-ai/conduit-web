// add-comment-editing unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const EDIT_TIME = '2026-12-26T09:00:00.000Z';

const comment = (
  id: number,
  body: string,
  username: string,
  editedAt: string | null = null,
): Comment => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: editedAt ?? at,
    editedAt,
    hidden: false,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const commentPath = (id: number) => `${commentsPath}/${id}`;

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
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları saklar; GET ve PUT aynı listeyi görür. Metin aynıysa `editedAt` değişmez.
function withComments(initial: Comment[]) {
  let current = [...initial];
  on(`GET ${commentsPath}`, () => json(200, { comments: current }));
  for (const { id } of initial) {
    on(`PUT ${commentPath(id)}`, (call) => {
      const body: string = JSON.parse(call.body).comment.body;
      current = current.map((item) =>
        item.id === id && item.body !== body
          ? { ...item, body, updatedAt: EDIT_TIME, editedAt: EDIT_TIME }
          : item,
      );
      return json(200, { comment: current.find((item) => item.id === id) });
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

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

// Düzenlenen kartın metni `textarea` içine taşındığı için kartlar sıra numarasıyla seçilir.
const card = (index: number) => {
  const found = cards()[index];
  expect(found, `${index}. yorum kartı`).toBeTruthy();
  return found;
};

const shownText = (index: number) => card(index).querySelector('.card-block')?.textContent?.trim();

const editor = (index: number) => card(index).querySelector('textarea');

const button = (index: number, name: 'Düzenle' | 'Kaydet' | 'Vazgeç') =>
  within(card(index)).queryByRole('button', { name }) as HTMLButtonElement | null;

const isMarkedEdited = (index: number) => card(index).textContent!.includes('Düzenlendi');

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

async function press(index: number, name: 'Düzenle' | 'Kaydet' | 'Vazgeç') {
  await waitFor(() => expect(button(index, name)).not.toBeNull());
  fireEvent.click(button(index, name)!);
}

async function startEditing(index: number) {
  await press(index, 'Düzenle');
  await waitFor(() => expect(editor(index)).not.toBeNull());
}

const type = (index: number, value: string) =>
  fireEvent.change(editor(index)!, { target: { value } });

// 2.1: `editedAt` alanı ve güncelleme isteği

test('[add-comment-editing#2.1] Save sends PUT .../comments/:id with the token and the untrimmed body', async () => {
  signedIn(anna);
  withComments([comment(7, 'eski metin', 'anna')]);
  await openArticle();

  await startEditing(0);
  type(0, '  yeni metin  ');
  await press(0, 'Kaydet');

  const route = `PUT ${commentPath(7)}`;
  await waitFor(() => expect(callsTo(route)).toHaveLength(1));
  const [call] = callsTo(route);
  expect(call.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(call.headers.get('Content-Type')).toMatch(/^application\/json/);
  expect(JSON.parse(call.body)).toEqual({ comment: { body: '  yeni metin  ' } });
});

// 2.2: `Edit` düğmesi ve yerinde düzenleme

test('[add-comment-editing#2.2] only the owner of a comment gets the Edit button', async () => {
  // jake makalenin yazarıdır; anna'nın yorumunu düzenleyemez.
  signedIn(jake);
  withComments([comment(2, 'anna yorumu', 'anna'), comment(1, 'jake yorumu', 'jake')]);
  await openArticle();

  await waitFor(() => expect(button(1, 'Düzenle')).not.toBeNull());
  expect(button(0, 'Düzenle')).toBeNull();

  cleanup();
  localStorage.clear();
  signedIn(anna);
  await openArticle();

  await waitFor(() => expect(button(0, 'Düzenle')).not.toBeNull());
  expect(button(1, 'Düzenle')).toBeNull();
});

test('[add-comment-editing#2.2] Edit opens the current text in a textarea inside that card only', async () => {
  signedIn();
  withComments([comment(2, 'ikinci', 'jake'), comment(1, 'ilk', 'jake')]);
  await openArticle();

  await startEditing(0);

  expect(editor(0)!.value).toBe('ikinci');
  expect(button(0, 'Kaydet')).not.toBeNull();
  expect(button(0, 'Vazgeç')).not.toBeNull();
  expect(cards()).toHaveLength(2);
  expect(card(0).classList.contains('comment-form')).toBe(false);
  expect(editor(0)!.getAttribute('placeholder')).not.toBe('Yorum yazın...');
  expect(editor(1)).toBeNull();
  expect(shownText(1)).toBe('ilk');
});

test('[add-comment-editing#2.2] Save shows the new text and closes the editor', async () => {
  signedIn();
  withComments([comment(2, 'ikinci', 'jake'), comment(1, 'ilk', 'jake')]);
  await openArticle();

  await startEditing(1);
  type(1, 'ilk düzeltildi');
  await press(1, 'Kaydet');

  await waitFor(() => expect(editor(1)).toBeNull());
  expect(shownText(1)).toBe('ilk düzeltildi');
  expect(shownText(0)).toBe('ikinci');
  expect(button(1, 'Kaydet')).toBeNull();
  expect(button(1, 'Vazgeç')).toBeNull();
  expect(button(1, 'Düzenle')).not.toBeNull();
});

test('[add-comment-editing#2.2] Cancel restores the old text without sending a request', async () => {
  signedIn();
  withComments([comment(7, 'eski metin', 'jake')]);
  await openArticle();

  await startEditing(0);
  type(0, 'vazgeçilen metin');
  await press(0, 'Vazgeç');

  await waitFor(() => expect(editor(0)).toBeNull());
  expect(shownText(0)).toBe('eski metin');
  expect(isMarkedEdited(0)).toBe(false);
  expect(callsTo(`PUT ${commentPath(7)}`)).toHaveLength(0);
});

// 2.3: API hatası ve süren istek

test('[add-comment-editing#2.3] a rejected Save lists the API error and keeps the editor open', async () => {
  signedIn();
  withComments([comment(7, 'eski metin', 'jake')]);
  on(`PUT ${commentPath(7)}`, () => json(422, { errors: { body: ["can't be blank"] } }));
  await openArticle();

  await startEditing(0);
  type(0, '');
  await press(0, 'Kaydet');

  await waitFor(() => expect(errorMessages()).toEqual(['Metin boş bırakılamaz']));
  expect(editor(0)).not.toBeNull();
  expect(button(0, 'Kaydet')).not.toBeNull();
  expect(button(0, 'Vazgeç')).not.toBeNull();
  await waitFor(() => expect(button(0, 'Kaydet')!.disabled).toBe(false));
});

test('[add-comment-editing#2.3] Save is disabled while the request is in progress', async () => {
  signedIn();
  withComments([comment(7, 'eski metin', 'jake')]);
  let respond!: (response: Response) => void;
  on(
    `PUT ${commentPath(7)}`,
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  await openArticle();

  await startEditing(0);
  type(0, 'yeni metin');
  await press(0, 'Kaydet');

  await waitFor(() => expect(button(0, 'Kaydet')!.disabled).toBe(true));
  fireEvent.click(button(0, 'Kaydet')!);
  expect(callsTo(`PUT ${commentPath(7)}`)).toHaveLength(1);

  respond(json(200, { comment: comment(7, 'yeni metin', 'jake', EDIT_TIME) }));
  await waitFor(() => expect(editor(0)).toBeNull());
  expect(shownText(0)).toBe('yeni metin');
});

// 2.4: `Edited` yazısı

test('[add-comment-editing#2.4] a visitor sees Edited only on the edited comment', async () => {
  withComments([comment(2, 'düzenlenmiş', 'anna', EDIT_TIME), comment(1, 'ilk hali', 'jake')]);
  await openArticle();

  await waitFor(() => expect(cards()).toHaveLength(2));
  expect(isMarkedEdited(0)).toBe(true);
  expect(isMarkedEdited(1)).toBe(false);
});

test('[add-comment-editing#2.4] Edited appears after saving a changed text', async () => {
  signedIn();
  withComments([comment(7, 'eski metin', 'jake')]);
  await openArticle();

  await startEditing(0);
  expect(isMarkedEdited(0)).toBe(false);
  type(0, 'yeni metin');
  await press(0, 'Kaydet');

  await waitFor(() => expect(isMarkedEdited(0)).toBe(true));
});

test('[add-comment-editing#2.4] saving the same text does not add Edited', async () => {
  signedIn();
  withComments([comment(7, 'aynı metin', 'jake')]);
  await openArticle();

  await startEditing(0);
  await press(0, 'Kaydet');

  await waitFor(() => expect(editor(0)).toBeNull());
  expect(shownText(0)).toBe('aynı metin');
  expect(isMarkedEdited(0)).toBe(false);
});

// 2.5: düzenleme, vazgeçme ve kaydetme birlikte

test('[add-comment-editing#2.5] after Cancel the editor reopens with the saved text and can save', async () => {
  signedIn();
  withComments([comment(7, 'eski metin', 'jake')]);
  await openArticle();

  await startEditing(0);
  type(0, 'vazgeçilen metin');
  await press(0, 'Vazgeç');
  await startEditing(0);
  expect(editor(0)!.value).toBe('eski metin');

  type(0, 'yeni metin');
  await press(0, 'Kaydet');

  await waitFor(() => expect(editor(0)).toBeNull());
  expect(shownText(0)).toBe('yeni metin');
});
