// add-weekly-reading-summary unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage
// ve public/styles.css üzerinden erişir. jsdom yerleşim yapmadığı için sarma ve sayfa düzeni, stil
// dosyasının sayfanın öğelerine uygulanmasıyla sınanır.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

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

type Week = {
  start: string;
  end: string;
  articlesCount: number;
  tags: { name: string; count: number }[];
  authors: { username: string; count: number }[];
};

const empty = (start: string, end: string): Week => ({
  start,
  end,
  articlesCount: 0,
  tags: [],
  authors: [],
});

// API'nin sırasıyla: içinde bulunulan hafta başta. İlk hafta yıl dönümüne denk gelir.
const emptyWeeks = (): Week[] => [
  empty('2026-12-28', '2027-01-03'),
  empty('2026-12-21', '2026-12-27'),
  empty('2026-12-14', '2026-12-20'),
  empty('2026-12-07', '2026-12-13'),
  empty('2026-11-30', '2026-12-06'),
  empty('2026-11-23', '2026-11-29'),
  empty('2026-11-16', '2026-11-22'),
  empty('2026-11-09', '2026-11-15'),
];

// Etiket ve yazar sırası ada göre değildir: sayfa API'nin sırasını korur.
const filledWeeks = (): Week[] => {
  const weeks = emptyWeeks();
  weeks[0] = {
    ...weeks[0],
    articlesCount: 4,
    tags: [
      { name: 'yazılım', count: 3 },
      { name: 'deniz', count: 2 },
      { name: 'tarih', count: 1 },
    ],
    authors: [
      { username: 'zeynep', count: 2 },
      { username: 'ayşe kaya', count: 1 },
      { username: 'mert', count: 1 },
    ],
  };
  // Etiketsiz bir yazının okunduğu hafta boş değildir.
  weeks[2] = { ...weeks[2], articlesCount: 1, authors: [{ username: 'jake', count: 1 }] };
  return weeks;
};

type ApiCall = { method: string; path: string; headers: Headers };

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const SUMMARY = 'GET /api/user/reading-summary';
const NOTE = 'Okuma geçmişi kapalı; yeni okumalar özete girmez.';
const EMPTY = 'Okuduğunuz yazı yok.';

let calls: ApiCall[];
let routes: Record<string, () => Response>;
let weeks: Week[];
let enabled: boolean;
let address: { pathname: string };

const callsTo = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: ApiCall = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  const response = handler ? handler() : json(404, { errors: { article: ['not found'] } });
  // İptal edilen istek tarayıcıdaki gibi cevap vermez.
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  return response;
}

