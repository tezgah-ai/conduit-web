// add-comment-reports unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// src/api.ts'teki şikâyet çağrıları ve public/styles.css üzerinden erişir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dismissCommentReports, fetchCommentReports, reportComment } from '../src/api';
import { computedStyles, contrast } from './css-cascade';
import { styleOf } from './styles-cascade';

type Comment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  hidden: boolean;
  parentId: number | null;
  likesCount: number;
  liked: boolean;
  reported: boolean;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type Report = { commentId: number; reasons: Record<string, number> };

type ApiCall = { method: string; path: string; headers: Headers; body: unknown };

type Handler = () => Response | Promise<Response>;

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
  author: { username: 'jake', bio: null, image: null, following: false },
};

const comment = (
  id: number,
  body: string,
  username: string,
  { reported = false, parentId = null as number | null } = {},
): Comment => {
  const at = `2026-12-25T11:00:${String(id).padStart(2, '0')}.000Z`;
  return {
    id,
    body,
    createdAt: at,
    updatedAt: at,
    editedAt: null,
    hidden: false,
    parentId,
    likesCount: 0,
    liked: false,
    reported,
    author: { username, bio: null, image: null, following: false },
  };
};

const articlePath = `/api/articles/${dragon.slug}`;
const commentsPath = `${articlePath}/comments`;
const reportsPath = (id: number) => `${commentsPath}/${id}/reports`;
const listPath = `${articlePath}/comment-reports`;

const REASONS = ['Hakaret', 'Taciz', 'Spam', 'Diğer'];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = () => new Response(null, { status: 204 });

let calls: ApiCall[];
let routes: Record<string, Handler>;

function on(route: string, handler: Handler) {
  routes[route] = handler;
}

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const reportCalls = () => calls.filter((call) => /\/(comment-)?reports$/.test(call.path));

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
  return handler ? handler() : json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  calls = [];
  routes = {};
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

function signedIn(user = anna) {
  localStorage.setItem('jwtToken', user.token);
  on('GET /api/user', () => json(200, { user }));
}

// Sahte API: şikâyeti ve kapatmayı saklar.
function withArticle(
  initial: Comment[],
  { reports = [] as Report[], article = {} as Partial<typeof dragon> } = {},
) {
  const current = new Map(initial.map((item) => [item.id, item]));
  let open = [...reports];
  on(`GET ${articlePath}`, () => json(200, { article: { ...dragon, ...article } }));
  on(`GET ${commentsPath}`, () =>
    json(200, { comments: [...current.values()].sort((a, b) => b.id - a.id) }),
  );
  on(`GET ${listPath}`, () => json(200, { reports: open }));
  for (const { id } of initial) {
    on(`POST ${reportsPath(id)}`, () => {
      current.set(id, { ...current.get(id)!, reported: true });
      return json(201, { report: { reason: 'insult' } });
    });
    on(`DELETE ${reportsPath(id)}`, () => {
      open = open.filter((report) => report.commentId !== id);
      return noContent();
    });
  }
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
  await waitFor(() => expect(document.querySelector('.card-text')).not.toBeNull());
}

function cardOf(body: string) {
  const card = Array.from(document.querySelectorAll<HTMLElement>('.card:not(.comment-form)')).find(
    (element) => element.querySelector('.card-block')?.textContent?.trim() === body,
  );
  expect(card, `"${body}" yorum kartı`).toBeTruthy();
  return card!;
}

const textOf = (element: Element) => element.textContent!.replace(/\s+/g, ' ');

const buttonIn = (body: string, name: string) =>
  within(cardOf(body)).queryByRole<HTMLButtonElement>('button', { name });

async function findButton(body: string, name: string) {
  await waitFor(() => expect(buttonIn(body, name), `"${body}": ${name}`).not.toBeNull());
  return buttonIn(body, name)!;
}

const radioIn = (body: string, name: string) =>
  within(cardOf(body)).queryByRole<HTMLInputElement>('radio', { name });

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li'), (li) => li.textContent?.trim());

