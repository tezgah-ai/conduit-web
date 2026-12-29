// add-article-polls unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type User = ReturnType<typeof userNamed>;

type StoredPoll = {
  question: string;
  options: { id: number; text: string }[];
  // username → seçenek id'si
  votes: Record<string, number>;
};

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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const articlePath = `/api/articles/${dragon.slug}`;
const pollPath = `${articlePath}/poll`;
const votePath = `${pollPath}/vote`;

const QUESTION = 'Hangi dili seçersin?';
const LOCKED = 'Oy verildiği için anket değiştirilemez';
const ALREADY_VOTED = 'Bu ankette zaten oy kullandınız';
const LOGIN_LINK = 'Oy vermek için giriş yap';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let poll: StoredPoll | null;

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
  poll = null;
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

// API'nin döndürdüğü `poll`: sonuçları yalnızca oy veren ve yazar görür.
function pollView(viewer: string | undefined) {
  if (!poll) return null;
  const voters = Object.values(poll.votes);
  const own = viewer ? poll.votes[viewer] : undefined;
  const results = viewer !== undefined && (viewer === dragon.author.username || own !== undefined);
  return {
    question: poll.question,
    options: poll.options.map(({ id, text }) => ({
      id,
      text,
      percent: !results
        ? null
        : voters.length
          ? Math.round((100 * voters.filter((vote) => vote === id).length) / voters.length)
          : 0,
    })),
    totalVotes: results ? voters.length : null,
    votedOptionId: own ?? null,
  };
}

const storedPoll = (votes: Record<string, number> = {}): StoredPoll => ({
  question: QUESTION,
  options: [
    { id: 11, text: 'Go' },
    { id: 12, text: 'Rust' },
  ],
  votes,
});

// Sahte API: anketi ve oyları saklar.
function withArticle(initial: StoredPoll | null, article: { draft?: boolean } = {}) {
  poll = initial;
  on(`GET ${articlePath}`, () => json(200, { article: { ...dragon, ...article } }));
  on(`GET ${articlePath}/comments`, () => json(200, { comments: [] }));
  on(`GET ${pollPath}`, (call) => json(200, { poll: pollView(viewerOf(call)) }));
  on(`PUT ${pollPath}`, (call) => {
    const sent = (call.body as { poll: { question: string; options: string[] } }).poll;
    poll = {
      question: sent.question,
      options: sent.options.map((text, index) => ({ id: 21 + index, text })),
      votes: {},
    };
    return json(200, { poll: pollView(viewerOf(call)) });
  });
  on(`DELETE ${pollPath}`, () => {
    poll = null;
    return noContent();
  });
  on(`POST ${votePath}`, (call) => {
    const viewer = viewerOf(call)!;
    if (poll!.votes[viewer] !== undefined) {
      return json(403, { errors: { poll: ['already voted'] } });
    }
    poll!.votes[viewer] = (call.body as { vote: { optionId: number } }).vote.optionId;
    return json(200, { poll: pollView(viewer) });
  });
}

