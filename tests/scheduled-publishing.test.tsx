// add-scheduled-publishing unit test'leri. Uygulamaya yalnızca <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Tarayıcının saat dilimi TZ ile verilir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Article = {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  draft: boolean;
  publishAt: string | null;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

type ApiCall = {
  method: string;
  path: string;
  body: string;
};

type Handler = (call: ApiCall) => Response;

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
};

const published: Article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00Z',
  updatedAt: '2026-12-25T10:00:00Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const unscheduled: Article = {
  ...published,
  slug: 'unfinished-story',
  title: 'Unfinished story',
  draft: true,
};

const scheduled: Article = {
  ...unscheduled,
  slug: 'story-for-later',
  title: 'Story for later',
  publishAt: '2099-01-15T12:30:00Z',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const notFound = () => json(404, { errors: { article: ['not found'] } });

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
    body: typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : '',
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : notFound();
}

const ZONED = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

// Gerçek API'nin kuralı: `null` ve gönderilmeyen alan hata değildir.
const invalidPublishAt = (sent: any, isPublished: boolean) =>
  sent.publishAt !== undefined &&
  sent.publishAt !== null &&
  (typeof sent.publishAt !== 'string' ||
    !ZONED.test(sent.publishAt) ||
    !(Date.parse(sent.publishAt) > Date.now()) ||
    sent.draft === false ||
    isPublished);

const rejected = () => json(422, { errors: { publishAt: ['is invalid'] } });

const utc = (value: string) => new Date(value).toISOString().replace('.000Z', 'Z');

function apply(current: Article, sent: any): Article {
  const next: Article = { ...current, ...sent };
  if (typeof sent.publishAt === 'string') {
    next.publishAt = utc(sent.publishAt);
    next.draft = true;
  }
  if (sent.draft === false) next.publishAt = null;
  return next;
}

let stored: Article;

// Sahte API: tek bir makaleyi saklar.
function withArticle(initial: Article) {
  stored = { ...initial };
  const path = `/api/articles/${initial.slug}`;
  on(`GET ${path}`, () => json(200, { article: stored }));
  on(`PUT ${path}`, (call) => {
    const sent = JSON.parse(call.body).article;
    if (invalidPublishAt(sent, !stored.draft)) return rejected();
    stored = apply(stored, sent);
    return json(200, { article: stored });
  });
  on(`GET ${path}/comments`, () => json(200, { comments: [] }));
}

function acceptsNewArticle() {
  on('POST /api/articles', (call) => {
    const sent = JSON.parse(call.body).article;
    if (invalidPublishAt(sent, false)) return rejected();
    withArticle(apply({ ...scheduled, draft: false, publishAt: null }, sent));
    return json(201, { article: stored });
  });
}

beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/Istanbul');
  calls = [];
  routes = {};
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/tags', () => json(200, { tags: [] }));
  on('GET /api/user', () => json(200, { user: jake }));
  on('GET /api/profiles/jake', () =>
    json(200, { profile: { username: 'jake', bio: null, image: null, following: false } }),
  );
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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

const address = () => screen.getByTestId('location').textContent;

function field(selector: string) {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}

const publishAtInput = () => field('input[name="publishAt"]');

const fill = (selector: string, value: string) =>
  fireEvent.change(field(selector), { target: { value } });

const fillPublishAt = (value: string) => fill('input[name="publishAt"]', value);

