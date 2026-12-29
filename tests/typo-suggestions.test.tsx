// add-typo-suggestions unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage ve
// public/styles.css üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Notification as ApiNotification } from '../src/api';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type Suggestion = {
  id: number;
  original: string;
  correction: string;
  status: 'pending' | 'fixed' | 'declined';
  createdAt: string;
  sender: { username: string; image: string | null };
};

type ApiCall = { method: string; path: string; headers: Headers; body: any };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const userNamed = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

// Makalenin yazarı jake'tir; okuyucu ali'dir.
const jake = userNamed('jake');
const ali = userNamed('ali');

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'Herkez geldi. Yanlız kimse kalmadı.',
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
  series: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const suggestion = (
  id: number,
  username: string,
  original: string,
  correction: string,
  status: Suggestion['status'] = 'pending',
): Suggestion => ({
  id,
  original,
  correction,
  status,
  createdAt: new Date(Date.UTC(2026, 11, 26, 10, 0, id)).toISOString(),
  sender: { username, image: null },
});

const articlePath = `/api/articles/${dragon.slug}`;
const suggestionsPath = `${articlePath}/suggestions`;

const SEND = 'Yazım Hatası Bildir';
const SENT = 'Öneriniz yazara gönderildi';
const REQUEST_FAILED = 'İstek tamamlanamadı';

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

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [] }));
  withSuggestions([]);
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