beforeEach(() => {
  calls = [];
  weeks = filledWeeks();
  enabled = true;
  address = { pathname: '' };
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/tags': () => json(200, { tags: [] }),
    'GET /api/articles': () => json(200, { articles: [], articlesCount: 0 }),
    'GET /api/user/history': () => json(200, { history: [], historyCount: 0, enabled }),
    [SUMMARY]: () => json(200, { weeks, enabled }),
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function signedIn() {
  localStorage.setItem('jwtToken', anna.token);
  routes['GET /api/user'] = () => json(200, { user: anna });
}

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

const sections = () => Array.from(document.querySelectorAll<HTMLElement>('.reading-week'));

const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ');

async function shownWeeks() {
  await eventually(() => expect(sections()).toHaveLength(8));
  return sections();
}

async function openSummary() {
  signedIn();
  await renderApp('/reading-summary');
  return shownWeeks();
}

const MONTHS: Record<number, string> = { 1: 'Oca(?:k)?', 11: 'Kas(?:ım)?', 12: 'Ara(?:lık)?' };

// `tr-TR` tarih aralığı: "28 Aralık 2026 – 3 Ocak 2027", "7–13 Aralık" ya da "07.12.2026 - 13.12.2026"
// gibi yazımların hepsi kabul edilir; gün ve ay API'nin verdiği tarihler olmalıdır.
function dateRange({ start, end }: Week) {
  const part = (value: string, monthRequired: boolean) => {
    const [year, month, day] = value.split('-').map(Number);
    const name = `(?:\\.0?${month}(?!\\d)(?:\\.${year})?| ${MONTHS[month]}(?: ${year})?)`;
    return `0?${day}${name}${monthRequired ? '' : '?'}`;
  };
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return new RegExp(`(?<!\\d)${part(start, !sameMonth)}\\s*[–—-]\\s*${part(end, true)}`);
}

// --- 2.1: sayfa ---

test('[add-weekly-reading-summary#2.1] /reading-summary shows the eight weeks of the reader, newest first', async () => {
  const shown = await openSummary();

  expect(screen.getByRole('heading', { level: 1, name: 'Okuma Özeti' })).toBeTruthy();
  expect(address.pathname).toBe('/reading-summary');
  expect(callsTo(SUMMARY).at(-1)!.headers.get('Authorization')).toBe(`Token ${anna.token}`);
  shown.forEach((section, index) => expect(textOf(section)).toMatch(dateRange(weeks[index])));
  expect(textOf(shown[0])).toContain('Bu hafta');
  for (const section of shown.slice(1)) expect(textOf(section)).not.toContain('Bu hafta');
});

test('[add-weekly-reading-summary#2.1] a week shows its count, tags and authors in the order of the API', async () => {
  const shown = await openSummary();
  const first = textOf(shown[0]);

  expect(first).toContain('4 yazı');
  const positions = [
    'yazılım (3)',
    'deniz (2)',
    'tarih (1)',
  ].map((text) => first.indexOf(text));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  const authors = ['zeynep (2)', 'ayşe kaya (1)', 'mert (1)'].map((text) => first.indexOf(text));
  expect(authors.every((position) => position >= 0)).toBe(true);
  expect(authors).toEqual([...authors].sort((a, b) => a - b));
  expect(textOf(shown[2])).toContain('1 yazı');
  expect(textOf(shown[2])).toContain('jake (1)');
});

test('[add-weekly-reading-summary#2.1] an author name goes to the profile', async () => {
  const shown = await openSummary();
  const link = within(shown[0]).getByRole('link', { name: /^ayşe kaya( \(1\))?$/ });
  expect(link.getAttribute('href')).toBe(`/profile/${encodeURIComponent('ayşe kaya')}`);

  fireEvent.click(link);

  await eventually(() =>
    expect(decodeURIComponent(address.pathname)).toBe('/profile/ayşe kaya'),
  );
});

test.each(['America/New_York', 'Pacific/Kiritimati'])(
  '[add-weekly-reading-summary#2.1] the dates of the API are shown unchanged in the %s time zone',
  async (zone) => {
    vi.stubEnv('TZ', zone);

    const shown = await openSummary();

    shown.forEach((section, index) => expect(textOf(section)).toMatch(dateRange(weeks[index])));
  },
);

test('[add-weekly-reading-summary#2.4] only a week without reads says that nothing was read', async () => {
  const shown = await openSummary();

  shown.forEach((section, index) => {
    if (weeks[index].articlesCount === 0) expect(textOf(section)).toContain(EMPTY);
    else expect(textOf(section)).not.toContain(EMPTY);
  });
});

test('[add-weekly-reading-summary#2.4] a reader without reads sees eight empty weeks', async () => {
  weeks = emptyWeeks();

  const shown = await openSummary();

  for (const section of shown) expect(textOf(section)).toContain(EMPTY);
  expect(textOf(shown[0])).toContain('Bu hafta');
});

// --- 2.2: kapalı geçmiş, oturum, dar ekran, düzen ---

test('[add-weekly-reading-summary#2.2] a closed history shows the note and still the weeks', async () => {
  enabled = false;

  const shown = await openSummary();

  expect(screen.getByText(NOTE)).toBeTruthy();
  expect(textOf(shown[0])).toContain('4 yazı');
});

test('[add-weekly-reading-summary#2.4] an open history shows no note', async () => {
  await openSummary();

  expect(document.body.textContent).not.toContain(NOTE);
});

test('[add-weekly-reading-summary#2.4] a visitor is sent to /login', async () => {
  await renderApp('/reading-summary');

  await eventually(() => expect(address.pathname).toBe('/login'));
  expect(callsTo(SUMMARY)).toHaveLength(0);
});

test('[add-weekly-reading-summary#2.2] a session that cannot be checked shows the failure', async () => {
  localStorage.setItem('jwtToken', anna.token);
  routes['GET /api/user'] = () => new Response('Internal Server Error', { status: 500 });
  await renderApp('/reading-summary');

  await eventually(() => expect(document.body.textContent).toContain('İstek tamamlanamadı'));
  expect(address.pathname).toBe('/reading-summary');
  expect(callsTo(SUMMARY)).toHaveLength(0);
});

test('[add-weekly-reading-summary#2.2] long tag and author names wrap on a narrow screen', async () => {
  const tag = 'e'.repeat(80);
  const username = 'y'.repeat(80);
  weeks = emptyWeeks();
  weeks[0] = {
    ...weeks[0],
    articlesCount: 1,
    tags: [{ name: tag, count: 1 }],
    authors: [{ username, count: 1 }],
  };
  const shown = await openSummary();

  const styles = computedStyles(360);
  const inherited = (element: Element, ...properties: string[]) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      for (const property of properties) {
        const value = styles.value(node, property);
        if (value !== undefined) return value;
      }
    }
    return undefined;
  };
  // Adı içeren en içteki öğe.
  const holder = (name: string) =>
    Array.from(shown[0].querySelectorAll('*'))
      .filter((element) => element.textContent?.includes(name))
      .at(-1) ?? shown[0];

  for (const element of [holder(tag), holder(username)]) {
    expect(element.textContent).toContain('(1)');
    expect(
      /anywhere|break-word/.test(inherited(element, 'overflow-wrap', 'word-wrap') ?? '') ||
        /break-all|break-word/.test(inherited(element, 'word-break') ?? ''),
    ).toBe(true);
    expect(inherited(element, 'white-space') ?? 'normal').not.toMatch(/^(pre|nowrap)$/);
    expect(styles.value(element, 'text-overflow')).not.toBe('ellipsis');
  }
});

