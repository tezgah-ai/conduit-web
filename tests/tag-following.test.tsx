// add-tag-following unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla
// (./css-cascade, ./styles-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PAL, hash } from '../src/kanal';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

const FAILED = 'İstek tamamlanamadı';
const follow = (tag: string) => `Takip et: ${tag}`;
const unfollow = (tag: string) => `Takibi bırak: ${tag}`;

const anna = {
  username: 'anna',
  email: 'anna@example.com',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
  hideCovers: false,
};

// `minutesAgo` büyüdükçe makale eskir; `followingAuthor` yazarın takip edilip edilmediğidir.
const makeArticle = (
  title: string,
  tagList: string[],
  { followingAuthor = false, minutesAgo = 0 } = {},
) => {
  const createdAt = new Date(Date.UTC(2026, 11, 25, 10) - minutesAgo * 60_000).toISOString();
  return {
    slug: title.toLowerCase().replace(/\s+/g, '-'),
    title,
    description: `${title} özeti`,
    body: `${title} metni`,
    tagList,
    createdAt,
    updatedAt: createdAt,
    favorited: false,
    favoritesCount: 0,
    draft: false,
    publishAt: null,
    commentsClosed: false,
    pinned: false,
    readLater: false,
    readingProgress: 0,
    series: null,
    author: {
      username: followingAuthor ? 'xavier' : 'yasemin',
      bio: null,
      image: null,
      following: followingAuthor,
    },
  };
};

type Article = ReturnType<typeof makeArticle>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const serverError = () => new Response('Internal Server Error', { status: 500 });
const networkError = (): Response => {
  throw new TypeError('Failed to fetch');
};

type ApiCall = { method: string; path: string; authorization: string | null };
type Answer = () => Response | Promise<Response>;

let calls: ApiCall[];
let followed: Set<string>;
let feed: Article[];
let popularTags: string[];
// Verilirse ilgili isteğin cevabı bu olur.
let answerList: Answer | null;
let answerChange: Answer | null;

