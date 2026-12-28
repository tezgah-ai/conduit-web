// show-top-comment-first unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir; sırayı yorum kartlarının DOM'daki sırasından okur.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const account = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

// Makalelerin yazarı jake'tir; okuyucu anna'dır, yorumları carol yazar.
const anna = account('anna');
const jake = account('jake');

const makeArticle = (slug: string, title: string) => ({
  slug,
  title,
  description: `${title} hakkında`,
  body: `${title} metni`,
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
});

type Article = ReturnType<typeof makeArticle>;

const dragon = makeArticle('how-to-train-your-dragon', 'How to train your dragon');
const phoenix = makeArticle('how-to-feed-your-phoenix', 'How to feed your phoenix');

type Options = {
  likes?: number;
  liked?: boolean;
  hidden?: boolean;
  parentId?: number | null;
};

// Büyük id daha yeni yorumdur.
const comment = (
  id: number,
  body: string,
  { likes = 0, liked = false, hidden = false, parentId = null }: Options = {},
) => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    editedAt: null,
    hidden,
    parentId,
    likesCount: likes,
    liked,
    author: { username: 'carol', bio: null, image: null, following: false },
  };
};

type Comment = ReturnType<typeof comment>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (body: string) => Response;

let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const handler = routes[`${method} ${url.pathname}`];
  return handler
    ? handler(typeof init?.body === 'string' ? init.body : '')
    : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function signedIn(user: ReturnType<typeof account>) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları saklar ve gerçek API gibi en yeniden eskiye döner.
function withArticle(initial: Comment[], article: Article = dragon) {
  const path = `/api/articles/${article.slug}`;
  const current = new Map<number, Comment>();
  let lastId = 50;

  function serve(item: Comment) {
    current.set(item.id, item);
    const itemPath = `${path}/comments/${item.id}`;
    const change = (changes: (old: Comment) => Partial<Comment>) => () => {
      const next = { ...current.get(item.id)!, ...changes(current.get(item.id)!) };
      current.set(item.id, next);
      return json(200, { comment: next });
    };
    on(
      `POST ${itemPath}/like`,
      change((old) => ({ liked: true, likesCount: old.likesCount + 1 })),
    );
    on(
      `DELETE ${itemPath}/like`,
      change((old) => ({ liked: false, likesCount: old.likesCount - 1 })),
    );
    on(
      `POST ${itemPath}/hide`,
      change(() => ({ hidden: true })),
    );
    on(
      `DELETE ${itemPath}/hide`,
      change(() => ({ hidden: false })),
    );
    on(`DELETE ${itemPath}`, () => {
      current.delete(item.id);
      for (const [id, other] of current) {
        if (other.parentId === item.id) current.set(id, { ...other, parentId: null });
      }
      return new Response(null, { status: 204 });
    });
    on(`POST ${itemPath}/replies`, (body) => create(body, item.id));
  }

  function create(body: string, parentId: number | null) {
    const created = comment(++lastId, JSON.parse(body).comment.body, { parentId });
    serve(created);
    return json(201, { comment: created });
  }

  initial.forEach(serve);
  on(`GET ${path}`, () => json(200, { article }));
  on(`GET ${path}/comments`, () =>
    json(200, { comments: [...current.values()].sort((a, b) => b.id - a.id) }),
  );
  on(`POST ${path}/comments`, (body) => create(body, null));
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
}

const cards = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

const textOf = (card: Element) => card.querySelector('.card-block')?.textContent?.trim();

const shownOrder = () => cards().map(textOf);

const expectOrder = (...bodies: string[]) =>
  waitFor(() => expect(shownOrder()).toEqual(bodies));

