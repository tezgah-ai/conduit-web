// add-featured-comment unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// src/api.ts'teki `setCommentPicked` ve public/styles.css üzerinden erişir; sırayı yorum
// kartlarının DOM'daki sırasından okur.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setCommentPicked } from '../src/api';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

const account = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

// Makalenin yazarı jake'tir; yorumları carol yazar, anna üçüncü kullanıcıdır.
const jake = account('jake');
const carol = account('carol');
const anna = account('anna');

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

type Options = {
  likes?: number;
  hidden?: boolean;
  parentId?: number | null;
  picked?: boolean;
};

// Büyük id daha yeni yorumdur.
const comment = (
  id: number,
  body: string,
  { likes = 0, hidden = false, parentId = null, picked = false }: Options = {},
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
    liked: false,
    picked,
    author: { username: 'carol', bio: null, image: null, following: false },
  };
};

type Comment = ReturnType<typeof comment>;

const commentsPath = `/api/articles/${dragon.slug}/comments`;
const pickPath = (id: number) => `${commentsPath}/${id}/pick`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (body: string) => Response;

let routes: Record<string, Handler>;
let calls: { route: string; headers: Headers }[];

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => call.route === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const route = `${method} ${url.pathname}`;
  calls.push({ route, headers: new Headers(init?.headers ?? request?.headers) });
  const handler = routes[route];
  return handler
    ? handler(typeof init?.body === 'string' ? init.body : '')
    : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  routes = {};
  calls = [];
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  vi.unstubAllGlobals();
});

function signedIn(user: ReturnType<typeof account>) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları ve seçimi saklar, gerçek API gibi en yeniden eskiye döner.
function withArticle(initial: Comment[]) {
  const current = new Map<number, Comment>();
  let lastId = 50;

  function serve(item: Comment) {
    current.set(item.id, item);
    const itemPath = `${commentsPath}/${item.id}`;
    const change = (changes: Partial<Comment>) => () => {
      const next = { ...current.get(item.id)!, ...changes };
      current.set(item.id, next);
      return json(200, { comment: next });
    };
    on(`POST ${pickPath(item.id)}`, () => {
      for (const [id, other] of current) current.set(id, { ...other, picked: false });
      return change({ picked: true })();
    });
    on(`DELETE ${pickPath(item.id)}`, change({ picked: false }));
    on(`POST ${itemPath}/hide`, change({ hidden: true, picked: false }));
    on(`DELETE ${itemPath}/hide`, change({ hidden: false }));
    on(`POST ${itemPath}/like`, () =>
      change({ liked: true, likesCount: current.get(item.id)!.likesCount + 1 })(),
    );
  }

  initial.forEach(serve);
  on(`GET /api/articles/${dragon.slug}`, () => json(200, { article: dragon }));
  on(`GET ${commentsPath}`, () =>
    json(200, { comments: [...current.values()].sort((a, b) => b.id - a.id) }),
  );
  on(`POST ${commentsPath}`, (body) => {
    const created = comment(++lastId, JSON.parse(body).comment.body);
    serve(created);
    return json(201, { comment: created });
  });
}