const followedList = () => json(200, { tags: [...followed].sort() });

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
  const list = (articles: Article[]) =>
    json(200, {
      articles: articles.map(({ body: _body, ...rest }) => rest),
      articlesCount: articles.length,
    });

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/tags') return json(200, { tags: popularTags });
  if (route === 'GET /api/user') return signedIn ? json(200, { user: anna }) : unauthorized();
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === 'GET /api/articles/feed') return signedIn ? list(feed) : unauthorized();
  if (route === 'GET /api/articles') {
    const tag = url.searchParams.get('tag');
    return list(feed.filter((article) => tag === null || article.tagList.includes(tag)));
  }
  if (route === 'GET /api/tags/muted') {
    return signedIn ? json(200, { tags: [] }) : unauthorized();
  }
  if (route === 'GET /api/tags/followed') {
    if (!signedIn) return unauthorized();
    return answerList ? answerList() : followedList();
  }
  const match = /^\/api\/tags\/([^/]+)\/follow$/.exec(call.path);
  if (match && (call.method === 'POST' || call.method === 'DELETE')) {
    if (!signedIn) return unauthorized();
    if (answerChange) return answerChange();
    const name = decodeURIComponent(match[1]);
    if (call.method === 'POST') followed.add(name);
    else followed.delete(name);
    return json(200, { tag: { name, following: followed.has(name) } });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  followed = new Set();
  feed = [];
  popularTags = [];
  answerList = null;
  answerChange = null;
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

const openFeed = () => openApp('/?feed=following');
const openTag = (tag: string) => openApp(`/tag/${encodeURIComponent(tag)}`);
const address = () => screen.getByTestId('location').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const button = (name: string) => screen.queryByRole('button', { name });
const findButton = (name: string) => screen.findByRole('button', { name });

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.article-preview'));
const cardTitle = (card: Element) => card.querySelector('.preview-link h1')?.textContent?.trim();
const cardOf = (article: Article) => cards().find((card) => cardTitle(card) === article.title)!;
const waitForCards = (articles: Article[]) =>
  waitFor(() => expect(cards().map(cardTitle)).toEqual(articles.map((item) => item.title)));

const followedTags = () => document.querySelector<HTMLElement>('.followed-tags');
const followedLinks = () => Array.from(followedTags()?.querySelectorAll('a') ?? []);

const reasonsIn = (element: ParentNode) =>
  Array.from(element.querySelectorAll('.feed-reason'), (item) =>
    item.textContent?.replace(/\s+/g, ' ').trim(),
  );
const waitForReason = (article: Article, tag: string) =>
  waitFor(() => expect(reasonsIn(cardOf(article))).toEqual([`${tag} etiketinden`]));

const listCalls = () => calls.filter((call) => call.path === '/api/tags/followed');
const changeCalls = () => calls.filter((call) => /^\/api\/tags\/[^/]+\/follow$/.test(call.path));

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

test('[add-tag-following#2.1] setTagFollow sends POST and DELETE with the encoded tag and the token', async () => {
  const { setTagFollow } = await import('../src/api');
  const tag = 'c#/.net core?';
  const path = `/api/tags/${encodeURIComponent(tag)}/follow`;
  const authorization = `Token ${anna.token}`;

  expect(await setTagFollow(anna.token, tag, true)).toEqual({ ok: true, following: true });
  expect(await setTagFollow(anna.token, tag, false)).toEqual({ ok: true, following: false });

  expect(changeCalls()).toEqual([
    { method: 'POST', path, authorization },
    { method: 'DELETE', path, authorization },
  ]);
});

test('[add-tag-following#2.1] fetchFollowedTags reads the followed tags with the token', async () => {
  followed = new Set(['react', 'go']);
  const { fetchFollowedTags } = await import('../src/api');

  expect(await fetchFollowedTags(anna.token)).toEqual({ ok: true, tags: ['go', 'react'] });

  expect(listCalls()).toEqual([
    { method: 'GET', path: '/api/tags/followed', authorization: `Token ${anna.token}` },
  ]);
});

test.each([
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
])('[add-tag-following#2.1] the tag calls report a failure when $name', async ({ answer }) => {
  answerList = answer;
  answerChange = answer;
  const { fetchFollowedTags, setTagFollow } = await import('../src/api');
  const failed = { ok: false, errors: [FAILED] };

  expect(await fetchFollowedTags(anna.token)).toEqual(failed);
  expect(await setTagFollow(anna.token, 'react', true)).toEqual(failed);
  expect(await setTagFollow(anna.token, 'react', false)).toEqual(failed);
});

// --- 2.2: etiket sayfasındaki düğme ---

test('[add-tag-following#2.2] the tag page button follows and unfollows the tag, also after reopening', async () => {
  const tag = 'c#/.net';
  signIn();
  await openTag(tag);

  fireEvent.click(await findButton(follow(tag)));
  expect(await findButton(unfollow(tag))).toBeTruthy();
  expect(button(follow(tag))).toBeNull();
  expect([...followed]).toEqual([tag]);

  cleanup();
  await openTag(tag);
  fireEvent.click(await findButton(unfollow(tag)));

  expect(await findButton(follow(tag))).toBeTruthy();
  expect(button(unfollow(tag))).toBeNull();
  expect([...followed]).toEqual([]);
});

test('[add-tag-following#2.2] a visitor is sent to /login by the button', async () => {
  await openTag('react');

  fireEvent.click(await findButton(follow('react')));

  await waitFor(() => expect(address()).toBe('/login'));
  expect(changeCalls()).toHaveLength(0);
});

test.each([
  { name: 'follow, 500', isFollowed: false, answer: serverError },
  { name: 'follow, network', isFollowed: false, answer: networkError },
  { name: 'unfollow, 500', isFollowed: true, answer: serverError },
  { name: 'unfollow, network', isFollowed: true, answer: networkError },
])(
  '[add-tag-following#2.2] a failed request keeps the button and shows the error ($name)',
  async ({ isFollowed, answer }) => {
    if (isFollowed) followed.add('react');
    answerChange = answer;
    signIn();
    await openTag('react');
    const name = isFollowed ? unfollow('react') : follow('react');

    fireEvent.click(await findButton(name));

    expect(await screen.findByText(FAILED)).toBeTruthy();
    await settle();
    expect(button(name)).not.toBeNull();
    expect(button(isFollowed ? follow('react') : unfollow('react'))).toBeNull();
  },
);

test('[add-tag-following#2.2] the state of the previous tag is not shown on the next tag page', async () => {
  followed.add('alpha');
  popularTags = ['alpha', 'beta'];
  signIn();
  await openTag('alpha');
  await findButton(unfollow('alpha'));
  const list = held();
  answerList = list.answer;

  fireEvent.click(await screen.findByRole('link', { name: 'beta' }));
  await waitFor(() => expect(address()).toBe('/tag/beta'));
  await settle();

  expect(button(unfollow('beta'))).toBeNull();
  expect(button(unfollow('alpha'))).toBeNull();

  await list.release(followedList);
  expect(await findButton(follow('beta'))).toBeTruthy();
  expect(button(unfollow('beta'))).toBeNull();
});

test('[add-tag-following#2.2] a late follow answer does not change the button of another tag', async () => {
  popularTags = ['alpha', 'beta'];
  const change = held();
  answerChange = change.answer;
  signIn();
  await openTag('alpha');
  fireEvent.click(await findButton(follow('alpha')));

  fireEvent.click(await screen.findByRole('link', { name: 'beta' }));
  await findButton(follow('beta'));
  await change.release(() => json(200, { tag: { name: 'alpha', following: true } }));
  await settle();

  expect(button(follow('beta'))).not.toBeNull();
  expect(button(unfollow('beta'))).toBeNull();
});

// --- 2.3: Akışım sayfasındaki etiket listesi ---

test('[add-tag-following#2.3] the followed tags are links to their tag pages', async () => {
  followed = new Set(['react', 'c#/.net']);
  feed = [makeArticle('Etiketli yazı', ['react'])];
  signIn();
  await openFeed();

  await waitFor(() =>
    expect(followedLinks().map((link) => link.textContent?.trim())).toEqual(['c#/.net', 'react']),
  );
  expect(followedLinks().map((link) => link.getAttribute('href'))).toEqual([
    `/tag/${encodeURIComponent('c#/.net')}`,
    '/tag/react',
  ]);

  fireEvent.click(within(followedTags()!).getByRole('link', { name: 'react' }));

  await waitFor(() => expect(address()).toBe('/tag/react'));
});

test('[add-tag-following#2.3] the followed tags are also shown with an empty feed', async () => {
  followed.add('react');
  signIn();
  await openFeed();

  await waitFor(() => expect(followedLinks()).toHaveLength(1));
  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());
  expect(followedLinks()[0].textContent?.trim()).toBe('react');
});