async function openArticle() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');

  render(
    <MemoryRouter initialEntries={[`/article/${dragon.slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelector('.article-content')).not.toBeNull());
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const section = () => document.querySelector<HTMLElement>('.poll');

const sectionText = () => section()?.textContent ?? '';

const pageText = () => document.body.textContent ?? '';

async function findSection(text = QUESTION) {
  await waitFor(() => expect(sectionText()).toContain(text));
  return section()!;
}

const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name });

async function findButton(name: string) {
  await waitFor(() => expect(button(name), name).not.toBeNull());
  return button(name)!;
}

const radio = (text: string) =>
  screen.queryByRole<HTMLInputElement>('radio', {
    name: new RegExp(`(^|\\s)${text}(?!\\p{L})`, 'u'),
  });

const field = (name: string) => screen.queryByRole<HTMLInputElement>('textbox', { name });

const optionFields = () => screen.queryAllByRole<HTMLInputElement>('textbox', { name: /^Seçenek \d/ });

function type(name: string, value: string) {
  expect(field(name), name).not.toBeNull();
  fireEvent.change(field(name)!, { target: { value } });
}

// Bir seçeneğin satırı: metnini taşıyıp öteki seçenekleri taşımayan en dıştaki öğeler.
function rowText(option: string) {
  const others = poll!.options.map((item) => item.text).filter((text) => text !== option);
  const belongs = (element: Element) =>
    element.textContent!.includes(option) &&
    !others.some((text) => element.textContent!.includes(text));
  return Array.from(section()!.querySelectorAll('*'))
    .filter((element) => belongs(element) && !belongs(element.parentElement!))
    .map((element) => element.textContent)
    .join(' ');
}

// Kendi metni `<count> oy` içeren bir öğe var mı.
function showsVoteCount(count: number) {
  const pattern = new RegExp(`(^|\\D)${count} oy(?!\\p{L})`, 'u');
  return Array.from(section()?.querySelectorAll('*') ?? []).some((element) =>
    pattern.test(
      Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(''),
    ),
  );
}

async function vote(option: string) {
  const submit = await findButton('Oy ver');
  fireEvent.click(radio(option)!);
  fireEvent.click(submit);
}

// --- 2.1: bölüm, oy verme ve sonuçlar ---

test('[add-article-polls#2.1] the poll is below the text, outside article-content', async () => {
  signedIn();
  withArticle(storedPoll());
  await openArticle();

  const poll = await findSection();
  const content = document.querySelector('.article-content')!;

  expect(content.contains(poll)).toBe(false);
  expect(content.compareDocumentPosition(poll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(document.querySelectorAll('.poll')).toHaveLength(1);
});

test('[add-article-polls#2.1] a reader votes and sees the results without a reload', async () => {
  signedIn();
  withArticle(storedPoll({ jake: 12 }));
  await openArticle();
  await findButton('Oy ver');
  expect(radio('Go')).not.toBeNull();
  expect(radio('Rust')).not.toBeNull();
  expect(sectionText()).not.toContain('%');
  expect(sectionText()).not.toContain('Senin oyun');

  await vote('Go');

  await waitFor(() => expect(sectionText()).toContain('Senin oyun'));
  expect(rowText('Go')).toContain('%50');
  expect(rowText('Go')).toContain('Senin oyun');
  expect(rowText('Rust')).toContain('%50');
  expect(rowText('Rust')).not.toContain('Senin oyun');
  expect(showsVoteCount(2)).toBe(true);
  expect(button('Oy ver')).toBeNull();
  const sent = callsTo(`POST ${votePath}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({ vote: { optionId: 11 } });
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(callsTo(`GET ${articlePath}`)).toHaveLength(1);
});

test('[add-article-polls#2.1] a reader who voted before sees the results and no vote button', async () => {
  signedIn();
  withArticle(storedPoll({ anna: 12 }));
  await openArticle();

  await findSection('Senin oyun');

  expect(rowText('Rust')).toContain('%100');
  expect(rowText('Rust')).toContain('Senin oyun');
  expect(rowText('Go')).toContain('%0');
  expect(showsVoteCount(1)).toBe(true);
  expect(button('Oy ver')).toBeNull();
});

test('[add-article-polls#2.1] the author who has not voted can vote too', async () => {
  signedIn(jake);
  withArticle(storedPoll({ anna: 11 }));
  await openArticle();

  await vote('Rust');

  await waitFor(() => expect(sectionText()).toContain('Senin oyun'));
  expect(rowText('Rust')).toContain('Senin oyun');
  expect(showsVoteCount(2)).toBe(true);
});

test('[add-article-polls#2.1] a visitor sees the question and a login link, no results', async () => {
  withArticle(storedPoll({ anna: 11 }));
  await openArticle();

  await findSection();

  expect(sectionText()).toContain('Go');
  expect(sectionText()).toContain('Rust');
  expect(sectionText()).not.toContain('%');
  expect(button('Oy ver')).toBeNull();
  expect(screen.getByRole('link', { name: LOGIN_LINK }).getAttribute('href')).toBe('/login');
});

test('[add-article-polls#2.1] a draft shows the poll without a vote button', async () => {
  signedIn(jake);
  withArticle(storedPoll(), { draft: true });
  await openArticle();

  await findSection();
  await findButton('Anketi düzenle');

  expect(sectionText()).toContain('Go');
  expect(sectionText()).toContain('Rust');
  expect(button('Oy ver')).toBeNull();
});

test.each([
  ['a signed in reader', anna],
  ['a visitor', null],
])('[add-article-polls#2.1] %s sees no poll and no add button without a poll', async (_, user) => {
  if (user) signedIn(user);
  withArticle(null);
  await openArticle();

  await waitFor(() => expect(callsTo(`GET ${pollPath}`).length).toBeGreaterThan(0));
  await tick();

  expect(button('Anket ekle')).toBeNull();
  expect(button('Oy ver')).toBeNull();
  expect(screen.queryByRole('link', { name: LOGIN_LINK })).toBeNull();
});

// --- 2.2: yazarın akışı ---

test('[add-article-polls#2.2] the author adds a poll and removes it', async () => {
  signedIn(jake);
  withArticle(null, { draft: true });
  await openArticle();

  fireEvent.click(await findButton('Anket ekle'));
  expect(optionFields()).toHaveLength(2);
  type('Soru', QUESTION);
  type('Seçenek 1', 'Go');
  type('Seçenek 2', 'Rust');
  fireEvent.click(button('Anketi kaydet')!);

  await findButton('Anketi kaldır');
  await findSection();
  expect(sectionText()).toContain('Go');
  expect(sectionText()).toContain('Rust');
  expect(field('Soru')).toBeNull();
  const saved = callsTo(`PUT ${pollPath}`);
  expect(saved).toHaveLength(1);
  expect(saved[0].body).toEqual({ poll: { question: QUESTION, options: ['Go', 'Rust'] } });
  expect(saved[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);

  fireEvent.click(button('Anketi kaldır')!);

  await findButton('Anket ekle');
  expect(pageText()).not.toContain(QUESTION);
  expect(button('Anketi kaldır')).toBeNull();
  const removed = callsTo(`DELETE ${pollPath}`);
  expect(removed).toHaveLength(1);
  expect(removed[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-article-polls#2.2] the author edits a poll that has no votes', async () => {
  signedIn(jake);
  withArticle(storedPoll());
  await openArticle();

  fireEvent.click(await findButton('Anketi düzenle'));
  expect(field('Soru')!.value).toBe(QUESTION);
  expect(optionFields().map((input) => input.value)).toEqual(['Go', 'Rust']);
  type('Soru', 'Hangi editör?');
  type('Seçenek 1', 'Vim');
  type('Seçenek 2', 'Emacs');
  fireEvent.click(button('Anketi kaydet')!);

  await findSection('Hangi editör?');
  await findButton('Anketi düzenle');
  expect(sectionText()).toContain('Vim');
  expect(sectionText()).toContain('Emacs');
  expect(sectionText()).not.toContain(QUESTION);
  expect(callsTo(`PUT ${pollPath}`)[0].body).toEqual({
    poll: { question: 'Hangi editör?', options: ['Vim', 'Emacs'] },
  });
});

test('[add-article-polls#2.2] cancelling closes the form without a request', async () => {
  signedIn(jake);
  withArticle(storedPoll());
  await openArticle();

  fireEvent.click(await findButton('Anketi düzenle'));
  type('Soru', 'Vazgeçilecek soru');
  fireEvent.click(button('Vazgeç')!);

  await findButton('Anketi düzenle');
  expect(field('Soru')).toBeNull();
  expect(sectionText()).toContain(QUESTION);
  expect(sectionText()).not.toContain('Vazgeçilecek soru');
  expect(callsTo(`PUT ${pollPath}`)).toHaveLength(0);
});

test('[add-article-polls#2.2] option fields go up to five and only extra ones can be removed', async () => {
  signedIn(jake);
  withArticle(null);
  await openArticle();
  fireEvent.click(await findButton('Anket ekle'));

  // Formdaki, adı bilinen butonlar dışındaki etkin butonlar: seçenek kaldırma butonları.
  const known = ['Seçenek ekle', 'Anketi kaydet', 'Vazgeç'];
  const removers = () =>
    Array.from(section()!.querySelectorAll('button')).filter(
      (item) => !item.disabled && !known.includes(item.textContent!.trim()),
    );

  expect(section()).not.toBeNull();
  expect(optionFields()).toHaveLength(2);
  expect(removers()).toHaveLength(0);

  fireEvent.click(button('Seçenek ekle')!);
  type('Seçenek 1', 'bir');
  type('Seçenek 2', 'iki');
  type('Seçenek 3', 'üç');
  expect(removers().length).toBeGreaterThan(0);
  fireEvent.click(removers().at(-1)!);

  expect(optionFields().map((input) => input.value)).toEqual(['bir', 'iki']);
  expect(removers()).toHaveLength(0);

  for (let count = 0; count < 3; count += 1) fireEvent.click(button('Seçenek ekle')!);

  expect(optionFields()).toHaveLength(5);
  expect(field('Seçenek 5')).not.toBeNull();
  expect(button('Seçenek ekle')).toBeNull();
});

test('[add-article-polls#2.2] a poll with votes shows the lock text instead of the buttons', async () => {
  signedIn(jake);
  withArticle(storedPoll({ anna: 11 }));
  await openArticle();

  await findSection(LOCKED);

  expect(rowText('Go')).toContain('%100');
  expect(rowText('Rust')).toContain('%0');
  expect(showsVoteCount(1)).toBe(true);
  expect(button('Anketi düzenle')).toBeNull();
  expect(button('Anketi kaldır')).toBeNull();
});

test('[add-article-polls#2.2] a reader gets no management buttons', async () => {
  signedIn();
  withArticle(storedPoll());
  await openArticle();

  await findButton('Oy ver');

  for (const name of ['Anket ekle', 'Anketi düzenle', 'Anketi kaldır']) {
    expect(button(name), name).toBeNull();
  }
  expect(pageText()).not.toContain(LOCKED);
});

// --- 2.3: hata çevirileri ---

test.each([
  [
    { question: ["can't be blank"], options: ["can't be blank"] },
    ['Soru boş bırakılamaz', 'Seçenekler boş bırakılamaz'],
  ],
  [{ options: ['has duplicates'] }, ['Seçenekler birbirinden farklı olmalı']],
  [{ question: ['is invalid'] }, ['Soru geçersiz']],
  [
    { question: ['is too long (maximum is 200 characters)'] },
    ['Soru en fazla 200 karakter olabilir'],
  ],
  [
    { options: ['is too long (maximum is 100 characters)'] },
    ['Seçenekler en fazla 100 karakter olabilir'],
  ],
])(
  '[add-article-polls#2.3] a rejected save %j is shown in Turkish and keeps the input',
  async (errors, sentences) => {
    signedIn(jake);
    withArticle(null);
    on(`PUT ${pollPath}`, () => json(422, { errors }));
    await openArticle();

    fireEvent.click(await findButton('Anket ekle'));
    type('Soru', 'Yazılan soru');
    type('Seçenek 1', 'Evet');
    type('Seçenek 2', 'evet');
    fireEvent.click(button('Anketi kaydet')!);

    await waitFor(() => {
      for (const sentence of sentences) expect(pageText()).toContain(sentence);
    });
    expect(field('Soru')!.value).toBe('Yazılan soru');
    expect(optionFields().map((input) => input.value)).toEqual(['Evet', 'evet']);
    expect(pageText()).not.toContain('İstek tamamlanamadı');
  },
);

test('[add-article-polls#2.3] "already voted" is shown and the poll is read again', async () => {
  signedIn();
  withArticle(storedPoll());
  await openArticle();
  await findButton('Oy ver');
  // Oy, sayfa açıkken başka bir yerden verilir.
  poll!.votes.anna = 12;
  const reads = callsTo(`GET ${pollPath}`).length;

  await vote('Go');

  await waitFor(() => expect(pageText()).toContain(ALREADY_VOTED));
  await waitFor(() => expect(sectionText()).toContain('Senin oyun'));
  expect(rowText('Rust')).toContain('Senin oyun');
  expect(rowText('Go')).not.toContain('Senin oyun');
  expect(button('Oy ver')).toBeNull();
  expect(callsTo(`GET ${pollPath}`).length).toBeGreaterThan(reads);
});

test.each([
  ['removing', 'DELETE'],
  ['saving', 'PUT'],
])(
  '[add-article-polls#2.3] "has votes" while %s is shown and the poll is read again',
  async (_, method) => {
    signedIn(jake);
    withArticle(storedPoll());
    on(`${method} ${pollPath}`, () => {
      poll!.votes.anna = 11;
      return json(403, { errors: { poll: ['has votes'] } });
    });
    await openArticle();
    await findButton('Anketi düzenle');
    const reads = callsTo(`GET ${pollPath}`).length;

    if (method === 'PUT') {
      fireEvent.click(button('Anketi düzenle')!);
      fireEvent.click(button('Anketi kaydet')!);
    } else {
      fireEvent.click(button('Anketi kaldır')!);
    }

    await waitFor(() => expect(pageText()).toContain(LOCKED));
    await waitFor(() => expect(callsTo(`GET ${pollPath}`).length).toBeGreaterThan(reads));
    // Reddedilen kayıtta form açık kalabilir; sonuçlar form kapatılınca görünür.
    if (button('Vazgeç')) fireEvent.click(button('Vazgeç')!);
    await waitFor(() => expect(sectionText()).toContain('%100'));
    expect(button('Anketi düzenle')).toBeNull();
    expect(button('Anketi kaldır')).toBeNull();
    expect(pageText()).not.toContain('İstek tamamlanamadı');
  },
);

// --- 2.4: okunamayan anket ve süren istek ---

test.each([
  ['a server error', () => new Response('Internal Server Error', { status: 500 })],
  ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
])('[add-article-polls#2.4] %s hides the section and keeps the page working', async (_, fail) => {
  signedIn(jake);
  withArticle(storedPoll());
  on(`GET ${pollPath}`, fail);
  await openArticle();

  await waitFor(() => expect(callsTo(`GET ${pollPath}`).length).toBeGreaterThan(0));
  await tick();

  expect(section()).toBeNull();
  expect(button('Anket ekle')).toBeNull();
  expect(pageText()).toContain(dragon.body);
  await waitFor(() => expect(callsTo(`GET ${articlePath}/comments`)).toHaveLength(1));
});

function deferred(route: string) {
  let answer!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (answer = resolve));
  on(route, () => response);
  return answer;
}

test('[add-article-polls#2.4] the vote button is disabled while the vote is sent', async () => {
  signedIn();
  withArticle(storedPoll());
  const answer = deferred(`POST ${votePath}`);
  await openArticle();

  await vote('Go');

  await waitFor(() => expect(button('Oy ver')!.disabled).toBe(true));
  fireEvent.click(button('Oy ver')!);
  expect(callsTo(`POST ${votePath}`)).toHaveLength(1);

  poll!.votes.anna = 11;
  answer(json(200, { poll: pollView('anna') }));

  await waitFor(() => expect(sectionText()).toContain('Senin oyun'));
});

test('[add-article-polls#2.4] the save button is disabled while the poll is saved', async () => {
  signedIn(jake);
  withArticle(null);
  deferred(`PUT ${pollPath}`);
  await openArticle();

  fireEvent.click(await findButton('Anket ekle'));
  type('Soru', QUESTION);
  type('Seçenek 1', 'Go');
  type('Seçenek 2', 'Rust');
  fireEvent.click(button('Anketi kaydet')!);

  await waitFor(() => expect(button('Anketi kaydet')!.disabled).toBe(true));
  fireEvent.click(button('Anketi kaydet')!);
  expect(callsTo(`PUT ${pollPath}`)).toHaveLength(1);
});

test('[add-article-polls#2.4] the management buttons are disabled while the poll is removed', async () => {
  signedIn(jake);
  withArticle(storedPoll());
  deferred(`DELETE ${pollPath}`);
  await openArticle();

  fireEvent.click(await findButton('Anketi kaldır'));

  await waitFor(() => expect(button('Anketi kaldır')!.disabled).toBe(true));
  expect(button('Anketi düzenle')!.disabled).toBe(true);
  fireEvent.click(button('Anketi kaldır')!);
  expect(callsTo(`DELETE ${pollPath}`)).toHaveLength(1);
});

// --- 2.5: yazdırma, koyu tema, kâğıt zemin ve telefon genişliği ---

// Bölümde kendi metni olan öğeler.
const textElements = () =>
  Array.from(section()!.querySelectorAll('*')).filter((element) =>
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

test('[add-article-polls#2.5] the poll is not printed', async () => {
  signedIn();
  withArticle(storedPoll());
  await openArticle();
  const poll = await findSection();

  expect(computedStyles(794, 'screen').displayed(poll)).toBe(true);
  expect(computedStyles(794, 'print').displayed(poll)).toBe(false);
});

test.each([
  ['dark theme', 'theme', 'dark'],
  ['paper background', 'paper', 'on'],
])('[add-article-polls#2.5] the poll is readable with the %s', async (_, key, value) => {
  localStorage.setItem('theme', 'light');
  localStorage.setItem(key, value);
  signedIn();
  withArticle(storedPoll());
  await openArticle();
  await findButton('Oy ver');
  expect(document.documentElement.getAttribute(`data-${key}`)).toBe(value);

  expectReadable();

  await vote('Go');
  await waitFor(() => expect(sectionText()).toContain('Senin oyun'));

  expectReadable();
});

const LONG_QUESTION = 'S'.repeat(200);
const LONG_OPTION = 'x'.repeat(100);

function expectWraps() {
  const poll = section()!;
  const holders = textElements().filter((element) => /S{200}|x{100}/.test(element.textContent!));
  expect(holders.length).toBeGreaterThanOrEqual(2);
  for (const element of holders) {
    const breaks =
      styleOf(element, 'overflow-wrap', { width: 360 }) === 'anywhere' ||
      /break-(all|word)/.test(styleOf(element, 'word-break', { width: 360 }) ?? '');
    expect(breaks, element.outerHTML).toBe(true);
    expect(styleOf(element, 'white-space', { width: 360 }) ?? 'normal').not.toMatch(
      /^(nowrap|pre)$/,
    );
  }
  // Hiçbir öğe 360 px ekrandaki içerik genişliğinden büyük sabit genişlik istemez.
  for (const element of [poll, ...poll.querySelectorAll('*')]) {
    for (const property of ['width', 'min-width']) {
      const size = styleOf(element, property, { width: 360 }) ?? '';
      const length = /^([\d.]+)(px|rem|em)$/.exec(size);
      const pixels = length ? Number(length[1]) * (length[2] === 'px' ? 1 : 16) : 0;
      expect(pixels, `${property}: ${element.outerHTML}`).toBeLessThanOrEqual(328);
    }
  }
}

test.each([
  ['before voting', {}],
  ['with results', { anna: 12 }],
])('[add-article-polls#2.5] long texts wrap at 360 px %s', async (_, votes) => {
  signedIn();
  withArticle({
    question: LONG_QUESTION,
    options: [
      { id: 11, text: LONG_OPTION },
      { id: 12, text: 'Rust' },
    ],
    votes,
  });
  await openArticle();
  await findSection(LONG_OPTION);

  expectWraps();
});