function cardOf(body: string) {
  const card = cards().find((element) => textOf(element) === body);
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

// Oturum yüklenince görünen düğmeler beklenir.
const buttonIn = (body: string, name: string | RegExp) =>
  waitFor(() => within(cardOf(body)).getByRole('button', { name }));

// Beğenir ya da geri alır ve yeni sayının düğmede göründüğünü bekler.
async function like(body: string, count: number) {
  fireEvent.click(await buttonIn(body, `Yorumu beğen (${count - 1})`));
  await buttonIn(body, `Yorum beğenisini geri al (${count})`);
}

async function unlike(body: string, count: number) {
  fireEvent.click(await buttonIn(body, `Yorum beğenisini geri al (${count + 1})`));
  await buttonIn(body, `Yorumu beğen (${count})`);
}

async function postComment(text: string) {
  const input = await screen.findByPlaceholderText('Yorum yazın...');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));
  await waitFor(() => expect(shownOrder()).toContain(text));
}

async function postReply(parent: string, text: string) {
  fireEvent.click(await buttonIn(parent, 'Cevapla'));
  fireEvent.change(screen.getByPlaceholderText('Cevap yazın...'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Cevabı Gönder' }));
  await waitFor(() => expect(shownOrder()).toContain(text));
}

// 1.1: üste alınacak yorum

test('[show-top-comment-first#1.1] the most liked comment comes first and the rest stay newest first', async () => {
  withArticle([
    comment(1, 'eski', { likes: 3 }),
    comment(2, 'orta', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();

  await expectOrder('eski', 'yeni', 'orta');
});

test('[show-top-comment-first#1.1] the newest of the equally liked comments comes first', async () => {
  withArticle([
    comment(1, 'ilk', { likes: 1 }),
    comment(2, 'ikinci', { likes: 1 }),
    comment(3, 'üçüncü'),
  ]);
  await openArticle();

  await expectOrder('ikinci', 'üçüncü', 'ilk');
});

test('[show-top-comment-first#1.1] a hidden comment is skipped in favor of the next most liked one', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'beğenilen', { likes: 1 }),
    comment(2, 'gizli olan', { likes: 3, hidden: true }),
    comment(3, 'yeni'),
  ]);
  await openArticle();

  await expectOrder('beğenilen', 'yeni', 'gizli olan');
});

test('[show-top-comment-first#1.1] a liked reply is not chosen and stays under its parent', async () => {
  withArticle([
    comment(1, 'ilk', { likes: 1 }),
    comment(2, 'ikinci'),
    comment(3, 'cevap', { likes: 2, parentId: 2 }),
    comment(4, 'üçüncü'),
  ]);
  await openArticle();

  await expectOrder('ilk', 'üçüncü', 'ikinci', 'cevap');
});

test('[show-top-comment-first#1.1] a reply whose parent is not listed can come first', async () => {
  // 99 numaralı üst yorum listede yoktur.
  withArticle([comment(1, 'yetim cevap', { likes: 1, parentId: 99 }), comment(2, 'yeni')]);
  await openArticle();

  await expectOrder('yetim cevap', 'yeni');
});

test('[show-top-comment-first#1.1] without any like the order stays newest first', async () => {
  withArticle([comment(1, 'eski'), comment(2, 'orta'), comment(3, 'yeni')]);
  await openArticle();

  await expectOrder('yeni', 'orta', 'eski');
});

// 1.2: konunun birlikte taşınması ve yeni yorumlar

test('[show-top-comment-first#1.2] the top comment moves with its replies, which stay oldest first', async () => {
  withArticle([
    comment(1, 'ilk', { likes: 1 }),
    comment(2, 'ikinci'),
    comment(3, 'cevap1', { parentId: 1 }),
    comment(4, 'cevap2', { likes: 5, parentId: 1 }),
    comment(5, 'üçüncü'),
  ]);
  await openArticle();

  await expectOrder('ilk', 'cevap1', 'cevap2', 'üçüncü', 'ikinci');
});

test('[show-top-comment-first#1.2] a new comment appears right below the top comment and its replies', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'eski', { likes: 1 }),
    comment(2, 'yeni'),
    comment(3, 'cevap', { parentId: 1 }),
  ]);
  await openArticle();
  await expectOrder('eski', 'cevap', 'yeni');

  await postComment('taze');

  await expectOrder('eski', 'cevap', 'taze', 'yeni');
});

test('[show-top-comment-first#1.2] without a top comment a new comment appears first', async () => {
  signedIn(anna);
  withArticle([comment(1, 'eski'), comment(2, 'yeni')]);
  await openArticle();

  await postComment('taze');

  await expectOrder('taze', 'yeni', 'eski');
});