test('[add-tag-following#2.3] there is no tag list without a followed tag', async () => {
  signIn();
  await openFeed();

  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());
  await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
  await settle();

  expect(followedTags()).toBeNull();
});

// --- 2.4: görünüm ---

const themes = ['light', 'dark'];
const longTag = 'x'.repeat(100);

function expectReadable(element: Element) {
  const styles = computedStyles(360);
  expect(styles.displayed(element), element.textContent ?? '').toBe(true);
  expect(
    contrast(styles.color(element), styles.visibleBackground(element)),
    element.textContent ?? '',
  ).toBeGreaterThanOrEqual(4.5);
}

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

test.each(themes)(
  '[add-tag-following#2.4] both button states are readable (%s)',
  async (theme) => {
    signIn();
    await openTag('react');
    const first = await findButton(follow('react'));
    document.documentElement.setAttribute('data-theme', theme);
    expectReadable(textElement(first, 'react'));

    fireEvent.click(first);
    const second = await findButton(unfollow('react'));
    expectReadable(textElement(second, 'react'));
  },
);

test.each(themes)(
  '[add-tag-following#2.4] the followed tag links are readable (%s)',
  async (theme) => {
    followed.add('react');
    signIn();
    await openFeed();
    await waitFor(() => expect(followedLinks()).toHaveLength(1));
    document.documentElement.setAttribute('data-theme', theme);

    expectReadable(textElement(followedLinks()[0], 'react'));
  },
);

test('[add-tag-following#2.4] a 100 character tag fits the button at 360 px in both states', async () => {
  signIn();
  await openTag(longTag);
  const first = await findButton(follow(longTag));
  expectFitsPhone(textElement(first, longTag));

  fireEvent.click(first);
  const second = await findButton(unfollow(longTag));
  expectFitsPhone(textElement(second, longTag));
});

test('[add-tag-following#2.4] a 100 character tag fits the followed tag list at 360 px', async () => {
  followed.add(longTag);
  signIn();
  await openFeed();
  await waitFor(() => expect(followedLinks()).toHaveLength(1));

  expectFitsPhone(textElement(followedLinks()[0], longTag));
});

// --- 2.5: kartlardaki etiket notu ---

test('[add-tag-following#2.5] the lead, the three cards and the rows carry the note', async () => {
  followed.add('react');
  feed = Array.from({ length: 6 }, (_, index) =>
    makeArticle(`Yazı ${index + 1}`, ['react'], { minutesAgo: index }),
  );
  signIn();
  await openFeed();
  await waitForCards(feed);

  await waitFor(() => expect(reasonsIn(document)).toHaveLength(6));
  expect(cards()[0].classList.contains('lead-article')).toBe(true);
  expect(document.querySelectorAll('.card-trio .article-preview')).toHaveLength(3);
  for (const card of cards()) expect(reasonsIn(card)).toEqual(['react etiketinden']);
});