function fillRequired() {
  fill('input[name="title"]', scheduled.title);
  fill('input[name="description"]', scheduled.description);
  fill('textarea[name="body"]', scheduled.body);
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const sentArticle = (route: string) => JSON.parse(callsTo(route)[0].body).article;

const errorMessages = () =>
  Array.from(document.querySelectorAll('ul.error-messages li')).map((li) => li.textContent?.trim());

const pageText = () => document.querySelector('.article-page')?.textContent ?? '';

const cardOf = (title: string) =>
  Array.from(document.querySelectorAll('.article-preview')).find(
    (card) => card.querySelector('.preview-link h1')?.textContent?.trim() === title,
  );

async function openEditor(article?: Article) {
  if (article) withArticle(article);
  await openApp(article ? `/editor/${article.slug}` : '/editor');
  await waitFor(() => expect(field('input[name="title"]').value).toBe(article?.title ?? ''));
}

async function openArticle(article: Article) {
  withArticle(article);
  await openApp(`/article/${article.slug}`);
  await waitFor(() => expect(pageText()).toContain(article.title));
}

const putRoute = (article: Article) => `PUT /api/articles/${article.slug}`;

// 2.1: isteklerdeki publishAt alanı

test.each([
  { zone: 'Europe/Istanbul', local: '2099-01-15T15:30', instant: '2099-01-15T12:30:00Z' },
  { zone: 'America/New_York', local: '2099-07-15T15:30', instant: '2099-07-15T19:30:00Z' },
])(
  '[add-scheduled-publishing#2.1] the create request carries publishAt with a time zone ($zone)',
  async ({ zone, local, instant }) => {
    vi.stubEnv('TZ', zone);
    acceptsNewArticle();
    await openEditor();

    fillRequired();
    fillPublishAt(local);
    click('Makaleyi Zamanla');

    await waitFor(() => expect(callsTo('POST /api/articles')).toHaveLength(1));
    const sent = sentArticle('POST /api/articles');
    expect(sent.publishAt).toMatch(ZONED);
    expect(Date.parse(sent.publishAt)).toBe(Date.parse(instant));
    expect(sent.draft).not.toBe(false);
    await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
  },
);

// 2.2: editor

test('[add-scheduled-publishing#2.2] the schedule controls are offered for new and draft articles only', async () => {
  const scheduleButton = () => screen.queryByRole('button', { name: 'Makaleyi Zamanla' });

  await openEditor();
  expect(publishAtInput().getAttribute('type')).toBe('datetime-local');
  expect(scheduleButton()).not.toBeNull();

  cleanup();
  await openEditor(unscheduled);
  expect(publishAtInput().value).toBe('');
  expect(scheduleButton()).not.toBeNull();

  cleanup();
  await openEditor(published);
  expect(screen.queryByRole('button', { name: 'Makaleyi Yayımla' })).not.toBeNull();
  expect(document.querySelector('input[name="publishAt"]')).toBeNull();
  expect(scheduleButton()).toBeNull();
});

test('[add-scheduled-publishing#2.2] Schedule Article schedules an unscheduled draft', async () => {
  await openEditor(unscheduled);

  fillPublishAt('2099-01-15T15:30');
  click('Makaleyi Zamanla');

  await waitFor(() => expect(address()).toBe(`/article/${unscheduled.slug}`));
  expect(stored.publishAt).toBe('2099-01-15T12:30:00Z');
  expect(stored.draft).toBe(true);
});

test.each([
  { name: 'an empty time', value: '' },
  { name: 'a past time', value: '2020-01-01T10:00' },
])(
  '[add-scheduled-publishing#2.2] Schedule Article with $name shows the error and stays',
  async ({ value }) => {
    acceptsNewArticle();
    await openEditor();

    fillRequired();
    fillPublishAt(value);
    click('Makaleyi Zamanla');

    await waitFor(() => expect(errorMessages()).toContain('Yayın zamanı geçersiz'));
    expect(address()).toBe('/editor');
  },
);

test.each(['Makaleyi Zamanla', 'Taslak Kaydet'])(
  '[add-scheduled-publishing#2.2] %s with an untouched time keeps the schedule',
  async (button) => {
    // Saniyeli zaman: alana dokunulmadıysa dakikaya yuvarlanmamalıdır.
    const article: Article = { ...scheduled, publishAt: '2099-01-15T12:30:45Z' };
    await openEditor(article);
    expect(publishAtInput().value).toMatch(/^2099-01-15T15:30/);

    fill('textarea[name="body"]', 'yeni gövde');
    click(button);

    await waitFor(() => expect(address()).toBe(`/article/${article.slug}`));
    expect(stored.body).toBe('yeni gövde');
    expect(stored.draft).toBe(true);
    expect(Date.parse(stored.publishAt!)).toBe(Date.parse(article.publishAt!));
  },
);

test.each(['Makaleyi Zamanla', 'Taslak Kaydet'])(
  '[add-scheduled-publishing#2.2] %s with a changed time saves the new time',
  async (button) => {
    await openEditor(scheduled);
    expect(publishAtInput().value).toBe('2099-01-15T15:30');

    fillPublishAt('2099-03-01T09:00');
    click(button);

    await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
    expect(stored.publishAt).toBe('2099-03-01T06:00:00Z');
    expect(stored.draft).toBe(true);
  },
);

test('[add-scheduled-publishing#2.2] Save Draft with a cleared time cancels the schedule', async () => {
  await openEditor(scheduled);

  fillPublishAt('');
  click('Taslak Kaydet');

  await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
  expect(sentArticle(putRoute(scheduled)).publishAt).toBeNull();
  expect(stored.draft).toBe(true);
});

test.each([
  { name: 'the untouched time', value: undefined },
  { name: 'a past time', value: '2020-01-01T10:00' },
  { name: 'a cleared time', value: '' },
])(
  '[add-scheduled-publishing#2.2] Publish Article publishes immediately with $name',
  async ({ value }) => {
    await openEditor(scheduled);
    expect(publishAtInput().value).toBe('2099-01-15T15:30');

    if (value !== undefined) fillPublishAt(value);
    click('Makaleyi Yayımla');

    await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
    expect(sentArticle(putRoute(scheduled)).draft).toBe(false);
    expect(stored.draft).toBe(false);
    expect(stored.publishAt).toBeNull();
  },
);

test('[add-scheduled-publishing#2.2] Publish Article on a new article ignores the entered time', async () => {
  acceptsNewArticle();
  await openEditor();

  fillRequired();
  fillPublishAt('2099-01-15T15:30');
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
  expect(stored.draft).toBe(false);
  expect(stored.publishAt).toBeNull();
});

// 2.3: yayın zamanının gösterimi

test('[add-scheduled-publishing#2.3] only the scheduled card on Drafts shows its local time', async () => {
  // UTC'de 15 Ocak, İstanbul'da 16 Ocak.
  const late: Article = { ...scheduled, publishAt: '2099-01-15T22:05:00Z' };
  on('GET /api/articles/drafts', () =>
    json(200, {
      articles: [late, unscheduled].map(({ body: _body, ...rest }) => rest),
      articlesCount: 2,
    }),
  );
  await openApp('/profile/jake/drafts');

  await waitFor(() =>
    expect(cardOf(late.title)?.textContent).toContain('Zamanlandı: 2099-01-16 01:05'),
  );
  expect(cardOf(unscheduled.title)).toBeDefined();
  expect(cardOf(unscheduled.title)?.textContent).not.toContain('Zamanlandı:');
});

test('[add-scheduled-publishing#2.3] only a scheduled article page shows the local time', async () => {
  await openArticle(scheduled);
  expect(pageText()).toContain('Zamanlandı: 2099-01-15 15:30');

  cleanup();
  await openArticle(unscheduled);
  expect(pageText()).not.toContain('Zamanlandı:');
});

// 2.4: davranışların birlikte çalışması

test('[add-scheduled-publishing#2.4] a scheduled article can be reopened and published', async () => {
  acceptsNewArticle();
  await openEditor();
  fillRequired();
  fillPublishAt('2099-01-15T15:30');
  click('Makaleyi Zamanla');
  await waitFor(() => expect(pageText()).toContain('Zamanlandı: 2099-01-15 15:30'));

  fireEvent.click(screen.getByRole('link', { name: 'Makaleyi Düzenle' }));
  await waitFor(() => expect(publishAtInput().value).toBe('2099-01-15T15:30'));
  click('Makaleyi Yayımla');

  await waitFor(() => expect(address()).toBe(`/article/${scheduled.slug}`));
  await waitFor(() => expect(pageText()).toContain(scheduled.title));
  expect(pageText()).not.toContain('Zamanlandı:');
  expect(stored.draft).toBe(false);
});