// Kartta, verilen metni taşıyan en içteki öğe ve onun içindeki metinli öğeler.
function textElements(card: Element, text: string): Element[] {
  const holders = [card, ...card.querySelectorAll('*')].filter(
    (element) =>
      textOf(element).includes(text) &&
      !Array.from(element.children).some((child) => textOf(child).includes(text)),
  );
  expect(holders.length, text).toBeGreaterThan(0);
  return holders
    .flatMap((holder) => [holder, ...holder.querySelectorAll('*')])
    .filter((element) =>
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
      ),
    );
}

// --- 2.1: API istemcisi ---

test('[add-comment-reports#2.1] reportComment posts the reason with the token', async () => {
  on(`POST ${reportsPath(7)}`, () => json(201, { report: { reason: 'spam' } }));

  const result = await reportComment(anna.token, dragon.slug, 7, 'spam');

  expect(result).toEqual({ ok: true });
  const sent = callsTo(`POST ${reportsPath(7)}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(sent[0].headers.get('Content-Type')).toBe('application/json');
  expect(sent[0].body).toEqual({ report: { reason: 'spam' } });
});

test('[add-comment-reports#2.1] reportComment translates "report already exists"', async () => {
  on(`POST ${reportsPath(7)}`, () => json(422, { errors: { report: ['already exists'] } }));

  const result = await reportComment(anna.token, dragon.slug, 7, 'insult');

  expect(result).toEqual({ ok: false, errors: ['Bu yorumu zaten şikâyet ettiniz'] });
});

test('[add-comment-reports#2.1] fetchCommentReports returns the reports of the article', async () => {
  const reports = [{ commentId: 7, reasons: { insult: 2, spam: 1 } }];
  on(`GET ${listPath}`, () => json(200, { reports }));

  const result = await fetchCommentReports(dragon.slug, jake.token);

  expect(result).toEqual({ ok: true, reports });
  expect(callsTo(`GET ${listPath}`)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-comment-reports#2.1] fetchCommentReports reports a server error', async () => {
  on(`GET ${listPath}`, () => new Response('Internal Server Error', { status: 500 }));

  const result = await fetchCommentReports(dragon.slug, jake.token);

  expect(result.ok).toBe(false);
});

test('[add-comment-reports#2.1] dismissCommentReports deletes the reports of the comment', async () => {
  on(`DELETE ${reportsPath(7)}`, noContent);

  const result = await dismissCommentReports(jake.token, dragon.slug, 7);

  expect(result).toEqual({ ok: true });
  const sent = callsTo(`DELETE ${reportsPath(7)}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

// --- 2.2: şikâyet etme ---

test('[add-comment-reports#2.2] the reader picks a reason and the card says it is reported', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob'), comment(2, 'ikinci', 'bob')]);
  await openArticle();

  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));

  for (const reason of REASONS) expect(radioIn('ilk', reason), reason).not.toBeNull();
  expect(buttonIn('ilk', 'Gönder')!.disabled).toBe(true);
  expect(buttonIn('ilk', 'Vazgeç')).not.toBeNull();

  fireEvent.click(radioIn('ilk', 'Hakaret')!);
  expect(buttonIn('ilk', 'Gönder')!.disabled).toBe(false);
  fireEvent.click(buttonIn('ilk', 'Gönder')!);

  await waitFor(() => expect(textOf(cardOf('ilk'))).toContain('Şikâyet edildi'));
  expect(buttonIn('ilk', 'Şikâyet Et')).toBeNull();
  expect(buttonIn('ilk', 'Gönder')).toBeNull();
  expect(buttonIn('ikinci', 'Şikâyet Et')).not.toBeNull();
  const sent = callsTo(`POST ${reportsPath(1)}`);
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({ report: { reason: 'insult' } });
  expect(sent[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(callsTo(`GET ${commentsPath}`)).toHaveLength(1);
});

test.each([
  ['Taciz', 'harassment'],
  ['Spam', 'spam'],
  ['Diğer', 'other'],
])('[add-comment-reports#2.2] %s is sent as %s', async (label, reason) => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob')]);
  await openArticle();

  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));
  fireEvent.click(radioIn('ilk', label)!);
  fireEvent.click(buttonIn('ilk', 'Gönder')!);

  await waitFor(() => expect(callsTo(`POST ${reportsPath(1)}`)).toHaveLength(1));
  expect(callsTo(`POST ${reportsPath(1)}`)[0].body).toEqual({ report: { reason } });
});