test('[add-tag-following#2.5] the card of a followed author has no note', async () => {
  followed.add('react');
  const own = makeArticle('Takipli yazar', ['react'], { followingAuthor: true });
  const other = makeArticle('Başka yazar', ['react'], { minutesAgo: 1 });
  feed = [own, other];
  signIn();
  await openFeed();
  await waitForCards(feed);

  await waitForReason(other, 'react');
  expect(reasonsIn(cardOf(own))).toEqual([]);
});

test('[add-tag-following#2.5] the note names the first followed tag in tagList order, matching case', async () => {
  followed = new Set(['a', 'b', 'react']);
  const several = makeArticle('Çok etiketli', ['c', 'b', 'a']);
  const cased = makeArticle('Harf farkı', ['React', 'react'], { minutesAgo: 1 });
  feed = [several, cased];
  signIn();
  await openFeed();
  await waitForCards(feed);

  await waitForReason(several, 'b');
  await waitForReason(cased, 'react');
});

test('[add-tag-following#2.5] the other lists have no note', async () => {
  followed.add('react');
  const article = makeArticle('Etiketli yazı', ['react']);
  feed = [article];
  popularTags = ['react'];
  signIn();
  await openFeed();
  await waitForCards(feed);
  await waitForReason(article, 'react');

  for (const path of ['/', '/tag/react', '/?feed=popular']) {
    cleanup();
    await openApp(path);
    await waitForCards(feed);
    await settle();
    expect(reasonsIn(document), path).toEqual([]);
  }
});

test('[add-tag-following#2.5] the cards are shown before the followed tags arrive', async () => {
  followed.add('react');
  const article = makeArticle('Etiketli yazı', ['react']);
  feed = [article];
  const list = held();
  answerList = list.answer;
  signIn();
  await openFeed();

  await waitForCards(feed);
  await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
  expect(reasonsIn(document)).toEqual([]);

  await list.release(followedList);
  await waitForReason(article, 'react');
});

test.each([
  { name: 'the API answers 500', answer: serverError },
  { name: 'the network fails', answer: networkError },
])(
  '[add-tag-following#2.5] the cards are shown without a note when $name for the tag list',
  async ({ answer }) => {
    followed.add('react');
    const article = makeArticle('Etiketli yazı', ['react']);
    feed = [article];
    signIn();
    await openFeed();
    await waitForCards(feed);
    await waitForReason(article, 'react');

    cleanup();
    calls = [];
    answerList = answer;
    await openFeed();
    await waitForCards(feed);
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
    await settle();

    expect(reasonsIn(document)).toEqual([]);
    expect(cards()).toHaveLength(1);
  },
);

// Manşetin rengi ilk etiketten gelir: her palet girdisi için bir etiket.
const coverTags = PAL.map(
  (_, index) =>
    Array.from({ length: 500 }, (__, number) => `kapak-${number}`).find(
      (tag) => hash(tag) % PAL.length === index,
    )!,
);

test.each(themes.flatMap((theme) => coverTags.map((coverTag) => ({ theme, coverTag }))))(
  '[add-tag-following#2.5] the note is readable on the coloured lead at 360 px ($theme, $coverTag)',
  async ({ theme, coverTag }) => {
    followed.add('react');
    const article = makeArticle('Manşet yazısı', [coverTag, 'react']);
    feed = [article];
    signIn();
    await openFeed();
    await waitForCards(feed);
    await waitForReason(article, 'react');
    document.documentElement.setAttribute('data-theme', theme);

    expectReadable(textElement(cardOf(article).querySelector('.feed-reason')!, 'react'));
  },
);

test.each(themes)(
  '[add-tag-following#2.5] the note is readable on the cards and rows at 360 px (%s)',
  async (theme) => {
    followed.add('react');
    feed = Array.from({ length: 5 }, (_, index) =>
      makeArticle(`Yazı ${index + 1}`, ['react'], { minutesAgo: index }),
    );
    signIn();
    await openFeed();
    await waitForCards(feed);
    await waitFor(() => expect(reasonsIn(document)).toHaveLength(5));
    document.documentElement.setAttribute('data-theme', theme);

    for (const card of cards().slice(1)) {
      expectReadable(textElement(card.querySelector('.feed-reason')!, 'react'));
    }
  },
);

test('[add-tag-following#2.5] a 100 character tag in the note fits every card at 360 px', async () => {
  followed.add(longTag);
  feed = Array.from({ length: 5 }, (_, index) =>
    makeArticle(`Yazı ${index + 1}`, [longTag], { minutesAgo: index }),
  );
  signIn();
  await openFeed();
  await waitForCards(feed);
  await waitFor(() => expect(reasonsIn(document)).toHaveLength(5));

  for (const card of cards()) {
    expectFitsPhone(textElement(card.querySelector('.feed-reason')!, longTag));
  }
});
