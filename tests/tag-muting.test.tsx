// add-tag-muting unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Telefon görünümü, public/styles.css'in DOM'a uygulanmasıyla (./styles-cascade,
// ./css-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { styleOf } from './styles-cascade';

const FAILED = 'İstek tamamlanamadı';
const EMPTY = 'Susturduğunuz etiket yok';
const DESCRIPTION = 'Bu etiketli yazılar ana sayfada ve akışınızda görünmez.';
const mute = (tag: string) => `Sustur: ${tag}`;
const unmute = (tag: string) => `Susturmayı kaldır: ${tag}`;
const follow = (tag: string) => `Takip et: ${tag}`;
const unfollow = (tag: string) => `Takibi bırak: ${tag}`;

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

const article = {
  slug: 'etiketli-yazi',
  title: 'Etiketli yazı',
  description: 'Özet',
  tagList: ['react'],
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
  author: { username: 'yasemin', bio: null, image: null, following: false },
};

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

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | null;
};
type Answer = () => Response | Promise<Response>;

let calls: ApiCall[];
let muted: Set<string>;
let followed: Set<string>;
// Verilirse ilgili isteğin cevabı bu olur.
let answerMutedList: Answer | null;
let answerMuteChange: Answer | null;

const mutedList = () => json(200, { tags: [...muted].sort() });

