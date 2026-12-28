// add-comment-likes unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// src/api.ts'teki `setCommentLiked` ve public/styles.css üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setCommentLiked, type Comment as ApiComment } from '../src/api';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type Comment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  hidden: boolean;
  parentId: number | null;
  likesCount: number;
  liked: boolean;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = { method: string; path: string; headers: Headers };

type Handler = () => Response | Promise<Response>;

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Makalenin yazarı jake'tir; testlerdeki okuyucu anna'dır.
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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = (
  id: number,
  body: string,
  username: string,
  { likesCount = 0, liked = false, parentId = null as number | null } = {},
): Comment => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    editedAt: null,
    hidden: false,
    parentId,
    likesCount,
    liked,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const likePath = (id: number) => `${commentsPath}/${id}/like`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const likeCalls = () => calls.filter((call) => call.path.endsWith('/like'));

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
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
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
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  vi.unstubAllGlobals();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  on('GET /api/user', () => json(200, { user: anna }));
}

// Sahte API: beğeniyi saklar ve gerçek API gibi güncel yorumu döner.
function withArticle(initial: Comment[]) {
  const current = new Map(initial.map((item) => [item.id, item]));
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  on(`GET ${commentsPath}`, () =>
    json(200, { comments: [...current.values()].sort((a, b) => b.id - a.id) }),
  );
  const setLiked = (id: number, liked: boolean) => () => {
    const item = current.get(id)!;
    const change = item.liked === liked ? 0 : liked ? 1 : -1;
    const next = { ...item, liked, likesCount: item.likesCount + change };
    current.set(id, next);
    return json(200, { comment: next });
  };
  for (const { id } of initial) {
    on(`POST ${likePath(id)}`, setLiked(id, true));
    on(`DELETE ${likePath(id)}`, setLiked(id, false));
  }
}

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={[`/article/${dragon.slug}`]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelector('.card-text')).not.toBeNull());
}

function cardOf(body: string) {
  const card = Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)')).find(
    (element) => element.querySelector('.card-block')?.textContent?.trim() === body,
  );
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

const likeButton = (body: string) =>
  cardOf(body).querySelector<HTMLButtonElement>('button.comment-like');

async function findLikeButton(body: string) {
  await waitFor(() => expect(likeButton(body), `"${body}" beğeni düğmesi`).not.toBeNull());
  return likeButton(body)!;
}

const likeName = (count: number) => `Yorumu beğen (${count})`;
const unlikeName = (count: number) => `Yorum beğenisini geri al (${count})`;

// Kartta bu erişilebilir ada sahip `.comment-like` düğmesi.
async function named(body: string, name: string) {
  return waitFor(() => {
    const button = within(cardOf(body)).getByRole('button', { name });
    expect(button.classList.contains('comment-like')).toBe(true);
    return button as HTMLButtonElement;
  });
}

// Ekran okuyucuya ayrılmış (görsel olarak gizli) ya da gösterilmeyen metin görünen sayı sayılmaz.
function concealed(element: Element) {
  const set = (property: string) => {
    const value = styleOf(element, property, { width: 1024 });
    return value !== undefined && value !== 'none' && value !== 'auto';
  };
  return (
    element.hasAttribute('hidden') ||
    styleOf(element, 'display', { width: 1024 }) === 'none' ||
    set('clip') ||
    set('clip-path')
  );
}

function visibleTexts(element: Element): Text[] {
  if (concealed(element)) return [];
  return Array.from(element.childNodes).flatMap((node) => {
    if (node instanceof Element) return visibleTexts(node);
    return node instanceof Text && node.textContent?.trim() ? [node] : [];
  });
}

const visibleText = (element: Element) =>
  visibleTexts(element)
    .map((node) => node.textContent)
    .join('')
    .trim();

const heartOf = (element: Element) => {
  const icon = element.querySelector('svg');
  return {
    shape: icon?.querySelector('path')?.getAttribute('d'),
    filled: icon !== null && icon.getAttribute('fill') !== 'none',
  };
};

