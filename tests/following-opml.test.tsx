// add-following-opml-export unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir; indirme, tarayıcının indirme yolu (nesne adresi ve `<a download>`)
// izlenerek yakalanır.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

type ApiCall = { method: string; path: string; headers: Headers };

type Handler = (call: ApiCall) => Response | Promise<Response>;

type Download = { name: string; href: string };

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: 'I work at statefarm',
  image: 'https://example.com/jake.png',
  token: 'header.payload.signature',
};

const opmlDocument = (body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<opml version="2.0"><head><title>Conduit: takip ettiklerim</title></head>${body}</opml>`;

const OPML = opmlDocument(
  '<body><outline type="rss" text="çağrı" xmlUrl="http://localhost/api/rss/authors/%C3%A7a%C4%9Fr%C4%B1" htmlUrl="http://localhost/profile/%C3%A7a%C4%9Fr%C4%B1" /></body>',
);
const EMPTY_BODIES = ['<body />', '<body></body>'];

const FILE_NAME = 'conduit-takip-ettiklerim.opml';
const ROUTE = 'GET /api/user/following/opml';
const BUTTON = 'Takip Listesini İndir (OPML)';
const SENTENCE = 'Takip ettiğiniz yazarların RSS adresleri, okuyucunuza yüklemek için.';
const EMPTY = 'Henüz kimseyi takip etmiyorsunuz.';
const FAILED = 'İstek tamamlanamadı';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const opml = (body = OPML) =>
  new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/x-opml; charset=utf-8' },
  });

let calls: ApiCall[];
let routes: Record<string, Handler>;
let downloads: Download[];
let objects: Map<string, Blob>;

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
  };
  calls.push(call);
  const handler = routes[`${call.method} ${call.path}`];
  return handler ? handler(call) : new Response('not found', { status: 404 });
}

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

// jsdom dosya indirmez: `download` özniteliği olan bağlantının tıklanması kaydedilir.
function captureDownloads() {
  URL.createObjectURL = (object: Blob | MediaSource) => {
    const href = `blob:http://localhost/${objects.size + 1}`;
    objects.set(href, object as Blob);
    return href;
  };
  URL.revokeObjectURL = () => {};

  const record = (element: EventTarget) => {
    if (!(element instanceof HTMLAnchorElement) || !element.hasAttribute('download')) return false;
    downloads.push({ name: element.download, href: element.href });
    return true;
  };
  const click = HTMLElement.prototype.click;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (!record(this)) click.call(this);
  });
  const dispatch = EventTarget.prototype.dispatchEvent;
  vi.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent').mockImplementation(function (
    this: HTMLAnchorElement,
    event: Event,
  ) {
    if (event.type === 'click' && record(this)) return true;
    return dispatch.call(this, event);
  });
}

function blobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function downloadedText({ href }: Download) {
  if (href.startsWith('data:')) {
    const comma = href.indexOf(',');
    const data = href.slice(comma + 1);
    return href.slice(0, comma).endsWith(';base64')
      ? Buffer.from(data, 'base64').toString('utf8')
      : decodeURIComponent(data);
  }
  const blob = objects.get(href);
  expect(blob, `indirilen içerik: ${href}`).toBeDefined();
  return blobText(blob!);
}

beforeEach(() => {
  calls = [];
  routes = {};
  downloads = [];
  objects = new Map();
  on('GET /api/version', () => json(200, { version: '0.1.0' }));
  on('GET /api/user/deleted-articles', () => json(200, { articles: [], articlesCount: 0 }));
  on('GET /api/tags/muted', () => json(200, { tags: [] }));
  on('GET /api/notifications', () =>
    json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 }),
  );
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  captureDownloads();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openSettings() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));

  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  render(
    <MemoryRouter initialEntries={['/settings']}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe(
      jake.username,
    ),
  );
}

const address = () => screen.getByTestId('location').textContent;

const dataSection = () =>
  screen.getByRole('heading', { name: 'Verileriniz' }).closest('section') as HTMLElement;

const opmlButton = () =>
  within(dataSection()).getByRole('button', { name: BUTTON }) as HTMLButtonElement;

const errorMessages = () =>
  Array.from(dataSection().querySelectorAll('.error-messages li')).map((li) =>
    li.textContent?.trim(),
  );

const emptyMessage = () => within(dataSection()).queryByText(EMPTY);

function expectDisplayed(element: Element | null) {
  expect(element).not.toBeNull();
  expect(computedStyles().displayed(element!)).toBe(true);
}

// 2.1: API fonksiyonu

