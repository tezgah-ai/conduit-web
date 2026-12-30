// add-article-reactions unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type User = ReturnType<typeof userNamed>;

type Kind = 'funny' | 'thought' | 'surprised' | 'moved';

type ApiCall = { method: string; path: string; headers: Headers; body: unknown };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const userNamed = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

// Makalenin yazarı jake'tir; okuyucu anna'dır.
const jake = userNamed('jake');
const anna = userNamed('anna');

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
  series: null,
  contentWarning: null,
  sources: [],
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = {
  id: 1,
  body: 'İlk yorum metni',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  editedAt: null,
  hidden: false,
  parentId: null,
  likesCount: 0,
  liked: false,
  author: { username: 'bob', bio: null, image: null, following: false },
};

const articlePath = `/api/articles/${dragon.slug}`;
const reactionsPath = `${articlePath}/reactions`;

const KINDS: Kind[] = ['funny', 'thought', 'surprised', 'moved'];
const NAMES: Record<Kind, string> = {
  funny: 'Güldürdü',
  thought: 'Düşündürdü',
  surprised: 'Şaşırttı',
  moved: 'Duygulandırdı',
};

const BLOCKED = 'Engellediğiniz yazarın yazısına tepki veremezsiniz';
const FAILED = 'İstek tamamlanamadı';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let routes: Record<string, Handler>;
// username → tepki
let stored: Record<string, Kind>;
let currentPath: string;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const writes = () => calls.filter((call) => call.path === reactionsPath && call.method !== 'GET');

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
  stored = {};
  currentPath = '';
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

function signedIn(user: User = anna) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

const viewerOf = (call: ApiCall) =>
  [jake, anna].find((user) => call.headers.get('Authorization') === `Token ${user.token}`)
    ?.username;

// API'nin döndürdüğü `reactions` cevabı.
function reactionsView(viewer: string | undefined) {
  const given = Object.values(stored);
  const counts = Object.fromEntries(
    KINDS.map((kind) => [kind, given.filter((item) => item === kind).length]),
  );
  return { reactions: { counts, mine: (viewer && stored[viewer]) || null } };
}

