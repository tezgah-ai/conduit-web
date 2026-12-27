// add-user-blocking unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

type ApiCall = { method: string; path: string; headers: Headers; body: string };

type Handler = (call: ApiCall) => Response | Promise<Response>;

const jake: User = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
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
  pinned: false,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const oldComment = {
  id: 7,
  body: 'eski metin',
  createdAt: '2026-12-25T11:00:00.000Z',
  updatedAt: '2026-12-25T11:00:00.000Z',
  editedAt: null,
  hidden: false,
  author: { username: 'anna', bio: null, image: null, following: false },
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;

const profilePathOf = (username: string) => `/api/profiles/${encodeURIComponent(username)}`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { profile: ['not found'] } });

const serverError = () => json(500, { errors: { server: ['error'] } });

let calls: ApiCall[];
let routes: Record<string, Handler>;
// "<token> <username>" biçiminde takip ve engel kayıtları.
let follows: Set<string>;
let blocks: Set<string>;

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

const tokenOf = (call: ApiCall) => call.headers.get('Authorization')?.replace(/^Token /, '');

// Sahte API: `following` ve `blocking` isteğin token'ına göre döner; engelleme takibi kaldırır.
// `others`, profil sahibinin test kullanıcısı dışındaki takipçi sayısıdır.
function withProfile(username: string, others = 0) {
  const path = profilePathOf(username);
  const key = (call: ApiCall) => `${tokenOf(call)} ${username}`;
  const profile = (call: ApiCall) =>
    json(200, {
      profile: {
        username,
        bio: null,
        image: null,
        following: follows.has(key(call)),
        followersCount:
          others + [...follows].filter((item) => item.endsWith(` ${username}`)).length,
        blocking: blocks.has(key(call)),
      },
    });
  on(`GET ${path}`, profile);
  on(`POST ${path}/follow`, (call) => {
    follows.add(key(call));
    return profile(call);
  });
  on(`DELETE ${path}/follow`, (call) => {
    follows.delete(key(call));
    return profile(call);
  });
  on(`POST ${path}/block`, (call) => {
    blocks.add(key(call));
    follows.delete(key(call));
    return profile(call);
  });
  on(`DELETE ${path}/block`, (call) => {
    blocks.delete(key(call));
    return profile(call);
  });
}

