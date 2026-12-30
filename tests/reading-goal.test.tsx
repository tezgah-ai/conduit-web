// add-weekly-reading-goal unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir. Sahte API hedefi saklar; sayfa yenileme, uygulamanın yeniden çizilmesidir.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
};

const GET_GOAL = 'GET /api/user/reading-goal';
const PUT_GOAL = 'PUT /api/user/reading-goal';
const DELETE_GOAL = 'DELETE /api/user/reading-goal';
const SUMMARY = 'GET /api/user/reading-summary';

const FIELD = 'Haftalık hedef (yazı)';
const SAVE = 'Hedefi Kaydet';
const REMOVE = 'Hedefi Kaldır';
const PROGRESS = 'Bu hafta okunan:';
const REACHED = 'Hedefe ulaştınız.';
const INVALID = 'Hedef 1 ile 100 arasında bir tam sayı olmalı';
const FAILED = 'İstek tamamlanamadı';
const CLOSED = 'Okuma geçmişi kapalı olduğu için yeni okumalar hedefe sayılmıyor.';
const OPEN_HISTORY = 'Okuma geçmişini aç';

type ApiCall = { method: string; path: string; headers: Headers; body: unknown };

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let calls: ApiCall[];
let routes: Record<string, (body: any) => Response>;
let goal: number | null;
let articlesCount: number;
let enabled: boolean;
let address: { pathname: string };

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

const goalBody = () => ({ goal, articlesCount, enabled });

// İçinde bulunulan hafta başta; yazı sayısı hedef cevabındakiyle aynıdır.
const weeks = () =>
  [
    ['2026-12-28', '2027-01-03'],
    ['2026-12-21', '2026-12-27'],
    ['2026-12-14', '2026-12-20'],
    ['2026-12-07', '2026-12-13'],
    ['2026-11-30', '2026-12-06'],
    ['2026-11-23', '2026-11-29'],
    ['2026-11-16', '2026-11-22'],
    ['2026-11-09', '2026-11-15'],
  ].map(([start, end], index) => ({
    start,
    end,
    articlesCount: index === 0 ? articlesCount : 0,
    tags: [],
    authors: index === 0 && articlesCount > 0 ? [{ username: 'jake', count: articlesCount }] : [],
  }));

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
  const response = handler
    ? handler(call.body)
    : json(404, { errors: { article: ['not found'] } });
  // İptal edilen istek tarayıcıdaki gibi cevap vermez.
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  return response;
}