test('[add-comment-reports#2.2] cancelling closes the reasons without a request', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob')]);
  await openArticle();

  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));
  fireEvent.click(buttonIn('ilk', 'Vazgeç')!);

  await findButton('ilk', 'Şikâyet Et');
  for (const reason of REASONS) expect(radioIn('ilk', reason), reason).toBeNull();
  expect(buttonIn('ilk', 'Gönder')).toBeNull();
  expect(reportCalls()).toHaveLength(0);
});

test('[add-comment-reports#2.2] an already reported comment shows the state instead of the button', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob', { reported: true })]);
  await openArticle();

  await waitFor(() => expect(textOf(cardOf('ilk'))).toContain('Şikâyet edildi'));
  expect(buttonIn('ilk', 'Şikâyet Et')).toBeNull();
});

test('[add-comment-reports#2.2] a reply is reported with its own id, also on a closed article', async () => {
  signedIn();
  withArticle([comment(1, 'üst yorum', 'bob'), comment(2, 'cevap', 'carl', { parentId: 1 })], {
    article: { commentsClosed: true },
  });
  await openArticle();

  fireEvent.click(await findButton('cevap', 'Şikâyet Et'));
  fireEvent.click(radioIn('cevap', 'Spam')!);
  fireEvent.click(buttonIn('cevap', 'Gönder')!);

  await waitFor(() => expect(textOf(cardOf('cevap'))).toContain('Şikâyet edildi'));
  expect(callsTo(`POST ${reportsPath(2)}`)).toHaveLength(1);
  expect(buttonIn('üst yorum', 'Şikâyet Et')).not.toBeNull();
});

test('[add-comment-reports#2.1] a comment reported elsewhere lists the Turkish error', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob')]);
  on(`POST ${reportsPath(1)}`, () => json(422, { errors: { report: ['already exists'] } }));
  await openArticle();

  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));
  fireEvent.click(radioIn('ilk', 'Hakaret')!);
  fireEvent.click(buttonIn('ilk', 'Gönder')!);

  await waitFor(() => expect(errorMessages()).toEqual(['Bu yorumu zaten şikâyet ettiniz']));
});

test('[add-comment-reports#2.2] the owner of a comment gets no report button for it', async () => {
  signedIn();
  withArticle([comment(1, 'yorumum', 'anna'), comment(2, 'başkasının', 'bob')]);
  await openArticle();

  await findButton('başkasının', 'Şikâyet Et');
  expect(buttonIn('yorumum', 'Şikâyet Et')).toBeNull();
});

test('[add-comment-reports#2.2] the article author gets no report button', async () => {
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob')], {
    reports: [{ commentId: 1, reasons: { spam: 1 } }],
  });
  await openArticle();

  // Şikâyet satırı geldiğinde oturum ve liste yüklenmiştir.
  await waitFor(() => expect(textOf(cardOf('ilk'))).toContain('Şikâyet: Spam (1)'));
  expect(buttonIn('ilk', 'Şikâyet Et')).toBeNull();
});

test('[add-comment-reports#2.2] the button waits for the session', async () => {
  localStorage.setItem('jwtToken', anna.token);
  let answer!: (response: Response) => void;
  const session = new Promise<Response>((resolve) => (answer = resolve));
  on('GET /api/user', () => session);
  withArticle([comment(1, 'ilk', 'bob')]);
  await openArticle();

  expect(screen.queryByRole('button', { name: 'Şikâyet Et' })).toBeNull();

  answer(json(200, { user: anna }));

  await findButton('ilk', 'Şikâyet Et');
});

// --- 2.3: makale yazarının görünümü ---

