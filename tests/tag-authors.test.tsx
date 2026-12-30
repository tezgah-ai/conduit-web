// add-tag-top-authors unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla
// (./css-cascade, ./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { avatarLetter } from './avatar-svg';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type TagAuthor = { username: string; image: string | null; articlesCount: number };

const TITLE = 'En çok yazanlar';
const LONG_NAME = 'u'.repeat(80);

const anna = {
  username: 'anna',
  email: 'anna@example.com',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

const ali: TagAuthor = { username: 'ali', image: 'https://img.example/ali.png', articlesCount: 3 };
const ayse: TagAuthor = { username: 'ayse', image: null, articlesCount: 2 };
const veli: TagAuthor = { username: 'veli', image: null, articlesCount: 1 };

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
  contentWarning: null,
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
const invalidBody = () => json(200, {});

type ApiCall = { method: string; path: string; authorization: string | null };
type Answer = () => Response | Promise<Response>;

let calls: ApiCall[];
// Etiket adına göre yazar listesi.
let authors: Record<string, TagAuthor[]>;
// Verilirse yazar listesi isteğinin cevabı bu olur.
let answerAuthors: Answer | null;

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

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: ['alpha', 'beta'] });
  if (route === 'GET /api/user' && signedIn) return json(200, { user: anna });
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/articles') return json(200, { articles: [article], articlesCount: 1 });
  if (route === 'GET /api/tags/followed' || route === 'GET /api/tags/muted') {
    return json(200, { tags: [] });
  }
  const match = /^\/api\/tags\/([^/]+)\/authors$/.exec(call.path);
  if (match && call.method === 'GET') {
    if (answerAuthors) return answerAuthors();
    return json(200, { authors: authors[decodeURIComponent(match[1])] ?? [] });
  }
  const profile = /^\/api\/profiles\/([^/]+)$/.exec(call.path);
  if (profile && call.method === 'GET') {
    return json(200, {
      profile: {
        username: decodeURIComponent(profile[1]),
        bio: null,
        image: null,
        following: false,
        followersCount: 0,
        blocking: false,
      },
    });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  authors = {};
  answerAuthors = null;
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

const openTag = (tag: string) => openApp(`/tag/${encodeURIComponent(tag)}`);
const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const section = () => document.querySelector<HTMLElement>('.tag-authors');
const findSection = () =>
  waitFor(() => {
    expect(section()).not.toBeNull();
    return section()!;
  });
const waitForCard = () =>
  waitFor(() => expect(document.querySelector('.article-preview')).not.toBeNull());

const authorCalls = () => calls.filter((call) => /^\/api\/tags\/[^/]+\/authors$/.test(call.path));

const plain = (node: Node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim();

// Bölümde metni username olan linkler, ekrandaki sırayla.
const nameLinks = (names: string[]) =>
  Array.from(section()?.querySelectorAll('a') ?? []).filter((link) => names.includes(plain(link)));

// Yazarın satırı: adı, avatarı ve sayıyı birlikte taşıyan en içteki öğe.
function rowOf(link: Element): Element {
  let node: Element | null = link;
  while (node && !(node.querySelector('img') && /\d yazı/.test(plain(node)))) {
    node = node.parentElement;
  }
  expect(node, `${plain(link)}: avatar ve yazı sayısı olmalı`).not.toBeNull();
  return node!;
}

// Cevabı elle verilen istekler.
function held() {
  const waiting: ((response: Response) => void)[] = [];
  return {
    answer: () => new Promise<Response>((resolve) => waiting.push(resolve)),
    release: (response: () => Response) =>
      act(async () => waiting.splice(0).forEach((resolve) => resolve(response()))),
  };
}

// --- 2.1: API istemcisi ---

test('[add-tag-top-authors#2.1] fetchTagAuthors reads the authors of the encoded tag with the token', async () => {
  const tag = 'c#/.net core?';
  authors[tag] = [ali, ayse];
  const { fetchTagAuthors } = await import('../src/api');

  expect(await fetchTagAuthors(tag, anna.token)).toEqual([ali, ayse]);

  expect(authorCalls()).toEqual([
    {
      method: 'GET',
      path: `/api/tags/${encodeURIComponent(tag)}/authors`,
      authorization: `Token ${anna.token}`,
    },
  ]);
});

test('[add-tag-top-authors#2.1] fetchTagAuthors sends no Authorization header without a token', async () => {
  authors.react = [veli];
  const { fetchTagAuthors } = await import('../src/api');

  expect(await fetchTagAuthors('react', null)).toEqual([veli]);

  expect(authorCalls()).toEqual([
    { method: 'GET', path: '/api/tags/react/authors', authorization: null },
  ]);
});

test.each([
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
  { name: 'the body has no authors', answer: invalidBody },
])('[add-tag-top-authors#2.1] fetchTagAuthors returns an empty list when $name', async ({ answer }) => {
  answerAuthors = answer;
  const { fetchTagAuthors } = await import('../src/api');

  expect(await fetchTagAuthors('react', null)).toEqual([]);
});

// --- 2.2: etiket sayfasındaki bölüm ---

test('[add-tag-top-authors#2.2] the tag page lists the authors in API order with avatar, profile link and count', async () => {
  // API sırası alfabetik değildir: istemci yeniden sıralamamalıdır.
  const zeynep = { username: 'zeynep kaya', image: null, articlesCount: 5 };
  authors.react = [zeynep, ali, veli];
  await openTag('react');
  const box = await findSection();

  expect(within(box).getByText(TITLE)).toBeTruthy();
  expect(computedStyles().displayed(box)).toBe(true);

  const links = nameLinks(['zeynep kaya', 'ali', 'veli']);
  expect(links.map(plain)).toEqual(['zeynep kaya', 'ali', 'veli']);
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/profile/zeynep%20kaya',
    '/profile/ali',
    '/profile/veli',
  ]);

  const rows = links.map(rowOf);
  expect(rows.map((row) => /(\d+) yazı/.exec(plain(row))?.[1])).toEqual(['5', '3', '1']);
  for (const row of rows) expect(row.querySelectorAll('img')).toHaveLength(1);
  const sources = rows.map((row) => row.querySelector('img')!.getAttribute('src'));
  expect(avatarLetter(sources[0])).toBe('Z');
  expect(sources[1]).toBe(ali.image);
  expect(avatarLetter(sources[2])).toBe('V');
});