test('[show-top-comment-first#1.2] new replies appear at the end of their own thread', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'eski', { likes: 1 }),
    comment(2, 'yeni'),
    comment(3, 'cevap', { parentId: 1 }),
  ]);
  await openArticle();
  await expectOrder('eski', 'cevap', 'yeni');

  await postReply('yeni', 'yeniye cevap');
  await expectOrder('eski', 'cevap', 'yeni', 'yeniye cevap');

  await postReply('eski', 'eskiye cevap');
  await expectOrder('eski', 'cevap', 'eskiye cevap', 'yeni', 'yeniye cevap');
});

// 1.3: seçimin sayfa açılışında sabitlenmesi

test('[show-top-comment-first#1.3] liking another comment reorders only after the page is opened again', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'eski', { likes: 1 }),
    comment(2, 'orta', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();
  await expectOrder('orta', 'yeni', 'eski');

  await like('eski', 2);
  expect(shownOrder()).toEqual(['orta', 'yeni', 'eski']);

  cleanup();
  await openArticle();
  await expectOrder('eski', 'yeni', 'orta');
});

test('[show-top-comment-first#1.3] hiding the top comment keeps it in place and promotes no other', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'eski', { likes: 2 }),
    comment(2, 'orta', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();
  await expectOrder('eski', 'yeni', 'orta');

  fireEvent.click(await buttonIn('eski', 'Gizle'));
  await buttonIn('eski', 'Göster');

  expect(shownOrder()).toEqual(['eski', 'yeni', 'orta']);
});

test('[show-top-comment-first#1.3] showing a hidden comment again does not move it to the top', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'eski', { likes: 1 }),
    comment(2, 'gizli olan', { likes: 3, hidden: true }),
    comment(3, 'yeni'),
  ]);
  await openArticle();
  await expectOrder('eski', 'yeni', 'gizli olan');

  fireEvent.click(await buttonIn('gizli olan', 'Göster'));
  await buttonIn('gizli olan', 'Gizle');

  expect(shownOrder()).toEqual(['eski', 'yeni', 'gizli olan']);
});

// 1.4: silme, gizleme, beğeniyi geri alma ve başka makaleye geçiş

test('[show-top-comment-first#1.4] deleting the top comment promotes no other comment', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'eski', { likes: 2 }),
    comment(2, 'orta', { likes: 1 }),
    comment(3, 'yeni'),
    comment(4, 'cevap', { parentId: 1 }),
  ]);
  await openArticle();
  await expectOrder('eski', 'cevap', 'yeni', 'orta');

  await buttonIn('eski', 'Gizle');
  fireEvent.click(within(cardOf('eski')).getByRole('button', { name: 'Yorumu sil' }));

  // Üst yorumsuz kalan cevap, yazıldığı zamana göre yerini alır.
  await expectOrder('cevap', 'yeni', 'orta');
});

test('[show-top-comment-first#1.4] taking the like back does not change the order', async () => {
  signedIn(anna);
  withArticle([comment(1, 'eski', { likes: 1, liked: true }), comment(2, 'yeni')]);
  await openArticle();
  await expectOrder('eski', 'yeni');

  await unlike('eski', 0);

  expect(shownOrder()).toEqual(['eski', 'yeni']);
});

test('[show-top-comment-first#1.4] the top comment is chosen again on another article', async () => {
  withArticle([comment(1, 'ejderha eski', { likes: 1 }), comment(2, 'ejderha yeni')]);
  withArticle(
    [
      comment(11, 'anka eski'),
      comment(12, 'anka orta', { likes: 1 }),
      comment(13, 'anka yeni'),
    ],
    phoenix,
  );
  const { body: _body, ...preview } = phoenix;
  on(`GET /api/articles/${dragon.slug}/next`, () => json(200, { article: preview }));
  await openArticle();
  await expectOrder('ejderha eski', 'ejderha yeni');

  fireEvent.click(await screen.findByRole('link', { name: phoenix.title }));

  await expectOrder('anka orta', 'anka yeni', 'anka eski');
});