test('[add-following-opml-export#2.1] fetchFollowingOpml requests the OPML with the session token', async () => {
  on(ROUTE, () => opml());
  const { fetchFollowingOpml } = await import('../src/api');

  const result = await fetchFollowingOpml(jake.token);

  expect(callsTo(ROUTE)).toHaveLength(1);
  expect(callsTo(ROUTE)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(result.ok).toBe(true);
  if (result.ok) expect(await blobText(result.file)).toBe(OPML);
});

test('[add-following-opml-export#2.1] fetchFollowingOpml reports a failed request', async () => {
  on(ROUTE, () => new Response('Internal Server Error', { status: 500 }));
  const { fetchFollowingOpml } = await import('../src/api');

  expect(await fetchFollowingOpml(jake.token)).toEqual({ ok: false, errors: [FAILED] });

  on(ROUTE, () => Promise.reject(new TypeError('network error')));

  expect(await fetchFollowingOpml(jake.token)).toEqual({ ok: false, errors: [FAILED] });
});

// 2.2: buton, açıklama cümlesi ve istek sırası

test('[add-following-opml-export#2.2] the data section shows the button with the sentence below it', async () => {
  await openSettings();

  const button = opmlButton();
  const sentence = within(dataSection()).getByText(SENTENCE);

  expectDisplayed(button);
  expectDisplayed(sentence);
  expect(button.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(button.disabled).toBe(false);
  expect(callsTo(ROUTE)).toHaveLength(0);
});

test('[add-following-opml-export#2.2] the button is disabled while the request is pending', async () => {
  let respond!: (response: Response) => void;
  on(ROUTE, () => new Promise<Response>((resolve) => (respond = resolve)));
  await openSettings();
  const button = opmlButton();

  fireEvent.click(button);

  await waitFor(() => expect(button.disabled).toBe(true));
  await waitFor(() => expect(callsTo(ROUTE)).toHaveLength(1));
  fireEvent.click(button);
  expect(callsTo(ROUTE)).toHaveLength(1);
  expect(downloads).toHaveLength(0);

  respond(opml());

  await waitFor(() => expect(downloads).toHaveLength(1));
  await waitFor(() => expect(button.disabled).toBe(false));
});

// 2.3: indirme, boş liste, hata

test('[add-following-opml-export#2.3] a response with an outline is downloaded as the OPML file', async () => {
  on(ROUTE, () => opml());
  await openSettings();

  fireEvent.click(opmlButton());

  await waitFor(() => expect(downloads).toHaveLength(1));
  expect(downloads[0].name).toBe(FILE_NAME);
  expect(await downloadedText(downloads[0])).toBe(OPML);
  expect(callsTo(ROUTE)).toHaveLength(1);
  expect(callsTo(ROUTE)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(address()).toBe('/settings');
  expect(emptyMessage()).toBeNull();
  expect(errorMessages()).toEqual([]);
});

test.each(EMPTY_BODIES)(
  '[add-following-opml-export#2.5] a response without an outline (%s) shows the message and downloads nothing',
  async (body) => {
    on(ROUTE, () => opml(opmlDocument(body)));
    await openSettings();
    const button = opmlButton();

    fireEvent.click(button);

    await waitFor(() => expectDisplayed(emptyMessage()));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(downloads).toHaveLength(0);
    expect(errorMessages()).toEqual([]);
    expect(address()).toBe('/settings');
  },
);

test.each([
  ['a 500 response', () => json(500, { errors: { server: ['failed'] } })],
  ['a network error', () => Promise.reject(new TypeError('network error'))],
])(
  '[add-following-opml-export#2.3] %s shows the error and downloads nothing',
  async (_name, handler) => {
    on(ROUTE, handler);
    await openSettings();
    const button = opmlButton();

    fireEvent.click(button);

    await waitFor(() => expect(errorMessages()).toContain(FAILED));
    expectDisplayed(dataSection().querySelector('.error-messages li'));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(downloads).toHaveLength(0);
    expect(emptyMessage()).toBeNull();
    expect(address()).toBe('/settings');
  },
);

test('[add-following-opml-export#2.3] a new attempt clears the old empty list message', async () => {
  on(ROUTE, () => opml(opmlDocument('<body />')));
  await openSettings();
  const button = opmlButton();
  fireEvent.click(button);
  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  await waitFor(() => expect(button.disabled).toBe(false));

  let respond!: (response: Response) => void;
  on(ROUTE, () => new Promise<Response>((resolve) => (respond = resolve)));
  fireEvent.click(button);

  await waitFor(() => expect(callsTo(ROUTE)).toHaveLength(2));
  await waitFor(() => expect(emptyMessage()).toBeNull());

  respond(opml());

  await waitFor(() => expect(downloads).toHaveLength(1));
  expect(emptyMessage()).toBeNull();
});

test('[add-following-opml-export#2.3] a new attempt clears the old error', async () => {
  on(ROUTE, () => new Response('Internal Server Error', { status: 500 }));
  await openSettings();
  const button = opmlButton();
  fireEvent.click(button);
  await waitFor(() => expect(errorMessages()).toContain(FAILED));
  await waitFor(() => expect(button.disabled).toBe(false));

  let respond!: (response: Response) => void;
  on(ROUTE, () => new Promise<Response>((resolve) => (respond = resolve)));
  fireEvent.click(button);

  await waitFor(() => expect(callsTo(ROUTE)).toHaveLength(2));
  await waitFor(() => expect(errorMessages()).toEqual([]));

  respond(opml(opmlDocument('<body />')));

  await waitFor(() => expect(emptyMessage()).not.toBeNull());
  expect(errorMessages()).toEqual([]);
  expect(downloads).toHaveLength(0);
});

// 2.4: boşluk ve 360 px

// Öğeden (dahil) ortak kapsayıcıya (hariç) kadar olan zincir.
function chain(element: Element, container: Element) {
  const nodes: Element[] = [];
  for (let node: Element | null = element; node && node !== container; node = node.parentElement) {
    nodes.push(node);
  }
  return nodes;
}

function commonContainer(first: Element, second: Element) {
  let node = first.parentElement!;
  while (!node.contains(second)) node = node.parentElement!;
  return node;
}

test('[add-following-opml-export#2.4] there is space between the two data buttons', async () => {
  await openSettings();
  const buttons = [
    within(dataSection()).getByRole('button', { name: 'Verilerimi İndir' }),
    opmlButton(),
  ].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const [first, second] = buttons;
  const container = commonContainer(first, second);
  const firstChain = chain(first, container);
  const secondChain = chain(second, container);

  // Yeni buton öndeyse açıklama cümlesi iki butonun arasına girer; boşluğu o sağlar.
  const sentence = within(dataSection()).getByText(SENTENCE);
  if (
    first.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING &&
    sentence.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  ) {
    return;
  }

  // Dar ekranda butonlar alt alta gelir, geniş ekranda aynı satırda durabilir.
  for (const width of [360, 1280]) {
    const styles = computedStyles(width);
    const space = (before: 'bottom' | 'right', after: 'top' | 'left') =>
      [
        ...firstChain.flatMap((node) => [
          styles.length(node, `margin-${before}`),
          styles.length(node, `padding-${before}`),
        ]),
        ...secondChain.flatMap((node) => [
          styles.length(node, `margin-${after}`),
          styles.length(node, `padding-${after}`),
        ]),
      ].reduce((sum, value) => sum + value, 0);
    // Butonların kendi iç boşluğu aralarında boşluk sayılmaz.
    const padding = (before: 'bottom' | 'right', after: 'top' | 'left') =>
      styles.length(first, `padding-${before}`) + styles.length(second, `padding-${after}`);
    const vertical = space('bottom', 'top') - padding('bottom', 'top');
    const horizontal = space('right', 'left') - padding('right', 'left');

    const display = styles.value(container, 'display') ?? 'block';
    const flex = /flex/.test(display);
    const column = flex && /column/.test(styles.value(container, 'flex-direction') ?? '');
    const gridOrFlex = flex || /grid/.test(display);
    const rowGap = gridOrFlex ? styles.length(container, 'row-gap') : 0;
    const columnGap = gridOrFlex ? styles.length(container, 'column-gap') : 0;
    const inline = [...firstChain, ...secondChain].every((node) =>
      (styles.value(node, 'display') ?? (node.matches('button, span, a') ? 'inline' : 'block'))
        .startsWith('inline'),
    );
    const sideBySide = flex ? !column : !gridOrFlex && inline;
    const textBetween =
      first.parentElement === second.parentElement &&
      first.nextSibling !== second &&
      /\s/.test(first.nextSibling?.textContent ?? '');

    if (width === 360) {
      // Kaymayan tek satırlık flex'te yan yana kalırlar; öteki düzenlerde alt alta gelirler.
      const oneRow = flex && !column && !/wrap/.test(styles.value(container, 'flex-wrap') ?? '');
      expect(vertical + rowGap > 0 || (oneRow && horizontal + columnGap > 0)).toBe(true);
    } else if (sideBySide) {
      expect(horizontal + columnGap > 0 || textBetween).toBe(true);
    } else {
      expect(vertical + rowGap > 0).toBe(true);
    }
  }
});

test('[add-following-opml-export#2.4] the new button and its sentence fit a 360 px screen', async () => {
  await openSettings();
  const button = opmlButton();
  const sentence = within(dataSection()).getByText(SENTENCE);
  const other = within(dataSection()).getByRole('button', { name: 'Verilerimi İndir' });
  const styles = computedStyles(360);

  // 360 px ekranda kenar boşlukları düşülünce 328 px kalır.
  for (const element of [button, sentence]) {
    for (let node: Element | null = element; node && node !== dataSection(); ) {
      expect(styles.fixedWidth(node, 'width'), node.outerHTML).toBeLessThanOrEqual(328);
      expect(styles.fixedWidth(node, 'min-width'), node.outerHTML).toBeLessThanOrEqual(328);
      node = node.parentElement;
    }
  }

  // İki buton bir satıra sığmaz: flex satırı kullanılıyorsa alt satıra kayabilmeli.
  const container = commonContainer(other, button);
  const oneRow =
    /flex/.test(styles.value(container, 'display') ?? '') &&
    !/column/.test(styles.value(container, 'flex-direction') ?? '') &&
    !/wrap/.test(styles.value(container, 'flex-wrap') ?? '');
  const shrinks = [button, other].every((node) => styles.value(node, 'white-space') === 'normal');
  expect(!oneRow || shrinks).toBe(true);
});