async function openAt(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname } = useLocation();
    return <output data-testid="location">{pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const openArticle = () => openAt(`/article/${dragon.slug}`);

const cards = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

const textOf = (card: Element) => card.querySelector('.card-text')?.textContent?.trim();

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

const PICK = 'Öne çıkar';
const UNPICK = 'Seçimi kaldır';
const LABEL = 'Yazarın seçimi';

const hasButton = (body: string, name: string) =>
  within(cardOf(body)).queryByRole('button', { name }) !== null;

// Yazıyı taşıyan kartların metinleri; her yazı bir kez sayılır.
const labelled = () =>
  cards().flatMap((card) => within(card).queryAllByText(LABEL).map(() => textOf(card)));

const expectLabel = (...bodies: string[]) =>
  waitFor(() => {
    expect(labelled()).toEqual(bodies);
    expect(screen.queryAllByText(LABEL)).toHaveLength(bodies.length);
  });

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// 2.1: seçme ve kaldırma istekleri

test.each([
  [true, 'POST'],
  [false, 'DELETE'],
])(
  '[add-featured-comment#2.1] setCommentPicked(%s) sends %s to the pick endpoint with the token',
  async (picked, method) => {
    const updated = comment(7, 'Katılıyorum', { picked });
    on(`${method} ${pickPath(7)}`, () => json(200, { comment: updated }));

    const result = await setCommentPicked(jake.token, dragon.slug, 7, picked);

    expect(result).toEqual({ ok: true, comment: updated });
    const sent = callsTo(`${method} ${pickPath(7)}`);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  },
);

test.each([
  [404, { errors: { comment: ['not found'] } }, 'Yorum bulunamadı'],
  [403, { errors: { comment: ['forbidden'] } }, 'Bu yorum için yetkiniz yok'],
  [500, { errors: {} }, 'İstek tamamlanamadı'],
])(
  '[add-featured-comment#2.1] setCommentPicked reports a %s answer in Turkish',
  async (status, body, sentence) => {
    on(`POST ${pickPath(7)}`, () => json(status, body));

    const result = await setCommentPicked(jake.token, dragon.slug, 7, true);

    expect(result).toEqual({ ok: false, errors: [sentence] });
  },
);

test.each(['is a reply', 'is hidden'])(
  '[add-featured-comment#2.1] setCommentPicked does not show the API message "%s" as it is',
  async (message) => {
    on(`POST ${pickPath(7)}`, () => json(422, { errors: { comment: [message] } }));

    const result = await setCommentPicked(jake.token, dragon.slug, 7, true);

    expect(result.ok).toBe(false);
    const errors = result.ok ? [] : result.errors;
    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toContain(message);
  },
);

// 2.2: sıra ve `Yazarın seçimi` yazısı

test('[add-featured-comment#2.2] the picked comment comes first with its replies and the most liked right below', async () => {
  withArticle([
    comment(1, 'seçili', { picked: true }),
    comment(2, 'beğenilen', { likes: 2 }),
    comment(3, 'yeni'),
    comment(4, 'seçiliye cevap', { parentId: 1 }),
    comment(5, 'beğenilene cevap', { parentId: 2 }),
  ]);
  await openArticle();

  await expectOrder('seçili', 'seçiliye cevap', 'beğenilen', 'beğenilene cevap', 'yeni');
  await expectLabel('seçili');
});

test('[add-featured-comment#2.2] when the picked comment is the most liked no other comment is promoted', async () => {
  withArticle([
    comment(1, 'seçili', { picked: true, likes: 3 }),
    comment(2, 'az beğenilen', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();

  await expectOrder('seçili', 'yeni', 'az beğenilen');
  await expectLabel('seçili');
});

test('[add-featured-comment#2.2] a new comment appears below the picked and the most liked comments', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'seçili', { picked: true }),
    comment(2, 'beğenilen', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();
  await expectOrder('seçili', 'beğenilen', 'yeni');

  fireEvent.change(await screen.findByPlaceholderText('Yorum yazın...'), {
    target: { value: 'taze' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));

  await expectOrder('seçili', 'beğenilen', 'taze', 'yeni');
  await expectLabel('seçili');
});

test('[add-featured-comment#2.2] liking a comment does not move the picked or the other comments', async () => {
  signedIn(anna);
  withArticle([comment(1, 'seçili', { picked: true }), comment(2, 'orta'), comment(3, 'yeni')]);
  await openArticle();
  await expectOrder('seçili', 'yeni', 'orta');

  fireEvent.click(await buttonIn('orta', 'Yorumu beğen (0)'));
  await buttonIn('orta', 'Yorum beğenisini geri al (1)');

  expect(shownOrder()).toEqual(['seçili', 'yeni', 'orta']);
});

// 2.3: yazarın düğmeleri

test('[add-featured-comment#2.3] the author gets the pick buttons only on visible top level comments', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'seçili', { picked: true }),
    comment(2, 'öteki'),
    comment(3, 'gizli olan', { hidden: true }),
    comment(4, 'cevap', { parentId: 1 }),
  ]);
  await openArticle();

  await buttonIn('seçili', UNPICK);
  expect(hasButton('seçili', PICK)).toBe(false);
  expect(hasButton('öteki', PICK)).toBe(true);
  expect(hasButton('öteki', UNPICK)).toBe(false);
  for (const body of ['gizli olan', 'cevap']) {
    expect(hasButton(body, PICK), body).toBe(false);
    expect(hasButton(body, UNPICK), body).toBe(false);
  }
});

