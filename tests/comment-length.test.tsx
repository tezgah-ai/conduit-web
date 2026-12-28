// limit-comment-length unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. jsdom'da yerleşim olmadığı için "görünüm alanına getirme",
// kaydırma çağrıları ya da odak üzerinden gözlenir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type ApiCall = { method: string; path: string; body: string };

type Handler = (call: ApiCall) => Response;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const author = { username: 'jake', bio: null, image: null, following: false };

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
  author,
};

const existing = {
  id: 7,
  body: 'kısa',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  likesCount: 0,
  liked: false,
  author,
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;

const longText = 'a'.repeat(5001);
const tooLong = 'Metin en fazla 5000 karakter olabilir';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const rejected = () =>
  json(422, { errors: { body: ['is too long (maximum is 5000 characters)'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let scrolled: Element[];
let windowScroll: ReturnType<typeof vi.fn>;

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user': () => json(200, { user: jake }),
    [`GET ${articlePath}`]: () => json(200, { article: dragon }),
    [`GET ${commentsPath}`]: () => json(200, { comments: [existing] }),
    [`POST ${commentsPath}`]: rejected,
    [`POST ${commentsPath}/7/replies`]: rejected,
    [`PUT ${commentsPath}/7`]: rejected,
  };
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  windowScroll = vi.fn();
  for (const name of ['scrollTo', 'scroll', 'scrollBy']) vi.stubGlobal(name, windowScroll);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${dragon.slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Yorum Gönder' });
  await screen.findByRole('button', { name: 'Düzenle' });
}

const card = () => document.querySelector<HTMLElement>('.card:not(.comment-form)')!;

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const forms = [
  {
    form: 'comment',
    route: `POST ${commentsPath}`,
    open: () => {},
    field: () => screen.getByPlaceholderText<HTMLTextAreaElement>('Yorum yazın...'),
    submit: 'Yorum Gönder',
  },
  {
    form: 'reply',
    route: `POST ${commentsPath}/7/replies`,
    open: () => fireEvent.click(within(card()).getByRole('button', { name: 'Cevapla' })),
    field: () => screen.getByPlaceholderText<HTMLTextAreaElement>('Cevap yazın...'),
    submit: 'Cevabı Gönder',
  },
  {
    form: 'edit',
    route: `PUT ${commentsPath}/7`,
    open: () => fireEvent.click(within(card()).getByRole('button', { name: 'Düzenle' })),
    field: () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Yorumu düzenle' }),
    submit: 'Kaydet',
  },
];

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// Sayfa açılışındaki kaydırmalar ve eski odak sayılmaz.
function forgetScrolling() {
  (document.activeElement as HTMLElement | null)?.blur();
  scrolled.length = 0;
  windowScroll.mockClear();
}

function errorListRevealed() {
  const list = document.querySelector('ul.error-messages');
  if (!list) return false;
  return (
    scrolled.some((element) => element.contains(list) || list.contains(element)) ||
    windowScroll.mock.calls.length > 0 ||
    list.contains(document.activeElement) ||
    document.activeElement?.firstElementChild === list
  );
}

test.each(forms)(
  '[limit-comment-length#2.1] a too long $form brings the error list into view',
  async ({ open, field, submit }) => {
    await openArticle();
    open();
    fireEvent.change(field(), { target: { value: longText } });
    forgetScrolling();

    press(submit);

    await waitFor(() => expect(errorMessages()).toEqual([tooLong]));
    await waitFor(() => expect(errorListRevealed()).toBe(true));
  },
);

test.each(forms)(
  '[limit-comment-length#2.1] the same error of a $form is brought into view again',
  async ({ route, open, field, submit }) => {
    await openArticle();
    open();
    fireEvent.change(field(), { target: { value: longText } });
    forgetScrolling();
    press(submit);
    await waitFor(() => expect(errorListRevealed()).toBe(true));
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: submit }).disabled).toBe(false),
    );
    forgetScrolling();

    press(submit);

    await waitFor(() => expect(callsTo(route)).toHaveLength(2));
    await waitFor(() => expect(errorMessages()).toEqual([tooLong]));
    await waitFor(() => expect(errorListRevealed()).toBe(true));
  },
);

test.each(forms)(
  '[limit-comment-length#2.2] a rejected $form keeps the whole text and shows the Turkish message',
  async ({ route, open, field, submit }) => {
    await openArticle();
    open();
    // `maxlength` yapıştırılan metni sessizce keserdi.
    expect(field().getAttribute('maxlength')).toBeNull();
    fireEvent.change(field(), { target: { value: longText } });

    press(submit);

    await waitFor(() => expect(errorMessages()).toEqual([tooLong]));
    expect(field().value).toBe(longText);
    expect(JSON.parse(callsTo(route)[0].body)).toEqual({ comment: { body: longText } });
  },
);
