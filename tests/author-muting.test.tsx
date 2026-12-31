// add-author-muting unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Telefon görünümü ve koyu tema, public/styles.css'in DOM'a uygulanmasıyla
// (./styles-cascade, ./css-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { contrast, styleOf } from './styles-cascade';

const FAILED = 'İstek tamamlanamadı';
const EMPTY = 'Sessize aldığınız yazar yok';
const DESCRIPTION = 'Bu yazarların yazıları ana sayfada ve akışınızda görünmez.';
const SECTION = 'Sessize alınan yazarlar';
const mute = (username: string) => `Sessize al: ${username}`;
const unmute = (username: string) => `Sessizden çıkar: ${username}`;
const follow = (username: string) => `Takip et: ${username}`;
const unfollow = (username: string) => `Takibi bırak: ${username}`;
const ANY_MUTE_BUTTON = /^(Sessize al|Sessizden çıkar):/;

const anna = {
  username: 'anna',
  email: 'anna@example.com',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    reply: true,
    mention: true,
    favorite: true,
    article: true,
  },
};

const articleOf = (username: string) => ({
  slug: 'bir-yazi',
  title: 'Bir yazı',
  description: 'Özet',
  tagList: [],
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
  author: { username, bio: null, image: null, following: false },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = (): Response => {
  throw new TypeError('Failed to fetch');
};
const failures = [
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
];

type ApiCall = { method: string; path: string; authorization: string | null };
type Answer = () => Response;

let calls: ApiCall[];
let muted: Set<string>;
let followed: Set<string>;
// Verilirse ilgili isteğin cevabı bu olur.
let answerMutedList: Answer | null;
let answerMuteChange: Answer | null;

// API gibi davranır: `muted` yalnızca token sahibine true döner.
async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const route = `${call.method} ${call.path}`;
  const signedIn = call.authorization === `Token ${anna.token}`;
  const unauthorized = () => json(401, { errors: { token: ['is missing'] } });
  const profile = (username: string) =>
    json(200, {
      profile: {
        username,
        bio: null,
        image: null,
        following: signedIn && followed.has(username),
        followersCount: followed.has(username) ? 1 : 0,
        blocking: false,
        muted: signedIn && muted.has(username),
      },
    });

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: [] });
  if (route === 'GET /api/user') return signedIn ? json(200, { user: anna }) : unauthorized();
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/user/deleted-articles') {
    return json(200, { articles: [], articlesCount: 0 });
  }
  if (route === 'GET /api/tags/muted') return json(200, { tags: [] });
  if (route === 'GET /api/articles') {
    const author = url.searchParams.get('author');
    const articles = author ? [articleOf(author)] : [];
    return json(200, { articles, articlesCount: articles.length });
  }
  if (route === 'GET /api/user/muted-authors') {
    if (!signedIn) return unauthorized();
    return answerMutedList ? answerMutedList() : json(200, { authors: [...muted].sort() });
  }
  const match = /^\/api\/profiles\/([^/]+)(?:\/(mute|follow))?$/.exec(call.path);
  if (match) {
    const username = decodeURIComponent(match[1]);
    const action = match[2];
    if (!action && call.method === 'GET') return profile(username);
    if (action && (call.method === 'POST' || call.method === 'DELETE')) {
      if (!signedIn) return unauthorized();
      if (action === 'mute' && answerMuteChange) return answerMuteChange();
      const set = action === 'mute' ? muted : followed;
      if (call.method === 'POST') set.add(username);
      else set.delete(username);
      return profile(username);
    }
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  muted = new Set();
  followed = new Set();
  answerMutedList = null;
  answerMuteChange = null;
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

const signIn = () => localStorage.setItem('jwtToken', anna.token);

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname, search } = useLocation();
    return <output data-testid="location">{pathname + search}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const profilePath = (username: string) => `/profile/${encodeURIComponent(username)}`;
const mutePath = (username: string) => `/api/profiles/${encodeURIComponent(username)}/mute`;
const openProfile = (username: string) => openApp(profilePath(username));
const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const button = (name: string) => screen.queryByRole('button', { name });
const findButton = (name: string) => screen.findByRole('button', { name });

const muteCalls = () =>
  calls
    .filter((call) => /^\/api\/profiles\/[^/]+\/mute$/.test(call.path))
    .map((call) => [call.method, call.path, call.authorization]);

// --- 2.1: profil sayfasındaki buton ---