beforeEach(() => {
  calls = [];
  goal = null;
  articlesCount = 1;
  enabled = true;
  address = { pathname: '' };
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/tags': () => json(200, { tags: [] }),
    'GET /api/articles': () => json(200, { articles: [], articlesCount: 0 }),
    'GET /api/user': () => json(200, { user: anna }),
    'GET /api/user/history': () => json(200, { history: [], historyCount: 0, enabled }),
    [SUMMARY]: () => json(200, { weeks: weeks(), enabled }),
    [GET_GOAL]: () => json(200, goalBody()),
    [PUT_GOAL]: (body) => {
      const value = body?.goal;
      if (value === undefined || value === null) {
        return json(422, { errors: { goal: ["can't be blank"] } });
      }
      if (!Number.isInteger(value) || value < 1 || value > 100) {
        return json(422, { errors: { goal: ['is invalid'] } });
      }
      goal = value;
      return json(200, goalBody());
    },
    [DELETE_GOAL]: () => {
      goal = null;
      return new Response(null, { status: 204 });
    },
  };
  localStorage.clear();
  localStorage.setItem('jwtToken', anna.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function renderApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    address = useLocation();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

const eventually = (check: () => void) => waitFor(check, { timeout: 3000 });

const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ');

const weekSections = () => Array.from(document.querySelectorAll<HTMLElement>('.reading-week'));

function goalSection() {
  const section = document.querySelector<HTMLElement>('.reading-goal');
  expect(section).not.toBeNull();
  return section!;
}

const goalText = () => textOf(goalSection());

const field = () => within(goalSection()).getByLabelText(FIELD) as HTMLInputElement;
const saveButton = () => within(goalSection()).getByRole('button', { name: SAVE });
const removeButton = () => within(goalSection()).queryByRole('button', { name: REMOVE });

const errorList = () =>
  Array.from(document.querySelectorAll('.error-messages'))
    .map((element) => textOf(element))
    .join(' ');

// Özet ve hedef okunup bölüm çizilene kadar bekler.
async function openGoal() {
  await renderApp('/reading-summary');
  await eventually(() => {
    expect(weekSections()).toHaveLength(8);
    expect(callsTo(GET_GOAL).length).toBeGreaterThan(0);
    field();
    // Hedef varsa cevabın ekrana yansıması da beklenir.
    if (goal !== null) expect(removeButton()).not.toBeNull();
  });
}

async function reload() {
  cleanup();
  calls = [];
  await openGoal();
}

function save(value: string) {
  fireEvent.change(field(), { target: { value } });
  fireEvent.click(saveButton());
}

// --- 2.1: API çağrıları ---

test('[add-weekly-reading-goal#2.1] the goal of the reader is read with the session token', async () => {
  goal = 3;
  await openGoal();

  expect(callsTo(GET_GOAL).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');
});

test('[add-weekly-reading-goal#2.1] saving sends the goal as a number and survives a reload', async () => {
  await openGoal();

  save('3');

  await eventually(() => expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı'));
  const call = callsTo(PUT_GOAL).at(-1)!;
  expect(call.body).toEqual({ goal: 3 });
  expect(call.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(call.headers.get('Content-Type')).toContain('application/json');
  expect(goalText()).not.toContain(REACHED);
  expect(removeButton()).not.toBeNull();

  await reload();

  expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');
});

test('[add-weekly-reading-goal#2.1] removing deletes the goal and leaves an empty field', async () => {
  goal = 3;
  articlesCount = 0;
  await openGoal();

  save('5');
  await eventually(() => expect(goalText()).toContain('Bu hafta okunan: 0 / 5 yazı'));

  fireEvent.click(removeButton()!);

  await eventually(() => {
    expect(goalText()).not.toContain(PROGRESS);
    expect(removeButton()).toBeNull();
  });
  expect(callsTo(DELETE_GOAL)).toHaveLength(1);
  expect(callsTo(DELETE_GOAL)[0].headers.get('Authorization')).toBe(`Token ${anna.token}`);
  expect(errorList()).not.toContain(FAILED);

  await reload();

  expect(field().value).toBe('');
  expect(goalText()).not.toContain(PROGRESS);
});

// --- 2.2: bölüm ---

test('[add-weekly-reading-goal#2.2] the goal section is above the weeks and is not a week', async () => {
  goal = 3;
  await openGoal();

  const section = goalSection();
  expect(section.closest('.reading-summary-page')).not.toBeNull();
  expect(
    section.compareDocumentPosition(weekSections()[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(section.closest('.reading-week')).toBeNull();
  expect(section.querySelector('.reading-week')).toBeNull();
  expect(weekSections()).toHaveLength(8);
});

test('[add-weekly-reading-goal#2.2] without a goal there is only the field and the save button', async () => {
  articlesCount = 0;
  await openGoal();

  expect(field().value).toBe('');
  expect(saveButton()).toBeTruthy();
  expect(removeButton()).toBeNull();
  expect(goalText()).not.toContain(PROGRESS);
  expect(goalText()).not.toContain(REACHED);
});

test.each([
  [1, 1],
  [4, 3],
])(
  '[add-weekly-reading-goal#2.2] %i reads for a goal of %i say that the goal is reached',
  async (count, target) => {
    articlesCount = count;
    goal = target;
    await openGoal();

    expect(goalText()).toContain(`Bu hafta okunan: ${count} / ${target} yazı`);
    expect(goalText()).toContain(REACHED);
  },
);

// --- 2.3: hatalar ---

test.each(['0', '101', '2.5', ''])(
  '[add-weekly-reading-goal#2.3] the value "%s" shows the range message and keeps the goal',
  async (value) => {
    goal = 3;
    await openGoal();

    save(value);

    await eventually(() => expect(errorList()).toContain(INVALID));
    expect(goal).toBe(3);
    expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');

    await reload();

    expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');
  },
);

test.each([
  ['a server error', () => new Response('Internal Server Error', { status: 500 })],
  [
    'a network failure',
    (): Response => {
      throw new TypeError('Failed to fetch');
    },
  ],
])('[add-weekly-reading-goal#2.3] %s while saving shows the failure', async (_, failure) => {
  goal = 3;
  routes[PUT_GOAL] = failure;
  await openGoal();

  save('5');

  await eventually(() => expect(errorList()).toContain(FAILED));
  expect(errorList()).not.toContain(INVALID);
  expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');
});

test('[add-weekly-reading-goal#2.3] a failed removal shows the failure and keeps the goal', async () => {
  goal = 3;
  routes[DELETE_GOAL] = () => new Response('Internal Server Error', { status: 500 });
  await openGoal();

  fireEvent.click(removeButton()!);

  await eventually(() => expect(errorList()).toContain(FAILED));
  expect(goalText()).toContain('Bu hafta okunan: 1 / 3 yazı');
  expect(removeButton()).not.toBeNull();
});

test('[add-weekly-reading-goal#2.3] a goal that cannot be read leaves the weekly list', async () => {
  routes[GET_GOAL] = () => new Response('Internal Server Error', { status: 500 });
  await renderApp('/reading-summary');

  await eventually(() => {
    expect(weekSections()).toHaveLength(8);
    expect(document.body.textContent).toContain(FAILED);
  });
  expect(textOf(weekSections()[0])).toContain('1 yazı');
  expect(document.body.textContent).not.toContain(PROGRESS);
});

// --- 2.4: kapalı geçmiş ---

test.each([null, 2])(
  '[add-weekly-reading-goal#2.4] a closed history is explained with the goal %s and links to /history',
  async (target) => {
    enabled = false;
    goal = target;
    await openGoal();

    expect(goalText()).toContain(CLOSED);
    const link = within(goalSection()).getByRole('link', { name: OPEN_HISTORY });
    expect(link.getAttribute('href')).toBe('/history');

    fireEvent.click(link);

    await eventually(() => expect(address.pathname).toBe('/history'));
  },
);

test.each([null, 3])(
  '[add-weekly-reading-goal#2.4] an open history has no explanation with the goal %s',
  async (target) => {
    goal = target;
    await openGoal();

    expect(goalText()).not.toContain('Okuma geçmişi kapalı');
    expect(screen.queryByRole('link', { name: OPEN_HISTORY })).toBeNull();
  },
);

// --- 2.5: baştan sona ---

test('[add-weekly-reading-goal#2.5] a reader sets a goal, reaches it by lowering it and removes it', async () => {
  articlesCount = 2;
  await openGoal();

  save('3');
  await eventually(() => expect(goalText()).toContain('Bu hafta okunan: 2 / 3 yazı'));
  expect(goalText()).not.toContain(REACHED);

  save('2');
  await eventually(() => expect(goalText()).toContain('Bu hafta okunan: 2 / 2 yazı'));
  expect(goalText()).toContain(REACHED);

  fireEvent.click(removeButton()!);
  await eventually(() => expect(goalText()).not.toContain(PROGRESS));
  expect(goalText()).not.toContain(REACHED);
});