beforeEach(() => {
  calls = [];
  routes = {};
  follows = new Set();
  blocks = new Set();
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/articles', () => json(200, { articles: [], articlesCount: 0 }));
  on(`GET ${articlePath}`, () => json(200, { article: dragon }));
  on(`GET ${commentsPath}`, () => json(200, { comments: [] }));
  withProfile('jake');
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

// Her çağrı modülleri yeniden yükler; böylece sayfanın yeni açılmasına karşılık gelir.
async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function closeApp() {
  cleanup();
  Reflect.deleteProperty(window, '__conduit_debug__');
}

function signedIn(user: User = anna) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

const buttons = (name: string | RegExp) => screen.queryAllByRole('button', { name });

const blockButtons = (username = 'jake') => buttons(`Engelle: ${username}`);
const unblockButtons = (username = 'jake') => buttons(`Engeli kaldır: ${username}`);
const followButtons = () => buttons('Takip et: jake');
const unfollowButtons = () => buttons('Takibi bırak: jake');

const followersText = () => document.querySelector('.followers-count')?.textContent?.trim();

async function click(found: () => HTMLElement[]) {
  await waitFor(() => expect(found().length).toBeGreaterThan(0));
  fireEvent.click(found()[0]);
}

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// 2.1: `blocking` alanı ve engelleme isteği

test('[add-user-blocking#2.1] blocking and unblocking send POST and DELETE with the token', async () => {
  signedIn();
  await openApp('/profile/jake');

  await click(() => blockButtons());

  const block = 'POST /api/profiles/jake/block';
  await waitFor(() => expect(callsTo(block)).toHaveLength(1));
  expect(callsTo(block)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);

  await click(() => unblockButtons());

  const unblock = 'DELETE /api/profiles/jake/block';
  await waitFor(() => expect(callsTo(unblock)).toHaveLength(1));
  expect(callsTo(unblock)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-user-blocking#2.1] a username with reserved characters reaches the block endpoint unchanged', async () => {
  const username = 'c# / d';
  withProfile(username);
  signedIn();
  await openApp(`/profile/${encodeURIComponent(username)}`);

  await click(() => blockButtons(username));

  await waitFor(() => expect(unblockButtons(username).length).toBeGreaterThan(0));
  expect(callsTo(`POST ${profilePathOf(username)}/block`)).toHaveLength(1);
});

// 2.2: profil sayfasındaki düğme

test('[add-user-blocking#2.2] a profile that is already blocked has the unblock button and no follow button', async () => {
  blocks.add(`${anna.token} jake`);
  signedIn();
  await openApp('/profile/jake');

  await waitFor(() => expect(unblockButtons().length).toBeGreaterThan(0));
  expect(blockButtons()).toHaveLength(0);
  expect(followButtons()).toHaveLength(0);
  expect(unfollowButtons()).toHaveLength(0);
});

test('[add-user-blocking#2.2] blocking hides the follow button, updates the follower count and survives a reload', async () => {
  withProfile('jake', 4);
  follows.add(`${anna.token} jake`);
  signedIn();
  await openApp('/profile/jake');
  await waitFor(() => expect(followersText()).toBe('Takipçi: 5'));

  await click(() => blockButtons());

  await waitFor(() => expect(unblockButtons().length).toBeGreaterThan(0));
  expect(blockButtons()).toHaveLength(0);
  expect(followButtons()).toHaveLength(0);
  expect(unfollowButtons()).toHaveLength(0);
  expect(followersText()).toBe('Takipçi: 4');

  closeApp();
  await openApp('/profile/jake');

  await waitFor(() => expect(unblockButtons().length).toBeGreaterThan(0));
});

test('[add-user-blocking#2.2] unblocking brings back the block button and a not-following follow button', async () => {
  follows.add(`${anna.token} jake`);
  signedIn();
  await openApp('/profile/jake');

  await click(() => blockButtons());
  await click(() => unblockButtons());

  await waitFor(() => expect(blockButtons().length).toBeGreaterThan(0));
  expect(unblockButtons()).toHaveLength(0);
  expect(followButtons().length).toBeGreaterThan(0);
  expect(unfollowButtons()).toHaveLength(0);
});

test('[add-user-blocking#2.2] the block button is offered on another profile but not to a visitor', async () => {
  signedIn();
  await openApp('/profile/jake');
  await waitFor(() => expect(blockButtons().length).toBeGreaterThan(0));

  closeApp();
  localStorage.clear();
  await openApp('/profile/jake');

  await waitFor(() => expect(followButtons().length).toBeGreaterThan(0));
  expect(buttons(/^(Engelle|Engeli kaldır):/)).toHaveLength(0);
});

test('[add-user-blocking#2.2] the own profile has no block button', async () => {
  signedIn(jake);
  await openApp('/profile/jake');

  await screen.findByRole('link', { name: 'Profil Ayarlarını Düzenle' });
  expect(buttons(/^(Engelle|Engeli kaldır):/)).toHaveLength(0);
});

test.each([
  { method: 'POST', blocking: false, name: 'Engelle: jake' },
  { method: 'DELETE', blocking: true, name: 'Engeli kaldır: jake' },
])(
  '[add-user-blocking#2.2] a failing $method block request keeps the button and shows an error',
  async ({ method, blocking, name }) => {
    if (blocking) blocks.add(`${anna.token} jake`);
    on(`${method} /api/profiles/jake/block`, serverError);
    signedIn();
    await openApp('/profile/jake');

    await click(() => buttons(name));

    expect(await screen.findByText('İstek tamamlanamadı')).toBeTruthy();
    expect(buttons(name).length).toBeGreaterThan(0);
  },
);

// 2.4: düğme iki temada da okunur. jsdom kontrast ölçemez; görevin istediği takip düğmesi
// sınıfları ve sabit renk olmaması doğrulanır.
test.each([
  { blocking: false, name: 'Engelle: jake' },
  { blocking: true, name: 'Engeli kaldır: jake' },
])(
  '[add-user-blocking#2.4] the "$name" button uses the theme-aware follow button classes',
  async ({ blocking, name }) => {
    if (blocking) blocks.add(`${anna.token} jake`);
    signedIn();
    await openApp('/profile/jake');

    await waitFor(() => expect(buttons(name).length).toBeGreaterThan(0));
    const button = buttons(name)[0];

    for (const className of ['btn', 'btn-sm', 'btn-outline-secondary', 'action-btn']) {
      expect(button.classList.contains(className)).toBe(true);
    }
    expect(button.style.color).toBe('');
    expect(button.style.backgroundColor).toBe('');
    expect(button.style.borderColor).toBe('');
  },
);

// 2.3: engellenen kullanıcının yorum hataları

test('[add-user-blocking#2.3] a blocked comment shows the Turkish error and keeps the typed text', async () => {
  signedIn();
  on(`POST ${commentsPath}`, () => json(403, { errors: { comments: ['blocked'] } }));
  await openApp(`/article/${dragon.slug}`);
  const field = (await screen.findByPlaceholderText('Yorum yazın...')) as HTMLTextAreaElement;

  fireEvent.change(field, { target: { value: 'merhaba' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yorum Gönder' }));

  await waitFor(() => expect(errorMessages()).toEqual(['Bu makaleye yorum yapamazsınız']));
  expect(field.value).toBe('merhaba');
});

test('[add-user-blocking#2.3] a blocked edit shows the Turkish error and keeps the editor text', async () => {
  signedIn();
  on(`GET ${commentsPath}`, () => json(200, { comments: [oldComment] }));
  on(`PUT ${commentsPath}/${oldComment.id}`, () =>
    json(403, { errors: { comment: ['blocked'] } }),
  );
  await openApp(`/article/${dragon.slug}`);

  fireEvent.click(await screen.findByRole('button', { name: 'Düzenle' }));
  const field = (await screen.findByRole('textbox', {
    name: 'Yorumu düzenle',
  })) as HTMLTextAreaElement;
  const card = field.closest<HTMLElement>('.card')!;
  fireEvent.change(field, { target: { value: 'yeni' } });
  fireEvent.click(within(card).getByRole('button', { name: 'Kaydet' }));

  await waitFor(() => expect(errorMessages()).toEqual(['Bu makaleye yorum yapamazsınız']));
  expect(card.querySelector('textarea')?.value).toBe('yeni');
});