test('[add-author-muting#2.1] the profile button mutes without a reload and stays so after reopening', async () => {
  followed.add('veli');
  signIn();
  await openProfile('veli');
  await findButton(unfollow('veli'));

  fireEvent.click(await findButton(mute('veli')));

  expect(await findButton(unmute('veli'))).toBeTruthy();
  expect(button(mute('veli'))).toBeNull();
  expect(button(unfollow('veli'))).not.toBeNull();
  await waitFor(() => expect(document.querySelector('.article-preview')).not.toBeNull());
  expect(muteCalls()).toEqual([['POST', mutePath('veli'), `Token ${anna.token}`]]);

  cleanup();
  await openProfile('veli');

  expect(await findButton(unmute('veli'))).toBeTruthy();
  expect(button(mute('veli'))).toBeNull();
});

test('[add-author-muting#2.1] the profile button unmutes a muted author without a reload', async () => {
  const username = 'c# / d';
  muted.add(username);
  signIn();
  await openProfile(username);

  fireEvent.click(await findButton(unmute(username)));

  expect(await findButton(mute(username))).toBeTruthy();
  expect(button(unmute(username))).toBeNull();
  expect(muteCalls()).toEqual([['DELETE', mutePath(username), `Token ${anna.token}`]]);
});

test('[add-author-muting#2.1] following a muted author keeps the mute button state', async () => {
  signIn();
  await openProfile('veli');
  fireEvent.click(await findButton(mute('veli')));
  await findButton(unmute('veli'));

  fireEvent.click(await findButton(follow('veli')));

  expect(await findButton(unfollow('veli'))).toBeTruthy();
  expect(button(unmute('veli'))).not.toBeNull();
  expect(button(mute('veli'))).toBeNull();
});

test('[add-author-muting#2.1] the button is offered on another profile but not on the own one or to a visitor', async () => {
  signIn();
  await openProfile('veli');
  expect(await findButton(mute('veli'))).toBeTruthy();

  cleanup();
  await openProfile('anna');
  await screen.findByRole('link', { name: 'Profil Ayarlarını Düzenle' });
  await settle();
  expect(screen.queryAllByRole('button', { name: ANY_MUTE_BUTTON })).toHaveLength(0);

  cleanup();
  localStorage.clear();
  await openProfile('veli');
  await findButton(follow('veli'));
  await settle();
  expect(screen.queryAllByRole('button', { name: ANY_MUTE_BUTTON })).toHaveLength(0);
});

test.each(
  failures.flatMap((failure) => [false, true].map((isMuted) => ({ ...failure, isMuted }))),
)(
  '[add-author-muting#2.1] a failed request keeps the button and shows the error ($name, muted: $isMuted)',
  async ({ answer, isMuted }) => {
    if (isMuted) muted.add('veli');
    answerMuteChange = answer;
    signIn();
    await openProfile('veli');
    const name = isMuted ? unmute('veli') : mute('veli');

    fireEvent.click(await findButton(name));

    expect(await screen.findByText(FAILED)).toBeTruthy();
    await settle();
    expect(button(name)).not.toBeNull();
    expect(button(isMuted ? mute('veli') : unmute('veli'))).toBeNull();
  },
);

test.each([360, 1200])(
  '[add-author-muting#2.1] at %i px the button text is readable in the dark theme in both states',
  async (width) => {
    localStorage.setItem('theme', 'dark');
    signIn();
    await openProfile('veli');
    const first = await findButton(mute('veli'));
    document.documentElement.setAttribute('data-theme', 'dark');
    expect(contrast(first, width)).toBeGreaterThanOrEqual(4.5);

    fireEvent.click(first);

    expect(contrast(await findButton(unmute('veli')), width)).toBeGreaterThanOrEqual(4.5);
  },
);

// --- 2.2: ayarlardaki bölüm ---

const heading = (name: string) =>
  Array.from(document.querySelectorAll('.settings-page h2')).find(
    (element) => element.textContent?.trim() === name,
  )!;

const follows = (before: Node, after: Node) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

// Öğe `Sessize alınan yazarlar` başlığından sonra ve `Verileriniz` başlığından önce gelir.
function expectInAuthorsSection(element: Element) {
  expect(heading(SECTION), `"${SECTION}" başlığı`).toBeDefined();
  expect(follows(heading(SECTION), element)).toBe(true);
  expect(follows(element, heading('Verileriniz'))).toBe(true);
}

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.muted-author'));
const itemLinks = () => items().map((item) => within(item).getByRole('link'));
const itemNames = () => itemLinks().map((link) => link.textContent?.trim());

async function openSettings() {
  signIn();
  await openApp('/settings');
  await waitFor(() => expect(heading('Profil')).toBeDefined());
}

test('[add-author-muting#2.2] the section follows Susturulan etiketler with its description', async () => {
  await openSettings();

  expect(heading(SECTION), `"${SECTION}" başlığı`).toBeDefined();
  expect(follows(heading('Susturulan etiketler'), heading(SECTION))).toBe(true);
  expectInAuthorsSection(screen.getByText(DESCRIPTION));
});