function signedIn(user = ali) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: listeyi yalnızca yazara verir, gönderilen öneriyi ve cevabı saklar.
function withSuggestions(initial: Suggestion[]) {
  let current = [...initial];
  on(`GET ${suggestionsPath}`, ({ headers }) => {
    const authorization = headers.get('Authorization');
    if (!authorization) return json(401, { errors: { token: ['is missing'] } });
    if (authorization !== `Token ${jake.token}`) {
      return json(403, { errors: { suggestion: ['forbidden'] } });
    }
    return json(200, { suggestions: current, suggestionsCount: current.length });
  });
  on(`POST ${suggestionsPath}`, ({ body }) => {
    const errors: Record<string, string[]> = {};
    for (const field of ['original', 'correction']) {
      if (!body?.suggestion?.[field]?.trim()) errors[field] = ["can't be blank"];
    }
    if (Object.keys(errors).length > 0) return json(422, { errors });
    const created = suggestion(
      100,
      ali.username,
      body.suggestion.original.trim(),
      body.suggestion.correction.trim(),
    );
    current = [created, ...current];
    return json(201, { suggestion: created });
  });
  for (const { id } of initial) {
    on(`PUT ${suggestionsPath}/${id}`, ({ body }) => {
      const status = body?.suggestion?.status;
      current = current.map((item) => (item.id === id ? { ...item, status } : item));
      return json(200, { suggestion: current.find((item) => item.id === id) });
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
  await waitFor(() => {
    expect(document.querySelector('.article-page h1')?.textContent).toBe(dragon.title);
    expect(document.querySelector('footer')?.textContent).toContain('API 0.1.0');
  });
}

// Bekleyen sahte cevapların ekrana yansıması için; "öğe yok" kontrollerinden önce kullanılır.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const textOf = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();

const sendButton = () => screen.queryByRole<HTMLButtonElement>('button', { name: SEND });

async function findSendButton() {
  await waitFor(() => expect(sendButton()).not.toBeNull());
  return sendButton()!;
}

const field = (name: 'original' | 'correction') =>
  document.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`);

async function openForm() {
  fireEvent.click(await findSendButton());
  await waitFor(() => expect(field('original')).not.toBeNull());
  return field('original')!.closest('form')!;
}

function fill(original: string, correction: string) {
  fireEvent.change(field('original')!, { target: { value: original } });
  fireEvent.change(field('correction')!, { target: { value: correction } });
}

const submit = (form: HTMLElement) =>
  fireEvent.click(within(form).getByRole('button', { name: 'Gönder' }));

const formErrors = () =>
  Array.from(
    field('original')?.closest('form')?.querySelectorAll('.error-messages li') ?? [],
    textOf,
  );

const pageErrors = () => Array.from(document.querySelectorAll('.error-messages li'), textOf);

const section = () => document.querySelector<HTMLElement>('.typo-suggestions');

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.typo-suggestion'));

async function findItems(count: number) {
  await waitFor(() => expect(items()).toHaveLength(count));
  return items();
}

const buttonIn = (element: HTMLElement, name: string) =>
  within(element).queryByRole<HTMLButtonElement>('button', { name });

const isAfterBody = (element: Element) =>
  Boolean(
    document.querySelector('.article-content')!.compareDocumentPosition(element) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  );

// --- 2.1: okuyucunun formu ---

test('[add-typo-suggestions#2.1] a signed in reader gets the button below the body', async () => {
  signedIn();
  await openArticle();

  const button = await findSendButton();

  expect(isAfterBody(button)).toBe(true);
  expect(field('original')).toBeNull();
  expect(field('correction')).toBeNull();
});

test('[add-typo-suggestions#2.1] the button opens a form with the two labelled fields', async () => {
  signedIn();
  await openArticle();

  const form = await openForm();

  const nameOf = (element: HTMLTextAreaElement) =>
    [
      ...Array.from(element.labels ?? [], textOf),
      element.getAttribute('aria-label'),
      element.getAttribute('placeholder'),
    ].join(' ');
  expect(nameOf(field('original')!)).toContain('Hatalı cümle');
  expect(nameOf(field('correction')!)).toContain('Doğrusu');
  expect(form.contains(field('correction'))).toBe(true);
  expect(within(form).queryByRole('button', { name: 'Gönder' })).not.toBeNull();
});

test('[add-typo-suggestions#2.1] sending posts the texts, closes the form and confirms', async () => {
  signedIn();
  await openArticle();
  const form = await openForm();

  fill('Herkez geldi.', 'Herkes geldi.');
  submit(form);

  await waitFor(() => expect(document.body.textContent).toContain(SENT));
  expect(field('original')).toBeNull();
  expect(field('correction')).toBeNull();
  const sent = callsTo(`POST ${suggestionsPath}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${ali.token}`);
  expect(sent[0].headers.get('Content-Type')).toBe('application/json');
  expect(sent[0].body).toEqual({
    suggestion: { original: 'Herkez geldi.', correction: 'Herkes geldi.' },
  });
});

test('[add-typo-suggestions#2.1] the author and a visitor get no button', async () => {
  signedIn();
  await openArticle();
  await findSendButton();

  cleanup();
  signedIn(jake);
  await openArticle();
  await screen.findByRole('link', { name: 'Makaleyi Düzenle' });
  await settle();
  expect(sendButton()).toBeNull();

  cleanup();
  localStorage.clear();
  await openArticle();
  await screen.findByRole('button', { name: 'Takip et: jake' });
  await settle();
  expect(sendButton()).toBeNull();
});

test('[add-typo-suggestions#2.1] an empty form lists both blank errors', async () => {
  signedIn();
  await openArticle();
  const form = await openForm();

  submit(form);

  await waitFor(() =>
    expect(formErrors()).toEqual([
      'Hatalı cümle boş bırakılamaz',
      'Doğrusu boş bırakılamaz',
    ]),
  );
  expect(document.body.textContent).not.toContain(SENT);
});

test.each([
  [403, 'suggestion', 'blocked', 'Bu yazara öneri gönderemezsiniz'],
  [
    422,
    'original',
    'is too long (maximum is 1000 characters)',
    'Hatalı cümle en fazla 1000 karakter olabilir',
  ],
  [422, 'correction', 'is invalid', 'Doğrusu geçersiz'],
])(
  '[add-typo-suggestions#2.1] a %i response for %s "%s" is shown in Turkish and keeps the texts',
  async (status, name, message, sentence) => {
    signedIn();
    on(`POST ${suggestionsPath}`, () => json(status, { errors: { [name]: [message] } }));
    await openArticle();
    const form = await openForm();

    fill('Herkez geldi.', 'Herkes geldi.');
    submit(form);

    await waitFor(() => expect(formErrors()).toEqual([sentence]));
    expect(field('original')!.value).toBe('Herkez geldi.');
    expect(field('correction')!.value).toBe('Herkes geldi.');
    expect(document.body.textContent).not.toContain(SENT);
  },
);

// Bu iki hatanın cümlesi spec'te yazmaz: yalnızca kendine özgü, Türkçe bir cümle beklenir.
test.each([
  ['suggestion', 'already exists'],
  ['correction', 'is the same as original'],
])(
  '[add-typo-suggestions#2.1] "%s %s" gets its own Turkish sentence',
  async (name, message) => {
    signedIn();
    on(`POST ${suggestionsPath}`, () => json(422, { errors: { [name]: [message] } }));
    await openArticle();
    const form = await openForm();

    fill('Herkes', 'Herkes');
    submit(form);

    await waitFor(() => expect(formErrors()).toHaveLength(1));
    expect(formErrors()[0]).not.toBe(REQUEST_FAILED);
    expect(formErrors()[0]).not.toContain(message);
    expect(formErrors()[0]).not.toContain('yorum');
  },
);

test('[add-typo-suggestions#2.1] a network failure shows the request error and keeps the texts', async () => {
  signedIn();
  on(`POST ${suggestionsPath}`, () => {
    throw new TypeError('network');
  });
  await openArticle();
  const form = await openForm();

  fill('Herkez geldi.', 'Herkes geldi.');
  submit(form);

  await waitFor(() => expect(formErrors()).toEqual([REQUEST_FAILED]));
  expect(field('original')!.value).toBe('Herkez geldi.');
  expect(field('correction')!.value).toBe('Herkes geldi.');
});

// --- 2.2: yazarın bölümü ---

const two = () => [
  suggestion(2, 'ayse', 'Yanlız kimse', 'Yalnız kimse'),
  suggestion(1, 'ali', 'Herkez geldi.', 'Herkes geldi.'),
];

test('[add-typo-suggestions#2.2] the author sees the suggestions below the body in API order', async () => {
  signedIn(jake);
  withSuggestions(two());
  await openArticle();

  const [first, second] = await findItems(2);

  expect(textOf(section()!)).toContain('Yazım önerileri');
  expect(isAfterBody(section()!)).toBe(true);
  expect(section()!.contains(first) && section()!.contains(second)).toBe(true);
  for (const text of ['ayse', 'Yanlız kimse', 'Yalnız kimse']) {
    expect(textOf(first)).toContain(text);
  }
  for (const text of ['ali', 'Herkez geldi.', 'Herkes geldi.']) {
    expect(textOf(second)).toContain(text);
  }
  for (const item of [first, second]) {
    expect(buttonIn(item, 'Düzelttim')).not.toBeNull();
    expect(buttonIn(item, 'Gerek yok')).not.toBeNull();
    expect(textOf(item)).not.toContain('Cevabınız');
  }
  expect(callsTo(`GET ${suggestionsPath}`)[0].headers.get('Authorization')).toBe(
    `Token ${jake.token}`,
  );
});

test.each([
  ['Düzelttim', 'fixed'],
  ['Gerek yok', 'declined'],
])(
  '[add-typo-suggestions#2.2] "%s" sends %s and shows the answer without reloading',
  async (label, status) => {
    signedIn(jake);
    withSuggestions(two());
    await openArticle();
    const [, second] = await findItems(2);

    fireEvent.click(buttonIn(second, label)!);

    await waitFor(() => expect(textOf(items()[1])).toContain(`Cevabınız: ${label}`));
    expect(buttonIn(items()[1], 'Düzelttim')).toBeNull();
    expect(buttonIn(items()[1], 'Gerek yok')).toBeNull();
    expect(buttonIn(items()[0], 'Düzelttim')).not.toBeNull();
    expect(textOf(items()[0])).not.toContain('Cevabınız');
    const sent = callsTo(`PUT ${suggestionsPath}/1`);
    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
    expect(sent[0].headers.get('Content-Type')).toBe('application/json');
    expect(sent[0].body).toEqual({ suggestion: { status } });
    expect(callsTo(`GET ${articlePath}`)).toHaveLength(1);
  },
);

test('[add-typo-suggestions#2.2] answered suggestions show the answer instead of the buttons', async () => {
  signedIn(jake);
  withSuggestions([
    suggestion(2, 'ayse', 'Yanlız', 'Yalnız', 'declined'),
    suggestion(1, 'ali', 'Herkez', 'Herkes', 'fixed'),
  ]);
  await openArticle();

  const [first, second] = await findItems(2);

  expect(textOf(first)).toContain('Cevabınız: Gerek yok');
  expect(textOf(second)).toContain('Cevabınız: Düzelttim');
  for (const item of [first, second]) {
    expect(buttonIn(item, 'Düzelttim')).toBeNull();
    expect(buttonIn(item, 'Gerek yok')).toBeNull();
  }
});

test.each([
  [
    'an already answered suggestion',
    () => json(422, { errors: { suggestion: ['already answered'] } }),
    'Bu öneri zaten cevaplanmış',
  ],
  ['a server error', () => new Response('Internal Server Error', { status: 500 }), REQUEST_FAILED],
  [
    'a network failure',
    (): Response => {
      throw new TypeError('network');
    },
    REQUEST_FAILED,
  ],
])('[add-typo-suggestions#2.2] answering with %s shows an error', async (_, failure, sentence) => {
  signedIn(jake);
  withSuggestions(two());
  on(`PUT ${suggestionsPath}/1`, failure);
  await openArticle();
  const [, second] = await findItems(2);

  fireEvent.click(buttonIn(second, 'Düzelttim')!);

  await waitFor(() => expect(pageErrors()).toContain(sentence));
  expect(document.body.textContent).not.toContain('Cevabınız: Düzelttim');
});

test('[add-typo-suggestions#2.2] the section is absent without suggestions', async () => {
  signedIn(jake);
  withSuggestions(two());
  await openArticle();
  await findItems(2);

  cleanup();
  calls = [];
  withSuggestions([]);
  await openArticle();
  await screen.findByRole('link', { name: 'Makaleyi Düzenle' });
  await settle();

  expect(section()).toBeNull();
});

test('[add-typo-suggestions#2.2] a reader and a visitor do not see the section', async () => {
  withSuggestions(two());
  signedIn(jake);
  await openArticle();
  await findItems(2);

  cleanup();
  signedIn(ali);
  await openArticle();
  await findSendButton();
  await settle();
  expect(section()).toBeNull();

  cleanup();
  localStorage.clear();
  await openArticle();
  await screen.findByRole('button', { name: 'Takip et: jake' });
  await settle();
  expect(section()).toBeNull();
});

// --- 2.3: dar ekran, koyu tema, yazdırma ---

const LONG_ORIGINAL = 'a'.repeat(300);
const LONG_CORRECTION = 'b'.repeat(300);

// Kendi metin düğümü olan öğeler.
const textElements = (root: Element) =>
  [root, ...root.querySelectorAll('*')].filter((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
    ),
  );

// Öğe ve ataları 360 px ekrandan geniş bir sabit genişlik istemez.
function expectNarrow(element: Element) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of ['width', 'min-width']) {
      const value = styleOf(node, property, { width: 360 }) ?? '';
      const length = /^([\d.]+)(px|rem|em)$/.exec(value);
      const pixels = length ? Number(length[1]) * (length[2] === 'px' ? 1 : 16) : 0;
      expect(pixels, `${property}: ${node.tagName}.${node.className}`).toBeLessThanOrEqual(360);
    }
  }
}

test('[add-typo-suggestions#2.3] at 360 px long suggestion texts wrap', async () => {
  signedIn(jake);
  withSuggestions([suggestion(1, 'ali', LONG_ORIGINAL, LONG_CORRECTION)]);
  await openArticle();
  const [item] = await findItems(1);

  for (const text of [LONG_ORIGINAL, LONG_CORRECTION]) {
    const holders = textElements(item).filter((element) => element.textContent!.includes(text));
    expect(holders.length, text.slice(0, 1)).toBeGreaterThan(0);
    for (const element of holders) {
      const value = (property: string) => styleOf(element, property, { width: 360 }) ?? '';
      expect(
        /anywhere|break-word/.test(value('overflow-wrap')) ||
          /break-all|break-word/.test(value('word-break')),
        element.outerHTML,
      ).toBe(true);
      expect(value('white-space')).not.toMatch(/^(nowrap|pre)$/);
      expectNarrow(element);
    }
  }
});

test('[add-typo-suggestions#2.3] at 360 px the form has no wider fixed width', async () => {
  signedIn();
  await openArticle();
  const form = await openForm();

  for (const element of [
    field('original')!,
    field('correction')!,
    within(form).getByRole('button', { name: 'Gönder' }),
  ]) {
    expectNarrow(element);
  }
});

function expectReadable(elements: Element[]) {
  const styles = computedStyles();
  expect(elements.length).toBeGreaterThan(0);
  for (const element of elements) {
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      element.outerHTML,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

test('[add-typo-suggestions#2.3] the author section is readable in the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  signedIn(jake);
  withSuggestions([
    suggestion(2, 'ayse', 'Yanlız', 'Yalnız'),
    suggestion(1, 'ali', 'Herkez', 'Herkes', 'fixed'),
  ]);
  await openArticle();
  await findItems(2);

  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expectReadable(textElements(section()!));
});

test('[add-typo-suggestions#2.3] the form and its errors are readable in the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  signedIn();
  await openArticle();

  const button = await findSendButton();
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expectReadable(textElements(button));

  const form = await openForm();
  submit(form);
  await waitFor(() => expect(formErrors()).toHaveLength(2));

  expectReadable([...textElements(form), field('original')!, field('correction')!]);
});

// `display` atalardan birinde `none` ise öğe basılmaz.
function printed(element: Element) {
  const styles = computedStyles(794, 'print');
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (styles.value(node, 'display') === 'none') return false;
  }
  return styles.value(element, 'visibility') !== 'hidden';
}

test('[add-typo-suggestions#2.3] the author section is not printed', async () => {
  signedIn(jake);
  withSuggestions(two());
  await openArticle();
  await findItems(2);

  for (const element of [section()!, ...section()!.querySelectorAll('*')]) {
    expect(printed(element), element.outerHTML).toBe(false);
  }
});

test('[add-typo-suggestions#2.3] the button, form and confirmation are not printed', async () => {
  signedIn();
  await openArticle();
  expect(printed(await findSendButton())).toBe(false);

  const form = await openForm();
  for (const element of [form, ...form.querySelectorAll('*')]) {
    expect(printed(element), element.outerHTML).toBe(false);
  }

  fill('Herkez geldi.', 'Herkes geldi.');
  submit(form);
  await waitFor(() => expect(document.body.textContent).toContain(SENT));

  for (const element of textElements(document.body).filter((item) =>
    item.textContent!.includes(SENT),
  )) {
    expect(printed(element), element.outerHTML).toBe(false);
  }
});

// --- 2.4: bildirimler ---

const notification = (id: number, type: string, username: string, original?: string) => ({
  id,
  type,
  actor: { username, image: null },
  article: { slug: dragon.slug, title: dragon.title },
  createdAt: new Date(Date.UTC(2026, 11, 26, 10, 0, id)).toISOString(),
  read: false,
  ...(original === undefined ? {} : { suggestion: { original } }),
});

function withNotifications(notifications: unknown[]) {
  on('GET /api/notifications', () =>
    json(200, {
      notifications,
      notificationsCount: notifications.length,
      unreadCount: notifications.length,
    }),
  );
  on('POST /api/notifications/read', () => json(200, { unreadCount: 0 }));
}

const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.notification-item a'));

test('[add-typo-suggestions#2.4] a new suggestion is listed and links to the article', async () => {
  signedIn(jake);
  withNotifications([notification(1, 'suggestion', 'ali')]);
  await openApp('/notifications');
  await waitFor(() => expect(links()).toHaveLength(1));

  expect(textOf(links()[0])).toBe(`ali, ${dragon.title} makalesi için yazım önerisi gönderdi`);
  expect(links()[0].getAttribute('href')).toBe(`/article/${dragon.slug}`);

  fireEvent.click(links()[0]);

  await waitFor(() =>
    expect(screen.getByTestId('location').textContent).toBe(`/article/${dragon.slug}`),
  );
});

test('[add-typo-suggestions#2.4] both answers name the original text and link to the article', async () => {
  // Uygulamanın `Notification` tipi yeni türü ve `suggestion.original` alanını kabul etmelidir
  // (typecheck).
  const fixed: ApiNotification = {
    id: 1,
    type: 'suggestion_fixed',
    actor: { username: 'jake', image: null },
    article: { slug: dragon.slug, title: dragon.title },
    createdAt: new Date(Date.UTC(2026, 11, 26, 10, 0, 1)).toISOString(),
    read: false,
    suggestion: { original: 'Herkez' },
  };
  signedIn();
  withNotifications([notification(2, 'suggestion_declined', 'jake', 'Yanlız'), fixed]);
  await openApp('/notifications');
  await waitFor(() => expect(links()).toHaveLength(2));

  expect(links().map(textOf)).toEqual([
    `jake, ${dragon.title} makalesindeki "Yanlız" öneriniz için "Gerek yok" dedi`,
    `jake, ${dragon.title} makalesindeki "Herkez" öneriniz için "Düzelttim" dedi`,
  ]);
  for (const link of links()) {
    expect(link.getAttribute('href')).toBe(`/article/${dragon.slug}`);
  }
});
