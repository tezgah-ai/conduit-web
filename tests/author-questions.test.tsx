// add-author-questions unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Görünürlük ve yerleşim, public/styles.css'in DOM'a uygulanmasıyla
// (./css-cascade) doğrulanır.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const DESCRIPTION = 'Cevaplanırsa sorunuz kullanıcı adınızla birlikte bu profilde görünür.';
const SENT = 'Sorunuz gönderildi';
const PENDING_TITLE = 'Bekleyen sorular';
const ANSWERED_TITLE = 'Sorular ve cevaplar';
const MORE = 'Daha fazla soru göster';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null as string | null,
  image: null as string | null,
  token: 'jake.payload.signature',
  hideCovers: false,
  acceptsQuestions: true,
  notificationPreferences: {
    follow: true,
    comment: true,
    reply: true,
    mention: true,
    favorite: true,
    article: true,
    announcement: true,
  },
};

type Question = {
  id: number;
  author: string;
  asker: string;
  body: string;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
};

const CREATED = '2026-12-25T12:00:00.000Z';

const pendingQuestion = (id: number, body: string, asker = 'veli'): Question => ({
  id,
  author: 'jake',
  asker,
  body,
  answer: null,
  createdAt: CREATED,
  answeredAt: null,
});

const answeredQuestion = (
  id: number,
  author: string,
  body: string,
  answer: string,
  asker = 'veli',
): Question => ({
  id,
  author,
  asker,
  body,
  answer,
  createdAt: CREATED,
  answeredAt: '2026-12-26T12:00:00.000Z',
});

type ApiCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: any;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const failure = (status: number, field: string, message: string) =>
  json(status, { errors: { [field]: [message] } });

let calls: ApiCall[];
let account: typeof jake;
// Sunucudaki sorular; dizideki sıra listelerin sırasıdır.
let questions: Question[];
// Soru almayı kapatan ve oturum sahibinin engellediği kullanıcılar.
let closed: Set<string>;
let blocked: Set<string>;
// Verilirse `POST /api/questions` cevabını bu belirler.
let rejection: (() => Response) | null;
let notifications: unknown[];

const profileOf = (username: string) => ({
  username,
  bio: null,
  image: null,
  following: false,
  followersCount: 1,
  blocking: blocked.has(username),
  acceptsQuestions: username === account.username ? account.acceptsQuestions : !closed.has(username),
});

const present = ({ author: _author, asker, ...question }: Question) => ({
  ...question,
  asker: { username: asker, bio: null, image: null, following: false },
});

function list(items: Question[], query: URLSearchParams) {
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('offset') ?? 0);
  return json(200, {
    questions: items.slice(offset, offset + limit).map(present),
    questionsCount: items.length,
  });
}

