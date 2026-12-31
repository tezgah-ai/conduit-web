// add-data-export unit test'leri. Uygulamaya <App /> (router içinde), fetch ve localStorage
// üzerinden erişir; indirme, tarayıcının indirme yolu (nesne adresi ve `<a download>`) izlenerek
// yakalanır.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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

const exportBody = {
  exportedAt: '2026-12-27T10:00:00.000Z',
  user: { username: jake.username, email: jake.email, bio: jake.bio, image: jake.image },
  articles: [
    {
      slug: 'ilk-yazim',
      title: 'İlk yazım: çığ, öğün, şüphe',
      description: 'Açıklama',
      body: 'Metin',
      tagList: ['deneme'],
      draft: false,
      publishAt: null,
      commentsClosed: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ],
  comments: [],
  favorites: [],
  following: ['veli'],
  followers: [],
  blockedUsers: ['ayse'],
  notifications: [],
  readArticles: [],
  readLaterArticles: [{ slug: 'sonra-okunacak', title: 'Sonra okunacak' }],
  pinnedArticle: null,
};

const FILE_NAME = 'conduit-verilerim.json';
const EXPORT = 'GET /api/user/export';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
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
  on('GET /api/user/muted-authors', () => json(200, { authors: [] }));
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

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    return <output data-testid="location">{useLocation().pathname}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent;

const errorMessages = () =>
  Array.from(document.querySelectorAll('.error-messages li')).map((li) => li.textContent?.trim());

const downloadButton = () =>
  screen.getByRole('button', { name: 'Verilerimi İndir' }) as HTMLButtonElement;

async function openSettings() {
  localStorage.setItem('jwtToken', jake.token);
  on('GET /api/user', () => json(200, { user: jake }));
  await openApp('/settings');
  await waitFor(() =>
    expect(document.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe(
      jake.username,
    ),
  );
}

// 2.1: buton ve indirme

test('[add-data-export#2.1] the button downloads the export response as conduit-verilerim.json', async () => {
  on(EXPORT, () => json(200, exportBody));
  await openSettings();

  fireEvent.click(downloadButton());

  await waitFor(() => expect(downloads).toHaveLength(1));
  expect(downloads[0].name).toBe(FILE_NAME);
  expect(JSON.parse(await downloadedText(downloads[0]))).toEqual(exportBody);
  expect(callsTo(EXPORT)).toHaveLength(1);
  expect(callsTo(EXPORT)[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
  expect(address()).toBe('/settings');
  expect(errorMessages()).toEqual([]);
});

// 2.2: istek sırasında ve başarısızlıkta

test('[add-data-export#2.2] the button is disabled while the request is pending', async () => {
  let respond!: (response: Response) => void;
  on(EXPORT, () => new Promise<Response>((resolve) => (respond = resolve)));
  await openSettings();
  const button = downloadButton();

  fireEvent.click(button);

  await waitFor(() => expect(button.disabled).toBe(true));
  await waitFor(() => expect(callsTo(EXPORT)).toHaveLength(1));
  fireEvent.click(button);
  expect(callsTo(EXPORT)).toHaveLength(1);
  expect(downloads).toHaveLength(0);

  respond(json(200, exportBody));

  await waitFor(() => expect(downloads).toHaveLength(1));
  await waitFor(() => expect(button.disabled).toBe(false));
});

test('[add-data-export#2.2] a 500 response shows the error and downloads nothing', async () => {
  on(EXPORT, () => json(500, { errors: { server: ['failed'] } }));
  await openSettings();
  const button = downloadButton();

  fireEvent.click(button);

  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
  await waitFor(() => expect(button.disabled).toBe(false));
  expect(downloads).toHaveLength(0);
  expect(address()).toBe('/settings');
});

test('[add-data-export#2.2] a network error shows the error and downloads nothing', async () => {
  on(EXPORT, () => Promise.reject(new TypeError('network error')));
  await openSettings();
  const button = downloadButton();

  fireEvent.click(button);

  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
  await waitFor(() => expect(button.disabled).toBe(false));
  expect(downloads).toHaveLength(0);
});

// 2.3: uçtan uca akış

test('[add-data-export#2.3] after a failed request the user can retry and download the file', async () => {
  on(EXPORT, () => new Response('Internal Server Error', { status: 500 }));
  await openSettings();
  const button = downloadButton();

  fireEvent.click(button);
  await waitFor(() => expect(errorMessages()).toContain('İstek tamamlanamadı'));
  await waitFor(() => expect(button.disabled).toBe(false));

  on(EXPORT, () => json(200, exportBody));
  fireEvent.click(button);

  await waitFor(() => expect(downloads).toHaveLength(1));
  expect(downloads[0].name).toBe(FILE_NAME);
  expect(callsTo(EXPORT)).toHaveLength(2);
});