test('[add-weekly-reading-summary#2.2] the heading and the column are laid out like /history', async () => {
  const layout = () => {
    const styles = computedStyles(1280);
    const heading = screen.getByRole('heading', { level: 1 });
    const columnWidth = (element: Element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const value = styles.value(node, 'max-width');
        if (value !== undefined) return value;
      }
      return undefined;
    };
    return {
      fontSize: styles.fontSize(heading),
      fontWeight: styles.value(heading, 'font-weight'),
      columnWidth: columnWidth(heading),
    };
  };
  signedIn();
  await renderApp('/history');
  await screen.findByRole('heading', { level: 1, name: 'Okuma Geçmişi' }, { timeout: 3000 });
  const history = layout();
  cleanup();

  await renderApp('/reading-summary');
  const shown = await shownWeeks();

  expect(layout()).toEqual(history);
  const styles = computedStyles(1280);
  let node: Element | null = shown[0];
  while (node && styles.value(node, 'max-width') === undefined) node = node.parentElement;
  expect(node && styles.value(node, 'max-width')).toBe(history.columnWidth);
});

// --- 2.3: Okuma Geçmişi'ndeki link ---

test('[add-weekly-reading-summary#2.3] Okuma Geçmişi links to Okuma Özeti', async () => {
  signedIn();
  await renderApp('/history');

  const link = await screen.findByRole('link', { name: 'Okuma Özeti' }, { timeout: 3000 });
  expect(link.getAttribute('href')).toBe('/reading-summary');
  expect(link.closest('.history-page')).not.toBeNull();

  fireEvent.click(link);

  await shownWeeks();
  expect(address.pathname).toBe('/reading-summary');
});