function answerApi(call: ApiCall): Response {
  const { method, path, query, body, headers } = call;
  const signedIn = headers.get('Authorization') === `Token ${jake.token}`;
  const unauthorized = () => failure(401, 'token', 'is missing');

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags' || path === '/api/tags/muted') return json(200, { tags: [] });
  if (path === '/api/user') {
    if (!signedIn) return unauthorized();
    if (method === 'PUT') account = { ...account, ...body.user };
    return json(200, { user: account });
  }
  if (path === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (path === '/api/notifications') {
    return json(200, {
      notifications,
      notificationsCount: notifications.length,
      unreadCount: notifications.length,
    });
  }
  if (path === '/api/notifications/read') return json(200, { unreadCount: 0 });
  if (path === '/api/announcements/latest') return json(200, { announcement: null });

  const profile = /^\/api\/profiles\/([^/]+)(\/article-years)?$/.exec(path);
  if (profile) {
    if (profile[2]) return json(200, { years: [] });
    return json(200, { profile: profileOf(decodeURIComponent(profile[1])) });
  }

  if (method === 'GET' && path === '/api/questions/pending') {
    if (!signedIn) return unauthorized();
    return list(
      questions.filter((item) => item.author === account.username && item.answer === null),
      query,
    );
  }
  if (method === 'GET' && path === '/api/questions') {
    const author = query.get('author');
    return list(
      questions.filter((item) => item.author === author && item.answer !== null),
      query,
    );
  }
  // API gibi: kenar boşluklarını atar ve doğrular.
  if (method === 'POST' && path === '/api/questions') {
    if (!signedIn) return unauthorized();
    if (rejection) return rejection();
    const text = String(body?.question?.body ?? '').trim();
    if (!text) return failure(422, 'body', "can't be blank");
    if (text.length > 280) {
      return failure(422, 'body', 'is too long (maximum is 280 characters)');
    }
    const created: Question = {
      ...pendingQuestion(100, text, account.username),
      author: body.question.author,
    };
    questions.push(created);
    return json(201, { question: { id: created.id, body: text, createdAt: created.createdAt } });
  }
  const single = /^\/api\/questions\/(\d+)$/.exec(path);
  if (single) {
    if (!signedIn) return unauthorized();
    const found = questions.find(
      (item) => item.id === Number(single[1]) && item.author === account.username,
    );
    if (!found) return failure(404, 'question', 'not found');
    if (method === 'PUT') {
      found.answer = String(body?.question?.answer ?? '').trim();
      found.answeredAt = '2026-12-27T12:00:00.000Z';
      // En son cevaplanan önce listelenir.
      questions = [found, ...questions.filter((item) => item !== found)];
      return json(200, { question: present(found) });
    }
    if (method === 'DELETE') {
      questions = questions.filter((item) => item !== found);
      return new Response(null, { status: 204 });
    }
  }
  return failure(404, 'resource', 'not found');
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  return answerApi(call);
}

beforeEach(() => {
  calls = [];
  account = { ...jake };
  questions = [];
  closed = new Set();
  blocked = new Set();
  rejection = null;
  notifications = [];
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

const signIn = () => localStorage.setItem('jwtToken', jake.token);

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

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

async function openProfile(path: string) {
  await openApp(path);
  await waitFor(() => expect(document.querySelector('.profile-page .user-info')).not.toBeNull());
  await settle();
}

const callsTo = (method: string, path: string | RegExp) =>
  calls.filter(
    (call) =>
      call.method === method &&
      (typeof path === 'string' ? call.path === path : path.test(call.path)),
  );

const askButton = () => screen.queryByRole('button', { name: 'Soru sor' });
const questionField = () =>
  document.querySelector<HTMLTextAreaElement>('textarea[name="question"]');
const sendButton = () => screen.getByRole('button', { name: 'Soruyu Gönder' });
const pendingItems = () => Array.from(document.querySelectorAll<HTMLElement>('.pending-question'));
const answeredItems = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.answered-question'));
const moreButton = () => screen.queryByRole('button', { name: MORE });
const deleteButtons = () => screen.queryAllByRole('button', { name: 'Soruyu Sil' });
const heading = (name: string) => screen.queryByRole('heading', { name });

const buttonIn = (element: Element, name: string) =>
  Array.from(element.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === name,
  )!;

// Kalan bekleyen soruları yükleyen butonun adı spec'te yazmaz: profil sayfasındaki, adı bilinen
// butonların dışında kalan butondur.
const loadRestButtons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.profile-page button')).filter(
    (button) =>
      !['Cevapla', 'Soruyu Sil', 'Duyuru Yayımla'].includes(button.textContent?.trim() ?? '') &&
      computedStyles().displayed(button),
  );

const errorTexts = () =>
  Array.from(document.querySelectorAll('.profile-page .error-messages li'))
    .filter((item) => computedStyles().displayed(item))
    .map((item) => item.textContent?.trim());

async function openQuestionForm(username = 'anna') {
  signIn();
  await openProfile(`/profile/${username}`);
  await waitFor(() => expect(askButton()).not.toBeNull());
  fireEvent.click(askButton()!);
  await waitFor(() => expect(questionField()).not.toBeNull());
}

function send(text: string) {
  fireEvent.change(questionField()!, { target: { value: text } });
  fireEvent.click(sendButton());
}

// --- 2.1: soru butonu, form ve hata mesajları ---

test('[add-author-questions#2.1] the button opens the field, the send button and the description', async () => {
  signIn();
  await openProfile('/profile/anna');
  await waitFor(() => expect(askButton()).not.toBeNull());
  expect(computedStyles().displayed(askButton()!)).toBe(true);
  expect(questionField()).toBeNull();

  fireEvent.click(askButton()!);

  await waitFor(() => expect(questionField()).not.toBeNull());
  expect(computedStyles().displayed(questionField()!)).toBe(true);
  expect(computedStyles().displayed(sendButton())).toBe(true);
  expect(computedStyles().displayed(screen.getByText(DESCRIPTION))).toBe(true);
});

test('[add-author-questions#2.1] sending posts the question and replaces the field with a confirmation', async () => {
  await openQuestionForm();

  send('Hangi editör?');

  await waitFor(() => expect(screen.queryByText(SENT)).not.toBeNull());
  expect(computedStyles().displayed(screen.getByText(SENT))).toBe(true);
  expect(questionField()).toBeNull();
  const posts = callsTo('POST', '/api/questions');
  expect(posts).toHaveLength(1);
  expect(posts[0].body.question.author).toBe('anna');
  expect(posts[0].body.question.body.trim()).toBe('Hangi editör?');
  expect(posts[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(posts[0].headers.get('Content-Type')).toBe('application/json');
});

test.each([
  ['the own profile', '/profile/jake', true],
  ['a signed-out visitor', '/profile/anna', false],
  ['a blocked author', '/profile/blocked-author', true],
  ['an author who does not accept questions', '/profile/closed-author', true],
])('[add-author-questions#2.1] there is no ask button for %s', async (_name, path, signedIn) => {
  blocked.add('blocked-author');
  closed.add('closed-author');
  if (signedIn) signIn();

  await openProfile(path);
  if (signedIn) await waitFor(() => expect(callsTo('GET', '/api/user').length).toBeGreaterThan(0));
  await settle();

  expect(askButton()).toBeNull();
  expect(questionField()).toBeNull();
});

test.each([
  [422, 'question', 'already pending', 'Bu yazarda cevap bekleyen bir sorunuz var'],
  [403, 'question', 'blocked', 'Bu yazara soru soramazsınız'],
  [403, 'question', 'not accepted', 'Bu yazar soru almıyor'],
  [422, 'body', "can't be blank", 'Metin boş bırakılamaz'],
  [422, 'body', 'is too long (maximum is 280 characters)', 'Metin en fazla 280 karakter olabilir'],
])(
  '[add-author-questions#2.1] a %i %s "%s" rejection is shown in Turkish and the text is kept',
  async (status, field, message, sentence) => {
    rejection = () => failure(status, field, message);
    await openQuestionForm();

    send('ikinci');

    await waitFor(() => expect(errorTexts()).toContain(sentence));
    expect(questionField()!.value).toBe('ikinci');
    expect(screen.queryByText(SENT)).toBeNull();
  },
);

// --- 2.2: kendi profilinde bekleyen sorular ---

async function openOwnProfile(expectedPending: number) {
  signIn();
  await openProfile('/profile/jake');
  await waitFor(() => expect(pendingItems()).toHaveLength(expectedPending));
}

test('[add-author-questions#2.2] a pending question shows the asker, the text and both actions', async () => {
  questions = [pendingQuestion(7, 'Hangi editör?')];

  await openOwnProfile(1);

  const [item] = pendingItems();
  expect(computedStyles().displayed(screen.getByRole('heading', { name: PENDING_TITLE }))).toBe(
    true,
  );
  expect(computedStyles().displayed(item)).toBe(true);
  expect(item.textContent).toContain('veli');
  expect(item.textContent).toContain('Hangi editör?');
  expect(item.querySelector('textarea[name="answer"]')).not.toBeNull();
  expect(buttonIn(item, 'Cevapla')).toBeDefined();
  expect(buttonIn(item, 'Soruyu Sil')).toBeDefined();
});

test('[add-author-questions#2.2] there is no pending section without a pending question', async () => {
  signIn();
  await openProfile('/profile/jake');
  await waitFor(() =>
    expect(callsTo('GET', '/api/questions/pending').length).toBeGreaterThan(0),
  );
  await settle();

  expect(heading(PENDING_TITLE)).toBeNull();
  expect(pendingItems()).toHaveLength(0);
});

test('[add-author-questions#2.2] answering moves only that question to the answered list', async () => {
  questions = [pendingQuestion(7, 'Hangi editör?'), pendingQuestion(8, 'Hangi dil?', 'ayse')];
  await openOwnProfile(2);
  const item = pendingItems().find((element) => element.textContent?.includes('Hangi editör?'))!;

  fireEvent.change(item.querySelector('textarea[name="answer"]')!, { target: { value: 'Vim.' } });
  fireEvent.click(buttonIn(item, 'Cevapla'));

  await waitFor(() => expect(pendingItems()).toHaveLength(1));
  expect(pendingItems()[0].textContent).toContain('Hangi dil?');
  await waitFor(() => expect(answeredItems()).toHaveLength(1));
  expect(answeredItems()[0].textContent).toContain('Hangi editör?');
  expect(answeredItems()[0].textContent).toContain('Vim.');
  const puts = callsTo('PUT', /^\/api\/questions\//);
  expect(puts.map((call) => call.path)).toEqual(['/api/questions/7']);
  expect(puts[0].body.question.answer.trim()).toBe('Vim.');
  expect(puts[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-author-questions#2.2] deleting a pending question removes it and the empty section', async () => {
  questions = [pendingQuestion(7, 'Hangi editör?')];
  await openOwnProfile(1);

  fireEvent.click(buttonIn(pendingItems()[0], 'Soruyu Sil'));

  await waitFor(() => expect(pendingItems()).toHaveLength(0));
  expect(heading(PENDING_TITLE)).toBeNull();
  const deletes = callsTo('DELETE', /^\/api\/questions\//);
  expect(deletes.map((call) => call.path)).toEqual(['/api/questions/7']);
  expect(deletes[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

const manyPending = (count: number) =>
  Array.from({ length: count }, (_, index) => pendingQuestion(index + 1, `Soru no ${index + 1}.`));

test('[add-author-questions#2.2] a button loads the pending questions after the first 20', async () => {
  questions = manyPending(25);
  await openOwnProfile(20);
  expect(loadRestButtons()).toHaveLength(1);

  fireEvent.click(loadRestButtons()[0]);

  await waitFor(() => expect(pendingItems()).toHaveLength(25));
  for (const { body } of questions) {
    expect(pendingItems().filter((item) => item.textContent?.includes(body))).toHaveLength(1);
  }
  expect(loadRestButtons()).toHaveLength(0);
});

test('[add-author-questions#2.2] 20 pending questions need no load button', async () => {
  questions = manyPending(20);

  await openOwnProfile(20);
  await settle();

  expect(loadRestButtons()).toHaveLength(0);
});

// --- 2.3: profildeki sorular ve cevaplar ---

async function openAnswered(path: string, expected: number) {
  await openProfile(path);
  await waitFor(() => expect(answeredItems()).toHaveLength(expected));
}

test('[add-author-questions#2.3] a visitor sees the question, the answer and a link to the asker', async () => {
  questions = [answeredQuestion(7, 'anna', 'Hangi editör?', 'Vim.')];

  await openAnswered('/profile/anna', 1);

  const [item] = answeredItems();
  expect(computedStyles().displayed(screen.getByRole('heading', { name: ANSWERED_TITLE }))).toBe(
    true,
  );
  expect(computedStyles().displayed(item)).toBe(true);
  expect(item.textContent).toContain('Hangi editör?');
  expect(item.textContent).toContain('Vim.');
  expect(item.querySelector('a[href="/profile/veli"]')?.textContent).toContain('veli');
  expect(deleteButtons()).toHaveLength(0);
});

test('[add-author-questions#2.3] a signed-in reader who is not the author cannot delete', async () => {
  questions = [answeredQuestion(7, 'anna', 'Hangi editör?', 'Vim.')];
  signIn();

  await openAnswered('/profile/anna', 1);

  expect(deleteButtons()).toHaveLength(0);
});

test('[add-author-questions#2.3] the author deletes an answered question', async () => {
  questions = [answeredQuestion(7, 'jake', 'Hangi editör?', 'Vim.')];
  signIn();
  await openAnswered('/profile/jake', 1);
  await waitFor(() => expect(deleteButtons()).toHaveLength(1));

  fireEvent.click(buttonIn(answeredItems()[0], 'Soruyu Sil'));

  await waitFor(() => expect(answeredItems()).toHaveLength(0));
  expect(heading(ANSWERED_TITLE)).toBeNull();
  expect(callsTo('DELETE', /^\/api\/questions\//).map((call) => call.path)).toEqual([
    '/api/questions/7',
  ]);
});

test('[add-author-questions#2.3] a profile without an answered question has no section', async () => {
  await openProfile('/profile/anna');
  await waitFor(() => expect(callsTo('GET', '/api/questions').length).toBeGreaterThan(0));
  await settle();

  expect(heading(ANSWERED_TITLE)).toBeNull();
  expect(answeredItems()).toHaveLength(0);
});

test('[add-author-questions#2.3] the section is only on the articles tab', async () => {
  questions = [answeredQuestion(7, 'anna', 'Hangi editör?', 'Vim.')];
  await openAnswered('/profile/anna', 1);

  fireEvent.click(screen.getByRole('link', { name: 'Favori Makaleler' }));

  await waitFor(() => expect(answeredItems()).toHaveLength(0));
  expect(heading(ANSWERED_TITLE)).toBeNull();
});

const manyAnswered = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    answeredQuestion(index + 1, 'anna', `Soru no ${index + 1}.`, `Cevap ${index + 1}.`),
  );

test('[add-author-questions#2.3] three answers are shown first and the button adds the rest', async () => {
  questions = manyAnswered(4);
  await openAnswered('/profile/anna', 3);
  expect(moreButton()).not.toBeNull();

  fireEvent.click(moreButton()!);

  await waitFor(() => expect(answeredItems()).toHaveLength(4));
  expect(moreButton()).toBeNull();
});

test('[add-author-questions#2.3] three answers need no more button', async () => {
  questions = manyAnswered(3);

  await openAnswered('/profile/anna', 3);
  await settle();

  expect(moreButton()).toBeNull();
});

test('[add-author-questions#2.3] answers beyond the first 20 can be reached', async () => {
  questions = manyAnswered(25);
  await openAnswered('/profile/anna', 3);

  for (let clicks = 0; clicks < 22 && moreButton(); clicks++) {
    fireEvent.click(moreButton()!);
    await settle();
  }

  await waitFor(() => expect(answeredItems()).toHaveLength(25));
  for (const { body } of questions) {
    expect(answeredItems().filter((item) => item.textContent?.includes(body))).toHaveLength(1);
  }
  expect(moreButton()).toBeNull();
});

function inherited(
  styles: ReturnType<typeof computedStyles>,
  element: Element,
  ...properties: string[]
) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const property of properties) {
      const value = styles.value(node, property);
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

// `.answered-question` içinde metni doğrudan taşıyan öğe.
function holder(text: string) {
  const found = answeredItems()
    .flatMap((item) => [item, ...Array.from(item.querySelectorAll<HTMLElement>('*'))])
    .find((element) =>
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(text),
      ),
    );
  expect(found, `"${text}" metnini taşıyan öğe`).toBeDefined();
  return found!;
}

// Ekranda görünen satırlar: korunmayan boşluklar tek boşluk olur, `<br>` ve bloklar satır açar.
function renderedLines(styles: ReturnType<typeof computedStyles>, element: Element): string {
  return Array.from(element.childNodes, (node) => {
    if (node instanceof Element) {
      if (node.tagName === 'BR') return '\n';
      const inner = renderedLines(styles, node);
      return node.matches('p, div, li') ? `\n${inner}\n` : inner;
    }
    const text = node.textContent ?? '';
    const space = inherited(styles, element, 'white-space') ?? 'normal';
    return /^(pre|pre-wrap|pre-line|break-spaces)\b/.test(space) ? text : text.replace(/\s+/g, ' ');
  }).join('');
}

test('[add-author-questions#2.3] the question and the answer are plain text', async () => {
  questions = [answeredQuestion(7, 'anna', '<b>ara</b>', '**kalın** <i>eğik</i>')];

  await openAnswered('/profile/anna', 1);

  const [item] = answeredItems();
  expect(item.textContent).toContain('<b>ara</b>');
  expect(item.textContent).toContain('**kalın** <i>eğik</i>');
  expect(item.querySelector('b, i, strong, em')).toBeNull();
});

test('[add-author-questions#2.3] line breaks are preserved', async () => {
  questions = [answeredQuestion(7, 'anna', 'ilk satır\nikinci satır', 'üst\nalt satır')];

  await openAnswered('/profile/anna', 1);

  const lines = renderedLines(computedStyles(), answeredItems()[0]);
  expect(lines).toMatch(/ilk satır[ \t]*\n\s*ikinci satır/);
  expect(lines).toMatch(/üst[ \t]*\n\s*alt satır/);
});

test.each(['light', 'dark'])(
  '[add-author-questions#2.3] the question and the answer are readable in the %s theme',
  async (theme) => {
    questions = [answeredQuestion(7, 'anna', 'Hangi editör?', 'Vim kullanıyorum.')];
    await openAnswered('/profile/anna', 1);
    document.documentElement.setAttribute('data-theme', theme);

    const styles = computedStyles();
    for (const text of ['Hangi editör?', 'Vim kullanıyorum.']) {
      const element = holder(text);
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
      ).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test('[add-author-questions#2.3] long words wrap on a 360 px screen', async () => {
  const body = 's'.repeat(280);
  const answer = 'c'.repeat(1000);
  questions = [answeredQuestion(7, 'anna', body, answer)];

  await openAnswered('/profile/anna', 1);

  const styles = computedStyles(360);
  for (const text of [body, answer]) {
    const element = holder(text);
    expect(
      /anywhere|break-word/.test(
        inherited(styles, element, 'overflow-wrap', 'word-wrap') ?? '',
      ) || /break-all|break-word/.test(inherited(styles, element, 'word-break') ?? ''),
    ).toBe(true);
    expect(inherited(styles, element, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
  }
  const [item] = answeredItems();
  for (const part of [item, ...Array.from(item.querySelectorAll('*'))]) {
    expect(styles.fixedWidth(part, 'width'), part.tagName).toBeLessThanOrEqual(328);
    expect(styles.fixedWidth(part, 'min-width'), part.tagName).toBeLessThanOrEqual(328);
  }
});

// --- 2.4: ayarlardaki onay kutusu ---

const checkbox = () =>
  screen.getByRole('checkbox', { name: 'Okurlardan soru al' }) as HTMLInputElement;
const userPuts = () => callsTo('PUT', '/api/user');

async function openSettings(acceptsQuestions = true) {
  account = { ...jake, acceptsQuestions };
  signIn();
  await openApp('/settings');
  await waitFor(() =>
    expect(document.querySelector('.settings-page input[name="username"]')).not.toBeNull(),
  );
}

async function save() {
  const before = userPuts().length;
  fireEvent.click(screen.getByRole('button', { name: 'Ayarları Kaydet' }));
  await waitFor(() => expect(userPuts()).toHaveLength(before + 1));
  await settle();
}

test.each([true, false])(
  '[add-author-questions#2.4] the box opens with the account value %s',
  async (value) => {
    await openSettings(value);

    expect(checkbox().getAttribute('name')).toBe('acceptsQuestions');
    expect(checkbox().checked).toBe(value);
    expect(computedStyles().displayed(checkbox())).toBe(true);
  },
);

test.each([
  [true, false],
  [false, true],
])(
  '[add-author-questions#2.4] changing the box from %s saves %s',
  async (before, after) => {
    await openSettings(before);

    fireEvent.click(checkbox());
    await save();

    expect(userPuts()[0].body.user.acceptsQuestions).toBe(after);
    expect(checkbox().checked).toBe(after);
  },
);

test('[add-author-questions#2.4] an untouched box is not sent', async () => {
  await openSettings(true);
  expect(checkbox().checked).toBe(true);
  // Tercih, form açıkken başka bir cihazda kapatılmıştır.
  account = { ...account, acceptsQuestions: false };

  await save();

  expect(userPuts()[0].body.user).not.toHaveProperty('acceptsQuestions');
  expect(account.acceptsQuestions).toBe(false);
});

// --- 2.5: bildirimler sayfası ---

test.each([
  ['question', 'veli size bir soru sordu', '/profile/jake'],
  ['answer', 'veli sorunuzu cevapladı', '/profile/veli'],
])(
  '[add-author-questions#2.5] a %s notification reads "%s" and leads to %s',
  async (type, sentence, target) => {
    notifications = [
      {
        id: 1,
        type,
        actor: { username: 'veli', image: null },
        article: null,
        createdAt: CREATED,
        read: false,
      },
    ];
    signIn();
    await openApp('/notifications');
    await waitFor(() => expect(document.querySelector('.notification-item')).not.toBeNull());

    const link = document.querySelector('.notification-item a')!;
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe(sentence);
    expect(link.getAttribute('href')).toBe(target);

    fireEvent.click(link);

    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(target));
  },
);
