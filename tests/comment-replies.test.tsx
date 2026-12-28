// add-comment-replies unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// src/api.ts'teki `createReply` ve public/styles.css üzerinden erişir.
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  createReply,
  type Comment as ApiComment,
  type Notification as ApiNotification,
} from '../src/api';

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
  parentId: number | null;
  likesCount: number;
  liked: boolean;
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

// Büyük id daha yeni yorumdur.
const comment = (
  id: number,
  body: string,
  username: string,
  parentId: number | null = null,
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
    likesCount: 0,
    liked: false,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const repliesPath = (id: number) => `${commentsPath}/${id}/replies`;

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
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(user: User = jake) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: yorumları saklar ve gerçek API gibi en yeniden eskiye döner. Silinen yorumun
// cevapları kalır, `parentId` değerleri null olur.
function withArticle(initial: Comment[], { closed = false, poster = anna } = {}) {
  let current = [...initial];
  on(`GET ${articlePath}`, () => json(200, { article: { ...dragon, commentsClosed: closed } }));
  on(`GET ${commentsPath}`, () =>
    json(200, { comments: [...current].sort((a, b) => b.id - a.id) }),
  );
  for (const { id } of initial) {
    on(`POST ${repliesPath(id)}`, (call) => {
      const text: string = JSON.parse(call.body).comment.body;
      if (text.trim() === '') return json(422, { errors: { body: ["can't be blank"] } });
      const created = comment(50, text, poster.username, id);
      current = [...current, created];
      return json(201, { comment: created });
    });
    on(`DELETE ${commentsPath}/${id}`, () => {
      current = current
        .filter((item) => item.id !== id)
        .map((item) => (item.parentId === id ? { ...item, parentId: null } : item));
      return new Response(null, { status: 204 });
    });
  }
}

async function openApp(path: string) {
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

async function openArticle() {
  await openApp(`/article/${dragon.slug}`);
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(dragon.title),
  );
}

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)'));

const bodyOf = (card: HTMLElement) => card.querySelector('.card-block')?.textContent?.trim();

// Kartlar sayfadaki sırasıyla; cevap kartının metni "↳ " ile başlar.
const thread = () =>
  cards().map((card) =>
    card.classList.contains('comment-reply') ? `↳ ${bodyOf(card)}` : bodyOf(card),
  );

const showsThread = (expected: string[]) => waitFor(() => expect(thread()).toEqual(expected));