test('[add-comment-reports#2.3] the author sees reasons and counts in a fixed order', async () => {
  signedIn(jake);
  withArticle([comment(1, 'şikâyetli', 'bob'), comment(2, 'temiz', 'carl')], {
    reports: [{ commentId: 1, reasons: { other: 1, spam: 1, harassment: 3, insult: 2 } }],
  });
  await openArticle();

  await waitFor(() =>
    expect(textOf(cardOf('şikâyetli'))).toContain(
      'Şikâyet: Hakaret (2), Taciz (3), Spam (1), Diğer (1)',
    ),
  );
  expect(buttonIn('şikâyetli', 'Şikâyeti Kapat')).not.toBeNull();
  expect(textOf(cardOf('temiz'))).not.toContain('Şikâyet:');
  expect(buttonIn('temiz', 'Şikâyeti Kapat')).toBeNull();
  expect(callsTo(`GET ${listPath}`)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test('[add-comment-reports#2.3] dismissing removes the line without reloading and keeps the card', async () => {
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob'), comment(2, 'ikinci', 'carl')], {
    reports: [
      { commentId: 1, reasons: { insult: 2, spam: 1 } },
      { commentId: 2, reasons: { other: 1 } },
    ],
  });
  await openArticle();

  fireEvent.click(await findButton('ilk', 'Şikâyeti Kapat'));

  await waitFor(() => expect(textOf(cardOf('ilk'))).not.toContain('Şikâyet:'));
  expect(buttonIn('ilk', 'Şikâyeti Kapat')).toBeNull();
  expect(textOf(cardOf('ikinci'))).toContain('Şikâyet: Diğer (1)');
  expect(callsTo(`DELETE ${reportsPath(1)}`)).toHaveLength(1);
  expect(callsTo(`GET ${commentsPath}`)).toHaveLength(1);
});

test.each([
  ['the comment owner', anna],
  ['a visitor', null],
])('[add-comment-reports#2.3] %s neither loads nor sees the reports', async (_, user) => {
  if (user) signedIn(user);
  withArticle([comment(1, 'ilk', 'anna'), comment(2, 'ikinci', 'bob')], {
    reports: [{ commentId: 1, reasons: { insult: 1 } }],
  });
  await openArticle();
  // Oturumlu okuyucuda düğme geldiğinde oturum yüklenmiştir.
  if (user) await findButton('ikinci', 'Şikâyet Et');

  expect(textOf(document.body)).not.toContain('Şikâyet:');
  expect(screen.queryByRole('button', { name: 'Şikâyeti Kapat' })).toBeNull();
  expect(callsTo(`GET ${listPath}`)).toHaveLength(0);
  if (!user) expect(screen.queryByRole('button', { name: 'Şikâyet Et' })).toBeNull();
});

// --- 2.4: koyu tema ve telefon genişliği ---

function expectReadable(body: string, texts: string[]) {
  const styles = computedStyles();
  for (const text of texts) {
    for (const element of textElements(cardOf(body), text)) {
      expect(
        contrast(styles.color(element), styles.visibleBackground(element)),
        element.outerHTML,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
}

test('[add-comment-reports#2.4] the report form and state are readable in the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  signedIn();
  withArticle([comment(1, 'ilk', 'bob'), comment(2, 'ikinci', 'bob', { reported: true })]);
  await openArticle();

  const open = await findButton('ilk', 'Şikâyet Et');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expectReadable('ilk', ['Şikâyet Et']);
  expectReadable('ikinci', ['Şikâyet edildi']);

  fireEvent.click(open);
  fireEvent.click(radioIn('ilk', 'Hakaret')!);

  expectReadable('ilk', [...REASONS, 'Gönder', 'Vazgeç']);
});

test('[add-comment-reports#2.4] the report line of the author is readable in the dark theme', async () => {
  localStorage.setItem('theme', 'dark');
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob')], {
    reports: [{ commentId: 1, reasons: { insult: 2, spam: 1 } }],
  });
  await openArticle();
  await findButton('ilk', 'Şikâyeti Kapat');

  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expectReadable('ilk', ['Şikâyet: Hakaret (2), Spam (1)', 'Şikâyeti Kapat']);
});

// Öğe ve karta kadar olan ataları 360 px ekrandan geniş bir sabit genişlik istemez.
function expectFits(element: Element, card: Element) {
  for (let node: Element | null = element; node && node !== card; node = node.parentElement) {
    for (const property of ['width', 'min-width']) {
      const value = styleOf(node, property, { width: 360 }) ?? '';
      const length = /^([\d.]+)(px|rem|em)$/.exec(value);
      const pixels = length ? Number(length[1]) * (length[2] === 'px' ? 1 : 16) : 0;
      expect(pixels, `${property}: ${node.outerHTML}`).toBeLessThanOrEqual(328);
    }
  }
}

test('[add-comment-reports#2.4] at 360 px the reasons and buttons wrap instead of overflowing', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob')]);
  await openArticle();
  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));

  const card = cardOf('ilk');
  const controls: Element[] = [
    ...REASONS.map((reason) => radioIn('ilk', reason)!),
    buttonIn('ilk', 'Gönder')!,
    buttonIn('ilk', 'Vazgeç')!,
  ];

  for (const control of controls) {
    expectFits(control, card);
    for (let node = control.parentElement; node && node !== card; node = node.parentElement) {
      // Birden çok seçeneği ya da düğmeyi dizen satır alta sarılabilmelidir.
      if (controls.filter((item) => node!.contains(item)).length < 2) continue;
      const display = styleOf(node, 'display', { width: 360 }) ?? '';
      if (/flex/.test(display)) {
        const wraps =
          /^wrap/.test(styleOf(node, 'flex-wrap', { width: 360 }) ?? '') ||
          /^column/.test(styleOf(node, 'flex-direction', { width: 360 }) ?? '') ||
          /\bwrap\b|column/.test(styleOf(node, 'flex-flow', { width: 360 }) ?? '');
        expect(wraps, node.outerHTML).toBe(true);
      }
      expect(styleOf(node, 'white-space', { width: 360 }) ?? 'normal').not.toMatch(/^(nowrap|pre)$/);
    }
  }
});