async function favoriteHeartShape() {
  const button = await screen.findByRole('button', { name: /Favorilere Ekle/ });
  const { shape } = heartOf(button);
  expect(shape).toBeTruthy();
  return shape;
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// 2.1: Comment tipindeki alanlar, beğenme ve geri alma çağrıları

test.each([
  [true, 'POST', 1],
  [false, 'DELETE', 0],
])(
  '[add-comment-likes#2.1] setCommentLiked(%s) sends %s to the like endpoint with the token',
  async (liked, method, likesCount) => {
    const updated: ApiComment = comment(7, 'Katılıyorum', 'jake', { liked, likesCount });
    on(`${method} ${likePath(7)}`, () => json(200, { comment: updated }));

    const result = await setCommentLiked(anna.token, dragon.slug, 7, liked);

    expect(result).toEqual({ ok: true, comment: updated });
    const sent = callsTo(`${method} ${likePath(7)}`);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  },
);

test('[add-comment-likes#2.1] setCommentLiked reports a server error with the general sentence', async () => {
  on(`POST ${likePath(7)}`, () => new Response('Internal Server Error', { status: 500 }));

  const result = await setCommentLiked(anna.token, dragon.slug, 7, true);

  expect(result).toEqual({ ok: false, errors: ['İstek tamamlanamadı'] });
});

// 2.2: yorum ve cevap kartlarındaki düğme

test('[add-comment-likes#2.2] the button shows the favorite heart, the count and its name for both states', async () => {
  signedIn();
  withArticle([
    comment(1, 'beğenilmemiş', 'jake', { likesCount: 3 }),
    comment(2, 'beğenilmiş', 'jake', { likesCount: 7, liked: true }),
  ]);
  await openArticle();
  const heart = await favoriteHeartShape();

  const plain = await named('beğenilmemiş', likeName(3));
  const liked = await named('beğenilmiş', unlikeName(7));

  expect(plain.closest('.card-footer')).not.toBeNull();
  expect(heartOf(plain)).toEqual({ shape: heart, filled: false });
  expect(visibleText(plain)).toBe('3');
  expect(heartOf(liked)).toEqual({ shape: heart, filled: true });
  expect(visibleText(liked)).toBe('7');
});

test('[add-comment-likes#2.2] pressing the button likes and unlikes without reloading the list', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'jake')]);
  await openArticle();

  fireEvent.click(await named('ilk', likeName(0)));

  const liked = await named('ilk', unlikeName(1));
  expect(heartOf(liked).filled).toBe(true);
  expect(visibleText(liked)).toBe('1');
  expect(callsTo(`POST ${likePath(1)}`)).toHaveLength(1);
  expect(callsTo(`POST ${likePath(1)}`)[0].headers.get('Authorization')).toBe(
    `Token ${anna.token}`,
  );

  await waitFor(() => expect(likeButton('ilk')!.disabled).toBe(false));
  fireEvent.click(likeButton('ilk')!);

  const plain = await named('ilk', likeName(0));
  expect(heartOf(plain).filled).toBe(false);
  expect(visibleText(plain)).toBe('0');
  expect(callsTo(`DELETE ${likePath(1)}`)).toHaveLength(1);
  expect(callsTo(`GET ${commentsPath}`)).toHaveLength(1);
});

test('[add-comment-likes#2.2] a reply is liked with its own id and the parent keeps its count', async () => {
  signedIn();
  withArticle([comment(1, 'üst yorum', 'jake'), comment(2, 'cevap', 'jake', { parentId: 1 })]);
  await openArticle();

  fireEvent.click(await named('cevap', likeName(0)));

  await named('cevap', unlikeName(1));
  await named('üst yorum', likeName(0));
  expect(likeCalls().map((call) => `${call.method} ${call.path}`)).toEqual([
    `POST ${likePath(2)}`,
  ]);
});

test('[add-comment-likes#2.2] the button is disabled while the request is pending', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'jake')]);
  let answer!: (response: Response) => void;
  on(`POST ${likePath(1)}`, () => new Promise<Response>((resolve) => (answer = resolve)));
  await openArticle();

  fireEvent.click(await findLikeButton('ilk'));

  await waitFor(() => expect(likeButton('ilk')!.disabled).toBe(true));
  fireEvent.click(likeButton('ilk')!);
  expect(likeCalls()).toHaveLength(1);

  answer(json(200, { comment: comment(1, 'ilk', 'jake', { likesCount: 1, liked: true }) }));

  await named('ilk', unlikeName(1));
  await waitFor(() => expect(likeButton('ilk')!.disabled).toBe(false));
});

test('[add-comment-likes#2.2] a visitor sees the count and is taken to /login without a like request', async () => {
  withArticle([comment(1, 'ilk', 'jake', { likesCount: 1 })]);
  await openArticle();

  const button = await named('ilk', likeName(1));
  expect(visibleText(button)).toBe('1');
  fireEvent.click(button);

  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/login'));
  expect(likeCalls()).toHaveLength(0);
});