test.each([
  ['the comment owner', carol],
  ['another user', anna],
  ['a visitor', null],
])(
  '[add-featured-comment#2.3] %s sees the label but no pick buttons',
  async (_name, user) => {
    if (user) signedIn(user);
    withArticle([comment(1, 'seçili', { picked: true }), comment(2, 'öteki')]);
    await openArticle();
    // Oturumun yüklendiği, ona bağlı düğmelerden anlaşılır.
    await buttonIn('öteki', user === carol ? 'Düzenle' : /Yorumu beğen/);
    if (user) await buttonIn('öteki', 'Cevapla');

    await expectLabel('seçili');
    expect(screen.queryByRole('button', { name: PICK })).toBeNull();
    expect(screen.queryByRole('button', { name: UNPICK })).toBeNull();
  },
);

test('[add-featured-comment#2.3] picking and picking another reorder the cards without reloading', async () => {
  signedIn(jake);
  withArticle([comment(1, 'eski'), comment(2, 'yeni')]);
  await openArticle();
  await expectOrder('yeni', 'eski');

  fireEvent.click(await buttonIn('eski', PICK));

  await expectOrder('eski', 'yeni');
  await expectLabel('eski');
  expect(hasButton('eski', UNPICK)).toBe(true);
  expect(callsTo(`POST ${pickPath(1)}`)).toHaveLength(1);
  expect(callsTo(`POST ${pickPath(1)}`)[0].headers.get('Authorization')).toBe(
    `Token ${jake.token}`,
  );

  fireEvent.click(await buttonIn('yeni', PICK));

  await expectOrder('yeni', 'eski');
  await expectLabel('yeni');
  expect(hasButton('eski', PICK)).toBe(true);
  expect(hasButton('eski', UNPICK)).toBe(false);
  expect(callsTo(`GET ${commentsPath}`)).toHaveLength(1);
});

test('[add-featured-comment#2.3] removing the pick puts the most liked comment back on top', async () => {
  signedIn(jake);
  withArticle([
    comment(1, 'eski', { picked: true }),
    comment(2, 'orta', { likes: 1 }),
    comment(3, 'yeni'),
  ]);
  await openArticle();
  await expectOrder('eski', 'orta', 'yeni');

  fireEvent.click(await buttonIn('eski', UNPICK));

  await expectOrder('orta', 'yeni', 'eski');
  await expectLabel();
  expect(hasButton('eski', PICK)).toBe(true);
  expect(callsTo(`DELETE ${pickPath(1)}`)).toHaveLength(1);
  expect(callsTo(`GET ${commentsPath}`)).toHaveLength(1);
});

test('[add-featured-comment#2.3] hiding the picked comment removes the label and showing it does not bring it back', async () => {
  signedIn(jake);
  withArticle([comment(1, 'seçili', { picked: true }), comment(2, 'öteki')]);
  await openArticle();
  await buttonIn('seçili', UNPICK);
  await expectLabel('seçili');

  fireEvent.click(await buttonIn('seçili', 'Gizle'));
  await buttonIn('seçili', 'Göster');

  await expectLabel();
  expect(hasButton('seçili', PICK)).toBe(false);
  expect(hasButton('seçili', UNPICK)).toBe(false);

  fireEvent.click(await buttonIn('seçili', 'Göster'));
  await buttonIn('seçili', 'Gizle');

  await expectLabel();
  expect(hasButton('seçili', PICK)).toBe(true);
});