test('[add-comment-reports#2.4] at 360 px the report line of the author wraps', async () => {
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob')], {
    reports: [{ commentId: 1, reasons: { insult: 12, harassment: 11, spam: 10, other: 13 } }],
  });
  await openArticle();
  await findButton('ilk', 'Şikâyeti Kapat');
  const card = cardOf('ilk');

  for (const element of textElements(card, 'Şikâyet: Hakaret (12)')) {
    expectFits(element, card);
    expect(styleOf(element, 'white-space', { width: 360 }) ?? 'normal').not.toMatch(
      /^(nowrap|pre)$/,
    );
  }
});

// --- 2.5: liste alınamazsa ve yazdırma ---

test('[add-comment-reports#2.5] comments stay when the report list cannot be loaded', async () => {
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob'), comment(2, 'ikinci', 'carl')]);
  on(`GET ${listPath}`, () => new Response('Internal Server Error', { status: 500 }));
  await openArticle();

  await waitFor(() => expect(callsTo(`GET ${listPath}`)).toHaveLength(1));
  // Hata cevabının işlenmesi beklenir.
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(cardOf('ilk')).toBeTruthy();
  expect(cardOf('ikinci')).toBeTruthy();
  expect(buttonIn('ilk', 'Gizle')).not.toBeNull();
  expect(textOf(document.body)).not.toContain('Şikâyet:');
  expect(screen.queryByRole('button', { name: 'Şikâyeti Kapat' })).toBeNull();
});

// `display` atalardan birinde `none` ise öğe basılmaz.
function printed(element: Element) {
  const styles = computedStyles(794, 'print');
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (styles.value(node, 'display') === 'none') return false;
  }
  return styles.value(element, 'visibility') !== 'hidden';
}

test('[add-comment-reports#2.5] the report buttons and reasons are not printed', async () => {
  signedIn();
  withArticle([comment(1, 'ilk', 'bob'), comment(2, 'ikinci', 'bob')]);
  await openArticle();
  fireEvent.click(await findButton('ilk', 'Şikâyet Et'));

  for (const element of [
    ...REASONS.map((reason) => radioIn('ilk', reason)!),
    buttonIn('ilk', 'Gönder')!,
    buttonIn('ilk', 'Vazgeç')!,
    buttonIn('ikinci', 'Şikâyet Et')!,
  ]) {
    expect(printed(element), element.outerHTML).toBe(false);
  }
});

test('[add-comment-reports#2.5] the report line and dismiss button are not printed', async () => {
  signedIn(jake);
  withArticle([comment(1, 'ilk', 'bob')], {
    reports: [{ commentId: 1, reasons: { insult: 1 } }],
  });
  await openArticle();
  const dismiss = await findButton('ilk', 'Şikâyeti Kapat');

  expect(printed(dismiss)).toBe(false);
  for (const element of textElements(cardOf('ilk'), 'Şikâyet: Hakaret (1)')) {
    expect(printed(element), element.outerHTML).toBe(false);
  }
});