test('[add-comment-likes#2.2] a failed like is listed in the error messages and the button stays as it was', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'jake')]);
  on(`POST ${likePath(1)}`, () => new Response('Internal Server Error', { status: 500 }));
  await openArticle();

  fireEvent.click(await named('ilk', likeName(0)));

  await waitFor(() => expect(errorMessages()).toEqual(['İstek tamamlanamadı']));
  const button = await named('ilk', likeName(0));
  await waitFor(() => expect(button.disabled).toBe(false));
});

// 2.3: kendi yorumu ve oturumun yüklenmesi

test('[add-comment-likes#2.3] own comments show only the count, and nothing when nobody liked them', async () => {
  signedIn();
  withArticle([
    comment(1, 'beğenilen yorumum', 'anna', { likesCount: 1 }),
    comment(2, 'beğenilmeyen yorumum', 'anna'),
    comment(3, 'jake yorumu', 'jake'),
    comment(4, 'beğenilen cevabım', 'anna', { likesCount: 2, parentId: 3 }),
  ]);
  await openArticle();
  const heart = await favoriteHeartShape();
  // Oturum yüklendiğinde başkasının yorumunda düğme vardır.
  await findLikeButton('jake yorumu');

  for (const [body, count] of [
    ['beğenilen yorumum', '1'],
    ['beğenilen cevabım', '2'],
  ]) {
    const shown = cardOf(body).querySelector('.comment-like-count');
    expect(shown, body).not.toBeNull();
    expect(visibleText(shown!)).toBe(count);
    expect(heartOf(shown!).shape).toBe(heart);
    expect(shown!.closest('button, [role="button"]')).toBeNull();
    expect(shown!.querySelector('button, [role="button"]')).toBeNull();
    expect(likeButton(body)).toBeNull();
  }
  expect(likeButton('beğenilmeyen yorumum')).toBeNull();
  expect(cardOf('beğenilmeyen yorumum').querySelector('.comment-like-count')).toBeNull();
});

test('[add-comment-likes#2.3] no like button is shown while the session is still loading', async () => {
  localStorage.setItem('jwtToken', anna.token);
  let answer!: (response: Response) => void;
  const session = new Promise<Response>((resolve) => (answer = resolve));
  on('GET /api/user', () => session);
  withArticle([
    comment(1, 'yorumum', 'anna', { likesCount: 1 }),
    comment(2, 'jake yorumu', 'jake'),
  ]);
  await openArticle();

  expect(document.querySelectorAll('.comment-like')).toHaveLength(0);

  answer(json(200, { user: anna }));

  await findLikeButton('jake yorumu');
  expect(likeButton('yorumum')).toBeNull();
});

// 2.4: okunurluk ve telefon genişliği

test.each([
  ['light', 'off'],
  ['dark', 'off'],
  ['light', 'on'],
])(
  '[add-comment-likes#2.4] the count is readable in the %s theme with paper %s',
  async (theme, paper) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('paper', paper);
    signedIn();
    withArticle([
      comment(1, 'beğenilmemiş', 'jake', { likesCount: 3 }),
      comment(2, 'beğenilmiş', 'jake', { likesCount: 7, liked: true }),
    ]);
    await openArticle();
    const buttons = [await findLikeButton('beğenilmemiş'), await findLikeButton('beğenilmiş')];
    expect(document.documentElement.getAttribute('data-theme')).toBe(theme);
    expect(document.documentElement.getAttribute('data-paper')).toBe(paper);

    const styles = computedStyles();

    for (const button of buttons) {
      const count = visibleTexts(button)[0]?.parentElement;
      expect(count, 'görünen sayı').toBeTruthy();
      expect(
        contrast(styles.color(count!), styles.visibleBackground(count!)),
        visibleText(button),
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-comment-likes#2.4] on a phone the footer wraps and the button is as tall as the other buttons', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'jake')]);
  await openArticle();
  const button = await findLikeButton('ilk');
  const other = within(cardOf('ilk')).getByRole('button', { name: 'Cevapla' });
  const footer = button.closest('.card-footer');
  const minHeight = (element: Element) => {
    const value = styleOf(element, 'min-height', { width: 360 }) ?? '0';
    return parseFloat(value) * (value.endsWith('rem') ? 16 : 1);
  };

  expect(footer).not.toBeNull();
  expect(styleOf(footer!, 'flex-wrap', { width: 360 })).toBe('wrap');
  expect(minHeight(button)).toBe(minHeight(other));
});