// Sahte API: tepkileri saklar.
function withArticle(initial: Record<string, Kind> = {}, article: { draft?: boolean } = {}) {
  stored = { ...initial };
  on(`GET ${articlePath}`, () => json(200, { article: { ...dragon, ...article } }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [comment] }));
  if (article.draft) return;
  on(`GET ${reactionsPath}`, (call) => json(200, reactionsView(viewerOf(call))));
  on(`PUT ${reactionsPath}`, (call) => {
    const viewer = viewerOf(call)!;
    stored[viewer] = (call.body as { reaction: { type: Kind } }).reaction.type;
    return json(200, reactionsView(viewer));
  });
  on(`DELETE ${reactionsPath}`, (call) => {
    const viewer = viewerOf(call)!;
    delete stored[viewer];
    return json(200, reactionsView(viewer));
  });
}

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Where() {
    currentPath = useLocation().pathname;
    return null;
  }

  render(
    <MemoryRouter initialEntries={[`/article/${dragon.slug}`]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const area = () => document.querySelector<HTMLElement>('.article-reactions');

const areaText = () => area()?.textContent ?? '';

async function findArea() {
  await waitFor(() => expect(areaText()).toContain(NAMES.moved));
  return area()!;
}

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function findButton(name: string) {
  await waitFor(() => expect(button(name), name).not.toBeNull());
  return button(name)!;
}

const pressed = (name: string) => button(name)?.getAttribute('aria-pressed');

// Dört düğmenin adları ve `aria-pressed` değerleri, verilen sayılar ve seçimle aynı mı.
function expectButtons(counts: Partial<Record<Kind, number>>, mine: Kind | null) {
  for (const kind of KINDS) {
    const name = `${NAMES[kind]} (${counts[kind] ?? 0})`;
    expect(button(name), name).not.toBeNull();
    expect(pressed(name), name).toBe(String(kind === mine));
  }
}

function deferred(route: string) {
  let answer!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (answer = resolve));
  on(route, () => response);
  return answer;
}

// --- 2.1: alan, düğmeler ve istekler ---

test('[add-article-reactions#2.1] the area is below the text and above the comments', async () => {
  signedIn();
  withArticle();
  await openArticle();

  const reactions = await findArea();
  const content = document.querySelector('.article-content')!;
  const first = await screen.findByText(comment.body);

  expect(document.querySelectorAll('.article-reactions')).toHaveLength(1);
  expect(content.contains(reactions)).toBe(false);
  expect(
    content.compareDocumentPosition(reactions) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(reactions.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-article-reactions#2.1] four buttons show the counts and the own reaction', async () => {
  signedIn();
  withArticle({ anna: 'surprised', bob: 'surprised', carol: 'moved' });
  await openArticle();
  const reactions = await findArea();
  await findButton('Şaşırttı (2)');

  await waitFor(() => expect(pressed('Şaşırttı (2)')).toBe('true'));
  expectButtons({ surprised: 2, moved: 1 }, 'surprised');
  expect(within(reactions).getAllByRole('button')).toHaveLength(4);
  expect(writes()).toHaveLength(0);
});

test('[add-article-reactions#2.1] pressing a button sends PUT and updates without a reload', async () => {
  signedIn();
  withArticle();
  await openArticle();

  fireEvent.click(await findButton('Güldürdü (0)'));

  await waitFor(() => expect(pressed('Güldürdü (1)')).toBe('true'));
  expectButtons({ funny: 1 }, 'funny');
  expect(writes()).toHaveLength(1);
  expect(writes()[0].method).toBe('PUT');
  expect(writes()[0].body).toEqual({ reaction: { type: 'funny' } });
  expect(writes()[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(callsTo(`GET ${articlePath}`)).toHaveLength(1);
});

test.each(KINDS)('[add-article-reactions#2.1] the %s button sends its own type', async (kind) => {
  signedIn();
  withArticle();
  await openArticle();

  fireEvent.click(await findButton(`${NAMES[kind]} (0)`));

  await waitFor(() => expect(pressed(`${NAMES[kind]} (1)`)).toBe('true'));
  expect(writes().map((call) => [call.method, call.body])).toEqual([
    ['PUT', { reaction: { type: kind } }],
  ]);
});

test('[add-article-reactions#2.5] a reader changes the reaction and then removes it', async () => {
  signedIn();
  withArticle({ anna: 'funny' });
  await openArticle();
  await waitFor(() => expect(pressed('Güldürdü (1)')).toBe('true'));

  fireEvent.click(await findButton('Şaşırttı (0)'));

  await waitFor(() => expect(pressed('Şaşırttı (1)')).toBe('true'));
  expectButtons({ surprised: 1 }, 'surprised');

  fireEvent.click(button('Şaşırttı (1)')!);

  await waitFor(() => expect(pressed('Şaşırttı (0)')).toBe('false'));
  expectButtons({}, null);
  expect(writes().map((call) => call.method)).toEqual(['PUT', 'DELETE']);
  expect(writes()[0].body).toEqual({ reaction: { type: 'surprised' } });
  expect(writes()[1].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-reactions#2.5] the reaction is still selected after the page is opened again', async () => {
  signedIn();
  withArticle();
  await openArticle();
  fireEvent.click(await findButton('Düşündürdü (0)'));
  await waitFor(() => expect(pressed('Düşündürdü (1)')).toBe('true'));

  cleanup();
  await openArticle();

  await waitFor(() => expect(pressed('Düşündürdü (1)')).toBe('true'));
});

// --- 2.2: oturumsuz, yazar ve taslak ---

test('[add-article-reactions#2.2] a visitor is sent to /login without a write request', async () => {
  withArticle({ bob: 'moved' });
  await openArticle();

  fireEvent.click(await findButton('Duygulandırdı (1)'));

  await waitFor(() => expect(currentPath).toBe('/login'));
  expect(writes()).toHaveLength(0);
});

test('[add-article-reactions#2.2] the author sees names and counts without buttons', async () => {
  signedIn(jake);
  withArticle({ anna: 'funny', bob: 'moved', carol: 'moved' });
  await openArticle();
  await screen.findByRole('link', { name: 'Makaleyi Düzenle' });
  const reactions = await findArea();

  // Sayı, ait olduğu adın hemen yanındadır.
  const expected: Record<Kind, number> = { funny: 1, thought: 0, surprised: 0, moved: 2 };
  for (const kind of KINDS) {
    expect(reactions.textContent).toMatch(
      new RegExp(`${NAMES[kind]}[^\\p{L}\\p{N}]*${expected[kind]}(?!\\d)`, 'u'),
    );
  }
  expect(within(reactions).queryAllByRole('button')).toHaveLength(0);
});

test('[add-article-reactions#2.2] a draft has no reaction area', async () => {
  signedIn(jake);
  withArticle({}, { draft: true });
  await openArticle();
  await screen.findByRole('link', { name: 'Makaleyi Düzenle' });
  await tick();

  expect(area()).toBeNull();
});

// --- 2.3: süren istek, hatalar ve okunamayan tepkiler ---

test.each([
  ['PUT', {}, 'Güldürdü (0)', { anna: 'funny' }, 'Güldürdü (1)', 'true'],
  ['DELETE', { anna: 'funny' }, 'Güldürdü (1)', {}, 'Güldürdü (0)', 'false'],
] as const)(
  '[add-article-reactions#2.3] no second request is sent while %s is pending',
  async (method, initial, name, after, nextName, nextPressed) => {
    signedIn();
    withArticle(initial);
    const answer = deferred(`${method} ${reactionsPath}`);
    await openArticle();
    const first = await findButton(name);
    await waitFor(() => expect(pressed(name)).toBe(String(method === 'DELETE')));

    fireEvent.click(first);
    await waitFor(() => expect(writes()).toHaveLength(1));
    await tick();
    for (const item of within(area()!).getAllByRole('button')) fireEvent.click(item);
    await tick();

    expect(writes()).toHaveLength(1);

    stored = { ...after };
    answer(json(200, reactionsView('anna')));
    await waitFor(() => expect(pressed(nextName)).toBe(nextPressed));

    // Cevap gelince düğmeler yeniden çalışır.
    fireEvent.click(button('Şaşırttı (0)')!);
    await waitFor(() => expect(writes()).toHaveLength(2));
  },
);

async function expectAreaError(message: string) {
  await waitFor(() => {
    const list = area()?.querySelector('.error-messages');
    expect(list?.textContent ?? '').toContain(message);
  });
}

test('[add-article-reactions#2.3] a blocked reaction shows its message and changes nothing', async () => {
  signedIn();
  withArticle({ bob: 'funny' });
  on(`PUT ${reactionsPath}`, () => json(403, { errors: { reaction: ['blocked'] } }));
  await openArticle();

  fireEvent.click(await findButton('Güldürdü (1)'));

  await expectAreaError(BLOCKED);
  expectButtons({ funny: 1 }, null);
  expect(areaText()).not.toContain(FAILED);
});

test.each([
  ['a server error', () => new Response('Internal Server Error', { status: 500 })],
  ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['a rejected type', () => json(422, { errors: { type: ['is invalid'] } })],
  ['a missing article', () => json(404, { errors: { article: ['not found'] } })],
])('[add-article-reactions#2.3] %s on PUT shows the general message', async (_, fail) => {
  signedIn();
  withArticle({ anna: 'funny' });
  on(`PUT ${reactionsPath}`, fail);
  await openArticle();
  await waitFor(() => expect(pressed('Güldürdü (1)')).toBe('true'));

  fireEvent.click(await findButton('Düşündürdü (0)'));

  await expectAreaError(FAILED);
  expectButtons({ funny: 1 }, 'funny');
});

test('[add-article-reactions#2.3] a failed DELETE keeps the selection', async () => {
  signedIn();
  withArticle({ anna: 'moved' });
  on(`DELETE ${reactionsPath}`, () => new Response('Internal Server Error', { status: 500 }));
  await openArticle();
  await waitFor(() => expect(pressed('Duygulandırdı (1)')).toBe('true'));

  fireEvent.click(button('Duygulandırdı (1)')!);

  await expectAreaError(FAILED);
  expectButtons({ moved: 1 }, 'moved');
});

test.each([
  ['a server error', () => new Response('Internal Server Error', { status: 500 })],
  ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
])('[add-article-reactions#2.3] %s while reading hides the area', async (_, fail) => {
  signedIn();
  withArticle();
  on(`GET ${reactionsPath}`, fail);
  await openArticle();

  await waitFor(() => expect(callsTo(`GET ${reactionsPath}`).length).toBeGreaterThan(0));
  await tick();

  expect(area()).toBeNull();
  expect(document.body.textContent).toContain(dragon.body);
  await screen.findByText(comment.body);
});

// --- 2.4: yazdırma, koyu tema, kâğıt zemin ve telefon genişliği ---

test('[add-article-reactions#2.4] the area is not printed', async () => {
  withArticle({ bob: 'funny' });
  await openArticle();
  const reactions = await findArea();

  expect(computedStyles(794, 'screen').displayed(reactions)).toBe(true);
  expect(computedStyles(794, 'print').displayed(reactions)).toBe(false);
});

// Alanda kendi metni olan öğeler.
const textElements = () =>
  Array.from(area()!.querySelectorAll('*')).filter((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
    ),
  );

function expectReadable() {
  const styles = computedStyles();
  const elements = textElements();
  expect(elements.length).toBeGreaterThan(0);
  for (const element of elements) {
    expect(
      contrast(styles.color(element), styles.visibleBackground(element)),
      element.outerHTML,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

test.each([
  ['dark theme', 'theme', 'dark', anna],
  ['dark theme for the author', 'theme', 'dark', jake],
  ['paper background', 'paper', 'on', anna],
])('[add-article-reactions#2.4] the area is readable with the %s', async (_, key, value, user) => {
  localStorage.setItem('theme', 'light');
  localStorage.setItem(key, value);
  signedIn(user);
  withArticle({ anna: 'funny' });
  await openArticle();
  await findArea();
  if (user === anna) await waitFor(() => expect(pressed('Güldürdü (1)')).toBe('true'));
  else await screen.findByRole('link', { name: 'Makaleyi Düzenle' });
  expect(document.documentElement.getAttribute(`data-${key}`)).toBe(value);

  expectReadable();
});

test('[add-article-reactions#2.4] the buttons can wrap on a 360 px screen', async () => {
  signedIn();
  withArticle();
  await openArticle();
  await findButton('Güldürdü (0)');
  const reactions = area()!;
  const style = (element: Element, property: string) =>
    styleOf(element, property, { width: 360 }) ?? '';
  const buttons = within(reactions).getAllByRole('button');

  for (const element of [reactions, ...reactions.querySelectorAll('*')]) {
    // Birden çok düğmeyi yan yana dizen flex kutusu satır kırabilmelidir.
    const holders = Array.from(element.children).filter((child) =>
      buttons.some((item) => child.contains(item)),
    );
    if (holders.length > 1 && /flex/.test(style(element, 'display'))) {
      const wraps =
        /column/.test(`${style(element, 'flex-direction')} ${style(element, 'flex-flow')}`) ||
        /^wrap|\swrap/.test(`${style(element, 'flex-wrap')} ${style(element, 'flex-flow')}`);
      expect(wraps, element.outerHTML).toBe(true);
    }
    // Hiçbir öğe 360 px ekrandaki içerik genişliğinden büyük sabit genişlik istemez.
    for (const property of ['width', 'min-width']) {
      const length = /^([\d.]+)(px|rem|em)$/.exec(style(element, property));
      const pixels = length ? Number(length[1]) * (length[2] === 'px' ? 1 : 16) : 0;
      expect(pixels, `${property}: ${element.outerHTML}`).toBeLessThanOrEqual(328);
    }
  }
});