function cardOf(body: string) {
  const card = cards().find((element) => bodyOf(element) === body);
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

const replyButton = (body: string) =>
  within(cardOf(body)).queryByRole('button', { name: 'Cevapla' });

const replyButtons = () => screen.queryAllByRole('button', { name: 'Cevapla' });

async function pressReply(body: string) {
  await waitFor(() => expect(replyButton(body)).not.toBeNull());
  fireEvent.click(replyButton(body)!);
}

const replyForm = () => document.querySelector<HTMLElement>('.reply-form');

const replyField = () =>
  document.querySelector<HTMLTextAreaElement>('.reply-form textarea[placeholder="Cevap yazın..."]');

const formButton = (name: 'Cevabı Gönder' | 'Vazgeç') =>
  within(replyForm()!).getByRole('button', { name });

function send(text: string) {
  fireEvent.change(replyField()!, { target: { value: text } });
  fireEvent.click(formButton('Cevabı Gönder'));
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// 2.1: Comment tipindeki alan ve cevap isteği

test('[add-comment-replies#2.1] createReply posts the text to the replies endpoint with the token', async () => {
  const created: ApiComment = comment(50, 'Katılıyorum', 'anna', 7);
  on(`POST ${repliesPath(7)}`, () => json(201, { comment: created }));

  const result = await createReply(anna.token, dragon.slug, 7, 'Katılıyorum');

  expect(result).toEqual({ ok: true, comment: created });
  const sent = callsTo(`POST ${repliesPath(7)}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(sent[0].headers.get('Content-Type')).toBe('application/json');
  expect(JSON.parse(sent[0].body)).toEqual({ comment: { body: 'Katılıyorum' } });
});

test.each([
  [403, { comments: ['blocked'] }, 'Bu makaleye yorum yapamazsınız'],
  [403, { comments: ['closed'] }, 'Yorumlar kapalı'],
  [404, { comment: ['not found'] }, 'Yorum bulunamadı'],
  [422, { body: ["can't be blank"] }, 'Metin boş bırakılamaz'],
])(
  '[add-comment-replies#2.1] createReply turns a %i answer %j into its Turkish sentence',
  async (status, errors, sentence) => {
    on(`POST ${repliesPath(7)}`, () => json(status, { errors }));

    const result = await createReply(anna.token, dragon.slug, 7, 'merhaba');

    expect(result).toEqual({ ok: false, errors: [sentence] });
  },
);

// 2.2: cevapların gösterimi

test('[add-comment-replies#2.2] replies follow their parent from oldest to newest', async () => {
  withArticle([
    comment(1, 'ilk', 'anna'),
    comment(2, 'ikinci', 'anna'),
    comment(3, 'cevap1', 'jake', 1),
    comment(4, 'ikinciye cevap', 'jake', 2),
    comment(5, 'cevap2', 'anna', 1),
  ]);

  await openArticle();

  await showsThread(['ikinci', '↳ ikinciye cevap', 'ilk', '↳ cevap1', '↳ cevap2']);
});

test('[add-comment-replies#2.2] a reply whose parent is not listed is shown at the top level by its date', async () => {
  withArticle([
    comment(1, 'eski', 'anna'),
    comment(3, 'sahipsiz cevap', 'jake', 2),
    comment(4, 'yeni', 'anna'),
    comment(5, 'eskiye cevap', 'jake', 1),
  ]);

  await openArticle();

  await showsThread(['yeni', 'sahipsiz cevap', 'eski', '↳ eskiye cevap']);
});

// 2.3: Cevapla düğmesi, form ve hatalar

test('[add-comment-replies#2.3] a signed in user gets the reply button only on top level comments', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'annanın yorumu', 'anna'),
    comment(2, 'jake yorumu', 'jake'),
    comment(3, 'cevap', 'jake', 1),
  ]);

  await openArticle();

  await waitFor(() => expect(replyButton('jake yorumu')).not.toBeNull());
  expect(replyButton('annanın yorumu')).not.toBeNull();
  expect(cardOf('cevap').classList.contains('comment-reply')).toBe(true);
  expect(replyButton('cevap')).toBeNull();
  expect(replyForm()).toBeNull();
});

test('[add-comment-replies#2.3] a visitor sees the replies without a reply button', async () => {
  withArticle([comment(1, 'ilk', 'anna'), comment(2, 'cevap', 'jake', 1)]);

  await openArticle();

  await showsThread(['ilk', '↳ cevap']);
  await waitFor(() =>
    expect(document.querySelector('.article-page p a[href="/login"]')).not.toBeNull(),
  );
  expect(replyButtons()).toHaveLength(0);
});

test('[add-comment-replies#2.3] a closed article shows the replies without a reply button', async () => {
  signedIn(anna);
  withArticle([comment(1, 'ilk', 'anna'), comment(2, 'cevap', 'jake', 1)], { closed: true });

  await openArticle();

  await showsThread(['ilk', '↳ cevap']);
  // Oturumun yüklendiğini kendi yorumundaki Düzenle düğmesinden anlarız.
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Düzenle' })).not.toBeNull());
  expect(replyButtons()).toHaveLength(0);
});

test('[add-comment-replies#2.3] the reply button opens a form without the card class', async () => {
  signedIn(anna);
  withArticle([comment(1, 'ilk', 'jake')]);
  await openArticle();

  await pressReply('ilk');

  await waitFor(() => expect(replyField()).not.toBeNull());
  expect(replyForm()!.classList.contains('card')).toBe(false);
  expect(formButton('Cevabı Gönder')).toBeTruthy();
  expect(formButton('Vazgeç')).toBeTruthy();
});

test('[add-comment-replies#2.3] a sent reply appears after the older replies and the form closes', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'ilk', 'jake'),
    comment(2, 'ikinci', 'jake'),
    comment(3, 'eski cevap', 'jake', 1),
  ]);
  await openArticle();

  await pressReply('ilk');
  send('bence de');

  await showsThread(['ikinci', 'ilk', '↳ eski cevap', '↳ bence de']);
  await waitFor(() => expect(replyForm()).toBeNull());
  const sent = callsTo(`POST ${repliesPath(1)}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(JSON.parse(sent[0].body)).toEqual({ comment: { body: 'bence de' } });
  expect(callsTo(`POST ${commentsPath}`)).toHaveLength(0);
});

test('[add-comment-replies#2.3] an empty reply lists the error and cancel closes the form', async () => {
  signedIn(anna);
  withArticle([comment(1, 'ilk', 'jake')]);
  await openArticle();
  await pressReply('ilk');

  fireEvent.click(formButton('Cevabı Gönder'));

  await waitFor(() => expect(errorMessages()).toEqual(['Metin boş bırakılamaz']));
  expect(replyForm()).not.toBeNull();

  fireEvent.click(formButton('Vazgeç'));

  await waitFor(() => expect(replyForm()).toBeNull());
  expect(thread()).toEqual(['ilk']);
});

test.each([
  [{ comments: ['blocked'] }, 'Bu makaleye yorum yapamazsınız'],
  [{ comments: ['closed'] }, 'Yorumlar kapalı'],
])(
  '[add-comment-replies#2.3] a reply rejected with %j shows the error and keeps the text',
  async (errors, sentence) => {
    signedIn(anna);
    withArticle([comment(1, 'ilk', 'jake')]);
    on(`POST ${repliesPath(1)}`, () => json(403, { errors }));
    await openArticle();
    await pressReply('ilk');

    send('merhaba');

    await waitFor(() => expect(errorMessages()).toEqual([sentence]));
    expect(replyField()?.value).toBe('merhaba');
    expect(thread()).toEqual(['ilk']);
  },
);

// 2.4: koyu tema. jsdom görünen renkleri hesaplayamaz; kontrast acceptance test'lerindedir.
// Burada cevap ve form stillerinin tema değişkenleri dışında sabit renk bırakmadığı doğrulanır.

// Her bildirimi, içinde bulunduğu selector zinciriyle birlikte döner (iç içe CSS dahil).
function declarations(css: string) {
  const found: { selectors: string; property: string; value: string }[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === ';' || char === '}') {
      const colon = buffer.indexOf(':');
      if (colon > 0) {
        found.push({
          selectors: stack.join(' '),
          property: buffer.slice(0, colon).trim(),
          value: buffer.slice(colon + 1).trim(),
        });
      }
      buffer = '';
      if (char === '}') stack.pop();
    } else {
      buffer += char;
    }
  }
  return found;
}

test('[add-comment-replies#2.4] the reply card and form use the theme colors in the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  signedIn(anna);
  withArticle([comment(1, 'ilk', 'jake'), comment(2, 'cevap', 'jake', 1)]);
  await openArticle();
  await pressReply('ilk');
  await waitFor(() => expect(replyField()).not.toBeNull());

  // Cevap kartı mevcut koyu kart kurallarını alır.
  expect(cardOf('cevap').matches('.card.comment-reply')).toBe(true);
  expect(cardOf('cevap').querySelector('.card-footer')).not.toBeNull();

  const reply = declarations(readFileSync('public/styles.css', 'utf8')).filter(({ selectors }) =>
    /\.(comment-reply|reply-form)\b/.test(selectors),
  );
  const themed = (value: string) =>
    /var\(|^(inherit|initial|unset|revert|transparent|currentcolor|none|0)\b/i.test(value);
  const painting = /^(color|background(-color)?|border(-(top|right|bottom|left))?(-color)?)$/;

  // Alan, mevcut `.form-control` kuralıyla ya da kendi tema renkli zeminiyle koyu olur.
  expect(
    replyField()!.classList.contains('form-control') ||
      reply.some(
        ({ property, value }) => /^background(-color)?$/.test(property) && value.includes('var('),
      ),
  ).toBe(true);
  // Sabit renk yalnızca aynı özelliği koyu temada tema rengiyle ezen bir kural varsa kalabilir.
  const fixed = reply.filter(
    ({ property, value }) =>
      painting.test(property) &&
      !themed(value) &&
      !reply.some(
        (other) =>
          /data-theme\s*=\s*['"]?dark/.test(other.selectors) &&
          other.property === property &&
          themed(other.value),
      ),
  );
  expect(fixed).toEqual([]);
});

// 2.5: `reply` bildirimi

test('[add-comment-replies#2.5] a reply notification has its sentence and opens the article', async () => {
  // Uygulamanın `Notification` tipi `reply` türünü kabul etmelidir (typecheck).
  const reply: ApiNotification = {
    id: 1,
    type: 'reply',
    actor: { username: 'anna', image: null },
    article: { slug: dragon.slug, title: dragon.title },
    createdAt: '2026-12-25T11:00:00.000Z',
    read: false,
  };
  signedIn();
  on('GET /api/notifications', () =>
    json(200, { notifications: [reply], notificationsCount: 1, unreadCount: 1 }),
  );
  on('POST /api/notifications/read', () => json(200, { unreadCount: 0 }));
  await openApp('/notifications');
  await waitFor(() => expect(document.querySelector('.notification-item a')).not.toBeNull());

  const link = document.querySelector('.notification-item a')!;
  expect(link.textContent?.trim()).toBe(
    `anna, ${dragon.title} makalesinde yorumunuza cevap verdi`,
  );
  expect(link.getAttribute('href')).toBe(`/article/${dragon.slug}`);
  fireEvent.click(link);

  await waitFor(() =>
    expect(screen.getByTestId('location').textContent).toBe(`/article/${dragon.slug}`),
  );
});

// 2.6: silme sonrası görünüm

const trash = (body: string) => cardOf(body).querySelector('.card-footer .ion-trash-a');

test('[add-comment-replies#2.6] deleting the parent keeps its reply as a top level comment', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'silinecek', 'anna'),
    comment(2, 'kalan cevap', 'jake', 1),
    comment(3, 'yeni', 'jake'),
  ]);
  await openArticle();
  await showsThread(['yeni', 'silinecek', '↳ kalan cevap']);
  await waitFor(() => expect(trash('silinecek')).not.toBeNull());

  fireEvent.click(trash('silinecek')!);

  await showsThread(['yeni', 'kalan cevap']);
});

test('[add-comment-replies#2.6] deleting a reply removes only that reply', async () => {
  signedIn(anna);
  withArticle([
    comment(1, 'ilk', 'jake'),
    comment(2, 'silinecek cevap', 'anna', 1),
    comment(3, 'kalan cevap', 'jake', 1),
  ]);
  await openArticle();
  await showsThread(['ilk', '↳ silinecek cevap', '↳ kalan cevap']);
  await waitFor(() => expect(trash('silinecek cevap')).not.toBeNull());

  fireEvent.click(trash('silinecek cevap')!);

  await showsThread(['ilk', '↳ kalan cevap']);
});