// API gibi davranır: susturma takibi, takip susturmayı kaldırır.
async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    authorization: new Headers(init?.headers ?? request?.headers).get('Authorization'),
  };
  calls.push(call);
  const route = `${call.method} ${call.path}`;
  const signedIn = call.authorization === `Token ${anna.token}`;
  const unauthorized = () => json(401, { errors: { token: ['is missing'] } });

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: ['alpha', 'beta'] });
  if (route === 'GET /api/user') return signedIn ? json(200, { user: anna }) : unauthorized();
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/user/deleted-articles') {
    return json(200, { articles: [], articlesCount: 0 });
  }
  if (route === 'GET /api/user/muted-authors') return json(200, { authors: [] });
  if (route === 'GET /api/articles' || route === 'GET /api/articles/feed') {
    return json(200, { articles: [article], articlesCount: 120 });
  }
  if (route === 'GET /api/profiles/yasemin') {
    return json(200, { profile: { ...article.author, followersCount: 0, blocking: false } });
  }
  if (route === 'GET /api/tags/followed') {
    return signedIn ? json(200, { tags: [...followed].sort() }) : unauthorized();
  }
  if (route === 'GET /api/tags/muted') {
    if (!signedIn) return unauthorized();
    return answerMutedList ? answerMutedList() : mutedList();
  }
  const match = /^\/api\/tags\/([^/]+)\/(mute|follow)$/.exec(call.path);
  if (match && (call.method === 'POST' || call.method === 'DELETE')) {
    if (!signedIn) return unauthorized();
    const name = decodeURIComponent(match[1]);
    const muting = match[2] === 'mute';
    if (muting && answerMuteChange) return answerMuteChange();
    const [own, other] = muting ? [muted, followed] : [followed, muted];
    if (call.method === 'POST') {
      own.add(name);
      other.delete(name);
    } else {
      own.delete(name);
    }
    return json(200, {
      tag: { name, [muting ? 'muted' : 'following']: own.has(name) },
    });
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

const tagPath = (tag: string) => `/tag/${encodeURIComponent(tag)}`;
const openTag = (tag: string) => openApp(tagPath(tag));
const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const button = (name: string) => screen.queryByRole('button', { name });
const findButton = (name: string) => screen.findByRole('button', { name });

const muteCalls = () => calls.filter((call) => /^\/api\/tags\/[^/]+\/mute$/.test(call.path));
const listQueries = () =>
  calls.filter((call) => call.method === 'GET' && call.path === '/api/articles');

// Cevabı elle verilen istekler.
function held() {
  const waiting: ((response: Response) => void)[] = [];
  return {
    answer: () => new Promise<Response>((resolve) => waiting.push(resolve)),
    release: (response: () => Response) =>
      act(async () => waiting.splice(0).forEach((resolve) => resolve(response()))),
  };
}

// --- 2.1: liste istekleri ---

test.each(['/', '/?page=2', '/?feed=popular', '/?feed=popular&page=2'])(
  '[add-tag-muting#2.1] the list of %s is requested with hideMuted=true and the token',
  async (path) => {
    signIn();
    await openApp(path);

    await waitFor(() => expect(listQueries().length).toBeGreaterThan(0));
    await settle();

    for (const call of listQueries()) {
      expect(call.query.get('hideMuted')).toBe('true');
      expect(call.authorization).toBe(`Token ${anna.token}`);
    }
  },
);

test.each([
  '/tag/react',
  '/?q=react',
  '/?q=react&sort=favorites',
  '/?q=react&period=week',
  '/?q=react&period=month&sort=favorites',
  '/?q=react&period=year&page=2',
  '/profile/yasemin',
  '/profile/yasemin/favorites',
])(
  '[add-tag-muting#2.1] the list of %s is requested without hideMuted',
  async (path) => {
    signIn();
    await openApp(path);

    await waitFor(() => expect(listQueries().length).toBeGreaterThan(0));
    await settle();

    for (const call of listQueries()) expect(call.query.has('hideMuted')).toBe(false);
  },
);

test('[add-tag-muting#2.1] choosing the sort and period of a search never adds hideMuted', async () => {
  muted.add('react');
  signIn();
  await openApp('/?q=react');
  const select = (name: string) =>
    document.querySelector<HTMLSelectElement>(`.search-filters select[name="${name}"]`)!;
  const choose = (name: string, text: string) => {
    const option = Array.from(select(name).options).find(
      (item) => item.textContent?.trim() === text,
    )!;
    fireEvent.change(select(name), { target: { value: option.value } });
  };
  const shown = () =>
    Array.from(document.querySelectorAll('.article-preview h1'), (h1) => h1.textContent?.trim());
  await waitFor(() => expect(select('sort')).not.toBeNull());
  await waitFor(() => expect(shown()).toEqual([article.title]));

  choose('sort', 'En çok beğenilen');
  await waitFor(() => expect(listQueries().at(-1)!.query.get('sort')).toBe('favorites'));
  choose('period', 'Son bir hafta');
  await waitFor(() => expect(listQueries().at(-1)!.query.get('period')).toBe('week'));
  await settle();

  await waitFor(() => expect(shown()).toEqual([article.title]));
  for (const call of listQueries()) expect(call.query.has('hideMuted')).toBe(false);
});

// --- 2.2: etiket sayfasındaki buton ---

test('[add-tag-muting#2.2] the tag page button mutes and unmutes the tag, also after reopening', async () => {
  const tag = 'c#/.net';
  const path = `/api/tags/${encodeURIComponent(tag)}/mute`;
  signIn();
  await openTag(tag);

  fireEvent.click(await findButton(mute(tag)));
  expect(await findButton(unmute(tag))).toBeTruthy();
  expect(button(mute(tag))).toBeNull();
  expect([...muted]).toEqual([tag]);

  cleanup();
  await openTag(tag);
  fireEvent.click(await findButton(unmute(tag)));

  expect(await findButton(mute(tag))).toBeTruthy();
  expect(button(unmute(tag))).toBeNull();
  expect([...muted]).toEqual([]);
  expect(muteCalls().map((call) => [call.method, call.path, call.authorization])).toEqual([
    ['POST', path, `Token ${anna.token}`],
    ['DELETE', path, `Token ${anna.token}`],
  ]);
});

test('[add-tag-muting#2.2] muting a followed tag updates the follow button', async () => {
  followed.add('react');
  signIn();
  await openTag('react');
  await findButton(unfollow('react'));

  fireEvent.click(await findButton(mute('react')));

  expect(await findButton(follow('react'))).toBeTruthy();
  expect(button(unfollow('react'))).toBeNull();

  fireEvent.click(await findButton(unmute('react')));

  expect(await findButton(mute('react'))).toBeTruthy();
  expect(button(follow('react'))).not.toBeNull();
});

test('[add-tag-muting#2.2] following a muted tag updates the mute button', async () => {
  muted.add('react');
  signIn();
  await openTag('react');
  await findButton(unmute('react'));

  fireEvent.click(await findButton(follow('react')));

  expect(await findButton(mute('react'))).toBeTruthy();
  expect(button(unmute('react'))).toBeNull();
  expect(button(unfollow('react'))).not.toBeNull();
});

test('[add-tag-muting#2.2] a visitor is sent to /login by the button', async () => {
  await openTag('react');

  fireEvent.click(await findButton(mute('react')));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(muteCalls()).toHaveLength(0);
});

test.each(
  failures.flatMap((failure) => [false, true].map((isMuted) => ({ ...failure, isMuted }))),
)(
  '[add-tag-muting#2.2] a failed request keeps the button and shows the error ($name, muted: $isMuted)',
  async ({ answer, isMuted }) => {
    if (isMuted) muted.add('react');
    answerMuteChange = answer;
    signIn();
    await openTag('react');
    const name = isMuted ? unmute('react') : mute('react');

    fireEvent.click(await findButton(name));

    expect(await screen.findByText(FAILED)).toBeTruthy();
    await settle();
    expect(button(name)).not.toBeNull();
    expect(button(isMuted ? mute('react') : unmute('react'))).toBeNull();
  },
);

test('[add-tag-muting#2.2] the state of the previous tag is not shown on the next tag page', async () => {
  muted.add('alpha');
  signIn();
  await openTag('alpha');
  await findButton(unmute('alpha'));
  const list = held();
  answerMutedList = list.answer;

  fireEvent.click(await screen.findByRole('link', { name: 'beta' }));
  await waitFor(() => expect(address()).toBe('/tag/beta'));
  await settle();

  expect(button(unmute('alpha'))).toBeNull();
  expect(button(unmute('beta'))).toBeNull();

  await list.release(mutedList);
  expect(await findButton(mute('beta'))).toBeTruthy();
});

test('[add-tag-muting#2.2] a late mute answer does not change the button of another tag', async () => {
  const change = held();
  answerMuteChange = change.answer;
  signIn();
  await openTag('alpha');
  fireEvent.click(await findButton(mute('alpha')));

  fireEvent.click(await screen.findByRole('link', { name: 'beta' }));
  await findButton(mute('beta'));
  await change.release(() => json(200, { tag: { name: 'alpha', muted: true } }));
  await settle();

  expect(button(mute('beta'))).not.toBeNull();
  expect(button(unmute('beta'))).toBeNull();
});

// --- 2.3: ayarlardaki bölüm ---

const heading = (name: string) =>
  Array.from(document.querySelectorAll('.settings-page h2')).find(
    (element) => element.textContent?.trim() === name,
  )!;

const follows = (before: Node, after: Node) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

// Öğe `Susturulan etiketler` başlığından sonra ve `Verileriniz` başlığından önce gelir.
function expectInMutedSection(element: Element) {
  expect(heading('Susturulan etiketler'), '"Susturulan etiketler" başlığı').toBeDefined();
  expect(follows(heading('Susturulan etiketler'), element)).toBe(true);
  expect(follows(element, heading('Verileriniz'))).toBe(true);
}

const items = () => Array.from(document.querySelectorAll<HTMLElement>('.muted-tag'));
const itemLinks = () => items().map((item) => within(item).getByRole('link'));
const itemTags = () => itemLinks().map((link) => link.textContent?.trim());

async function openSettings() {
  signIn();
  await openApp('/settings');
  await waitFor(() => expect(heading('Profil')).toBeDefined());
}

test('[add-tag-muting#2.3] the section follows Bildirimler with its description', async () => {
  await openSettings();

  const names = Array.from(document.querySelectorAll('.settings-page h2'), (h2) =>
    h2.textContent?.trim(),
  );
  expect(names).toEqual([
    'Profil',
    'Bildirimler',
    'Susturulan etiketler',
    'Sessize alınan yazarlar',
    'Verileriniz',
    'Silinen yazılar',
    'Oturum',
    'Hesabı sil',
  ]);
  expectInMutedSection(screen.getByText(DESCRIPTION));
});

test('[add-tag-muting#2.3] each muted tag has a link to its page and an unmute button', async () => {
  muted = new Set(['react', 'c#/.net']);
  await openSettings();

  await waitFor(() => expect(itemTags()).toEqual(['c#/.net', 'react']));
  expect(itemLinks().map((link) => link.getAttribute('href'))).toEqual([
    tagPath('c#/.net'),
    '/tag/react',
  ]);
  for (const [index, tag] of ['c#/.net', 'react'].entries()) {
    expectInMutedSection(items()[index]);
    expect(within(items()[index]).getByRole('button', { name: unmute(tag) })).toBeTruthy();
  }
  expect(screen.queryByText(EMPTY)).toBeNull();

  fireEvent.click(itemLinks()[1]);

  await waitFor(() => expect(address()).toBe('/tag/react'));
});

test('[add-tag-muting#2.3] without a muted tag the empty message is shown', async () => {
  await openSettings();

  expectInMutedSection(await screen.findByText(EMPTY));
  expect(items()).toHaveLength(0);
});

test('[add-tag-muting#2.3] unmuting removes the tag from the list without reopening', async () => {
  muted = new Set(['go', 'react']);
  await openSettings();

  fireEvent.click(await findButton(unmute('go')));

  await waitFor(() => expect(itemTags()).toEqual(['react']));
  expect([...muted]).toEqual(['react']);
  expect(screen.queryByText(EMPTY)).toBeNull();

  fireEvent.click(await findButton(unmute('react')));

  expectInMutedSection(await screen.findByText(EMPTY));
  expect(items()).toHaveLength(0);
  expect(muteCalls().map((call) => [call.method, call.path])).toEqual([
    ['DELETE', '/api/tags/go/mute'],
    ['DELETE', '/api/tags/react/mute'],
  ]);
});

test.each(failures)(
  '[add-tag-muting#2.3] the section shows the error when $name for the list',
  async ({ answer }) => {
    answerMutedList = answer;
    await openSettings();

    expectInMutedSection(await screen.findByText(FAILED));
    await settle();
    expect(screen.queryByText(EMPTY)).toBeNull();
  },
);

test.each(failures)(
  '[add-tag-muting#2.3] a tag stays in the list with an error when $name on unmute',
  async ({ answer }) => {
    muted.add('react');
    answerMuteChange = answer;
    await openSettings();

    fireEvent.click(await findButton(unmute('react')));

    expectInMutedSection(await screen.findByText(FAILED));
    await settle();
    expect(button(unmute('react'))).not.toBeNull();
    expect(itemTags()).toEqual(['react']);
  },
);

// --- 2.4: telefonda uzun etiket ---

const longTag = 'x'.repeat(100);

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

test('[add-tag-muting#2.4] a 100 character tag fits the tag page button at 360 px in both states', async () => {
  signIn();
  await openTag(longTag);
  const first = await findButton(mute(longTag));
  expectFitsPhone(textElement(first, longTag));

  fireEvent.click(first);
  const second = await findButton(unmute(longTag));
  expectFitsPhone(textElement(second, longTag));
});

test('[add-tag-muting#2.4] a 100 character tag fits the settings list at 360 px', async () => {
  muted.add(longTag);
  await openSettings();
  const unmuteButton = await findButton(unmute(longTag));

  expectFitsPhone(textElement(unmuteButton, longTag));
  expectFitsPhone(textElement(itemLinks()[0], longTag));
});

// --- 2.5: etiket sayfası ile ayarlar birlikte ---

test('[add-tag-muting#2.5] a tag muted on its page is listed in the settings and can be unmuted', async () => {
  signIn();
  await openTag('react');
  fireEvent.click(await findButton(mute('react')));
  await findButton(unmute('react'));

  cleanup();
  await openSettings();
  await waitFor(() => expect(itemTags()).toEqual(['react']));
  fireEvent.click(await findButton(unmute('react')));
  await screen.findByText(EMPTY);

  cleanup();
  await openTag('react');
  expect(await findButton(mute('react'))).toBeTruthy();
});