test('[add-author-muting#2.2] each muted author has a profile link and an unmute button', async () => {
  muted = new Set(['veli', 'c# / d']);
  await openSettings();

  await waitFor(() => expect(itemNames()).toEqual(['c# / d', 'veli']));
  expect(itemLinks().map((link) => link.getAttribute('href'))).toEqual([
    profilePath('c# / d'),
    profilePath('veli'),
  ]);
  for (const [index, username] of ['c# / d', 'veli'].entries()) {
    expectInAuthorsSection(items()[index]);
    expect(within(items()[index]).getByRole('button', { name: unmute(username) })).toBeTruthy();
  }
  expect(screen.queryByText(EMPTY)).toBeNull();

  fireEvent.click(itemLinks()[1]);

  await waitFor(() => expect(address()).toBe('/profile/veli'));
});

test('[add-author-muting#2.2] without a muted author the empty message is shown', async () => {
  await openSettings();

  expectInAuthorsSection(await screen.findByText(EMPTY));
  expect(items()).toHaveLength(0);
});

test('[add-author-muting#2.2] unmuting removes the author from the list without reopening', async () => {
  muted = new Set(['ali', 'veli']);
  await openSettings();

  fireEvent.click(await findButton(unmute('ali')));

  await waitFor(() => expect(itemNames()).toEqual(['veli']));
  expect(screen.queryByText(EMPTY)).toBeNull();

  fireEvent.click(await findButton(unmute('veli')));

  expectInAuthorsSection(await screen.findByText(EMPTY));
  expect(items()).toHaveLength(0);
  expect(muteCalls()).toEqual([
    ['DELETE', mutePath('ali'), `Token ${anna.token}`],
    ['DELETE', mutePath('veli'), `Token ${anna.token}`],
  ]);
});

test.each(failures)(
  '[add-author-muting#2.2] the section shows the error when $name for the list',
  async ({ answer }) => {
    answerMutedList = answer;
    await openSettings();

    expectInAuthorsSection(await screen.findByText(FAILED));
    await settle();
    expect(screen.queryByText(EMPTY)).toBeNull();
  },
);

test.each(failures)(
  '[add-author-muting#2.2] an author stays in the list with an error when $name on unmute',
  async ({ answer }) => {
    muted.add('veli');
    answerMuteChange = answer;
    await openSettings();

    fireEvent.click(await findButton(unmute('veli')));

    expectInAuthorsSection(await screen.findByText(FAILED));
    await settle();
    expect(button(unmute('veli'))).not.toBeNull();
    expect(itemNames()).toEqual(['veli']);
  },
);

// --- 2.3: telefonda uzun username ---

const longName = 'x'.repeat(100);

// `container` içinde `text` metnini taşıyan en içteki öğe.
function textElement(container: Element, text: string): Element {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.includes(text)) return node.parentElement!;
  }
  throw new Error(`metin bulunamadı: ${text}`);
}

// Boşluksuz uzun metin ya satır kırar ya da üç noktayla kesilir; sayfayı genişletmez.
function expectFitsPhone(element: Element) {
  const style = (node: Element, property: string) => styleOf(node, property, { width: 360 });
  const wraps =
    !/^(nowrap|pre)$/.test(style(element, 'white-space') ?? 'normal') &&
    (style(element, 'overflow-wrap') === 'anywhere' ||
      /^(break-all|break-word)$/.test(style(element, 'word-break') ?? ''));
  let clipped = false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (style(node, 'text-overflow') === 'ellipsis' && style(node, 'overflow-x') === 'hidden') {
      clipped = true;
    }
  }
  expect(wraps || clipped, element.outerHTML).toBe(true);
  const styles = computedStyles(360);
  expect(styles.fixedWidth(element, 'width')).toBeLessThanOrEqual(328);
  expect(styles.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(328);
}

test('[add-author-muting#2.3] a 100 character username fits the settings list at 360 px', async () => {
  muted.add(longName);
  await openSettings();
  const unmuteButton = await findButton(unmute(longName));

  expectFitsPhone(textElement(unmuteButton, longName));
  expectFitsPhone(textElement(itemLinks()[0], longName));
});

test('[add-author-muting#2.3] a 100 character username fits the profile button at 360 px in both states', async () => {
  muted.add(longName);
  signIn();
  await openProfile(longName);
  const first = await findButton(unmute(longName));
  expectFitsPhone(textElement(first, longName));

  fireEvent.click(first);

  expectFitsPhone(textElement(await findButton(mute(longName)), longName));
});

// --- 2.4: ayarların bölüm listesi ---

test('[add-author-muting#2.4] the settings page lists its eight sections in order', async () => {
  await openSettings();

  expect(
    Array.from(document.querySelectorAll('.settings-page h2'), (h2) => h2.textContent?.trim()),
  ).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
});