test('[add-featured-comment#2.3] a rejected pick is listed in the error messages and the pick stays', async () => {
  signedIn(jake);
  withArticle([comment(1, 'seçili', { picked: true }), comment(2, 'silinmiş')]);
  on(`POST ${pickPath(2)}`, () => json(404, { errors: { comment: ['not found'] } }));
  await openArticle();

  fireEvent.click(await buttonIn('silinmiş', PICK));

  await waitFor(() => expect(errorMessages()).toEqual(['Yorum bulunamadı']));
  await expectLabel('seçili');
});

// 2.4: okunurluk ve telefon genişliği

test.each([
  ['light', 'off'],
  ['dark', 'off'],
  ['light', 'on'],
])(
  '[add-featured-comment#2.4] the label is readable in the %s theme with paper %s',
  async (theme, paper) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('paper', paper);
    withArticle([comment(1, 'seçili', { picked: true })]);
    await openArticle();
    await expectLabel('seçili');
    expect(document.documentElement.getAttribute('data-theme')).toBe(theme);
    expect(document.documentElement.getAttribute('data-paper')).toBe(paper);

    const styles = computedStyles();
    const label = within(cardOf('seçili')).getByText(LABEL);

    expect(
      contrast(styles.color(label), styles.visibleBackground(label)),
    ).toBeGreaterThanOrEqual(4.5);
  },
);

test('[add-featured-comment#2.4] on a phone the footer wraps and the pick buttons are as tall as the other buttons', async () => {
  signedIn(jake);
  withArticle([comment(1, 'seçili', { picked: true }), comment(2, 'öteki')]);
  await openArticle();
  const buttons = [await buttonIn('seçili', UNPICK), await buttonIn('öteki', PICK)];
  const minHeight = (element: Element) => {
    const value = styleOf(element, 'min-height', { width: 360 }) ?? '0';
    return parseFloat(value) * (value.endsWith('rem') ? 16 : 1);
  };

  for (const button of buttons) {
    const footer = button.closest('.card-footer');
    expect(footer).not.toBeNull();
    expect(styleOf(footer!, 'flex-wrap', { width: 360 })).toBe('wrap');
    const other = within(footer as HTMLElement).getByRole('button', { name: 'Cevapla' });
    expect(minHeight(button)).toBe(minHeight(other));
  }
});

// 2.5: bildirimler sayfası

test('[add-featured-comment#2.5] the pick notification reads as a sentence and leads to the article', async () => {
  signedIn(carol);
  withArticle([comment(1, 'seçili', { picked: true })]);
  on('GET /api/notifications', () =>
    json(200, {
      notifications: [
        {
          id: 1,
          type: 'pick',
          actor: { username: 'jake', image: null },
          article: { slug: dragon.slug, title: dragon.title },
          createdAt: '2026-12-25T12:00:00.000Z',
          read: false,
        },
      ],
      notificationsCount: 1,
      unreadCount: 1,
    }),
  );
  on('POST /api/notifications/read', () => json(200, { unreadCount: 0 }));
  await openAt('/notifications');

  const sentence = `jake, ${dragon.title} makalesinde yorumunuzu öne çıkardı`;
  await waitFor(() =>
    expect(document.querySelector('.notification-text')?.textContent).toBe(sentence),
  );
  const link = document.querySelector<HTMLAnchorElement>('.notification-item a')!;
  expect(link.getAttribute('href')).toBe(`/article/${dragon.slug}`);
  fireEvent.click(link);

  await waitFor(() =>
    expect(screen.getByTestId('location').textContent).toBe(`/article/${dragon.slug}`),
  );
});