test('[add-tag-top-authors#2.2] the section is below the tag buttons and above the article list', async () => {
  authors.react = [ali];
  await openTag('react');
  const box = await findSection();
  await waitForCard();
  const buttons = document.querySelector('.tag-follow')!;
  const card = document.querySelector('.article-preview')!;

  expect(buttons.compareDocumentPosition(box)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(box.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('[add-tag-top-authors#2.2] a signed in user asks for the authors with the stored token', async () => {
  authors.react = [ali];
  signIn();
  await openTag('react');
  await findSection();
  await settle();

  expect(authorCalls().length).toBeGreaterThan(0);
  for (const call of authorCalls()) expect(call.authorization).toBe(`Token ${anna.token}`);
});

test('[add-tag-top-authors#2.2] the list of the previous tag is not shown on the next tag page', async () => {
  authors.alpha = [ali];
  await openTag('alpha');
  await findSection();
  const next = held();
  answerAuthors = next.answer;

  fireEvent.click(await screen.findByRole('link', { name: /^beta/ }));
  await waitFor(() => expect(address()).toBe('/tag/beta'));
  await settle();

  expect(section()).toBeNull();

  await next.release(() => json(200, { authors: [veli] }));
  await findSection();
  expect(nameLinks(['ali', 'veli']).map(plain)).toEqual(['veli']);
});

test('[add-tag-top-authors#2.2] a late answer of the previous tag does not appear on the next tag page', async () => {
  const first = held();
  answerAuthors = first.answer;
  await openTag('alpha');
  await waitFor(() => expect(authorCalls().length).toBeGreaterThan(0));
  answerAuthors = null;
  authors.beta = [veli];

  fireEvent.click(await screen.findByRole('link', { name: /^beta/ }));
  await findSection();
  await first.release(() => json(200, { authors: [ali] }));
  await settle();

  expect(nameLinks(['ali', 'veli']).map(plain)).toEqual(['veli']);
});

test.each([
  { name: 'there is no author', answer: () => json(200, { authors: [] }) },
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
  { name: 'the body has no authors', answer: invalidBody },
])(
  '[add-tag-top-authors#2.2] there is no section and the list still works when $name',
  async ({ answer }) => {
    answerAuthors = answer;
    await openTag('react');
    await waitForCard();
    await waitFor(() => expect(authorCalls().length).toBeGreaterThan(0));
    await settle();

    expect(section()).toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(document.querySelector('.article-preview')).not.toBeNull();
  },
);

test('[add-tag-top-authors#2.2] the section is not carried to the home page', async () => {
  authors.react = [ali];
  await openTag('react');
  await findSection();

  fireEvent.click(screen.getByRole('link', { name: 'Genel Akış' }));
  await waitFor(() => expect(address()).toBe('/'));
  await waitForCard();
  await settle();

  expect(section()).toBeNull();
});

// --- 2.3: görünüm ---

test.each(['light', 'dark'])(
  '[add-tag-top-authors#2.3] the title, the names and the counts are readable (%s)',
  async (theme) => {
    authors.react = [ali, veli];
    await openTag('react');
    const box = await findSection();
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles(360);
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let checked = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const element = node.parentElement!;
      expect(styles.displayed(element), node.textContent).toBe(true);
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        node.textContent,
      ).toBeGreaterThanOrEqual(4.5);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(5);
  },
);

test('[add-tag-top-authors#2.3] five authors wrap onto new lines on a narrow screen', async () => {
  const names = ['yazar-bir', 'yazar-iki', 'yazar-uc', 'yazar-dort', 'yazar-bes'];
  authors.react = names.map((username) => ({ username, image: null, articlesCount: 1 }));
  await openTag('react');
  const box = await findSection();
  const links = nameLinks(names);
  expect(links).toHaveLength(5);

  // Yazar satırlarını yan yana dizen her kutu satır kırabilmeli ya da alt alta dizmelidir.
  const rows = links.map(rowOf);
  let list: Element = rows[0].parentElement!;
  while (!list.contains(rows[4])) list = list.parentElement!;
  const style = (element: Element, property: string) => styleOf(element, property, { width: 360 });
  for (let node: Element | null = list; node && box.contains(node); node = node.parentElement) {
    if (!/flex/.test(style(node, 'display') ?? '')) continue;
    const flow = `${style(node, 'flex-direction')} ${style(node, 'flex-wrap')} ${style(node, 'flex-flow')}`;
    expect(flow, node.outerHTML).toMatch(/column|(^|\s)wrap/);
  }
});

test('[add-tag-top-authors#2.3] an 80 character username does not widen the page at 360 px', async () => {
  authors.react = [{ username: LONG_NAME, image: 'https://img.example/big.png', articlesCount: 1 }];
  await openTag('react');
  await findSection();
  const [link] = nameLinks([LONG_NAME]);
  expect(link).toBeDefined();
  const name =
    Array.from(link.querySelectorAll('*')).find((item) => plain(item) === LONG_NAME) ?? link;
  const style = (node: Element, property: string) => styleOf(node, property, { width: 360 });

  const wraps =
    !/^(nowrap|pre)$/.test(style(name, 'white-space') ?? 'normal') &&
    (style(name, 'overflow-wrap') === 'anywhere' ||
      /^(break-all|break-word)$/.test(style(name, 'word-break') ?? ''));
  let clipped = false;
  for (let node: Element | null = name; node; node = node.parentElement) {
    if (style(node, 'text-overflow') === 'ellipsis' && style(node, 'overflow-x') === 'hidden') {
      clipped = true;
    }
  }
  expect(wraps || clipped, name.outerHTML).toBe(true);

  // Büyük profil resmi de sınırlı bir boyda çizilir.
  const image = rowOf(link).querySelector('img')!;
  const styles = computedStyles(360);
  const width = styles.fixedWidth(image, 'width') || Number(image.getAttribute('width') ?? 0);
  expect(width).toBeLessThanOrEqual(328);
  expect(width > 0 || style(image, 'max-width') !== undefined, image.outerHTML).toBe(true);
});

// --- 2.4: uçtan uca akış ---

test('[add-tag-top-authors#2.4] clicking a listed author opens the profile page', async () => {
  authors.react = [ali];
  await openTag('react');
  await findSection();

  fireEvent.click(nameLinks(['ali'])[0]);

  await waitFor(() => expect(address()).toBe('/profile/ali'));
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/profiles/ali')).toBe(true),
  );
  expect(section()).toBeNull();
});
