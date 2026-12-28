// speed-up-first-load unit test'lerinin ortak kurulumu. Sayfa modüllerinin ne zaman import
// edildiği `vi.doMock` ile izlenir. Mock'lanan modül bir kez yüklenip saklandığı için, yüklenme
// anını izleyen her senaryo ayrı test dosyasındadır.
//
// Coder için sözleşme: tam sayfa yükleme (tarayıcının sayfayı sunucudan baştan alması)
// `src/pageReload.ts` içindeki `loadFromServer(url: string)` ile yapılır. Hem "Yeniden dene"
// butonu hem de başarısız arkadan indirmeden sonra makale açmak bunu kullanır.
import { cleanup, fireEvent, render } from '@testing-library/react';
import { vi } from 'vitest';

export const PAGES = [
  'ArticlePage',
  'AuthPage',
  'EditorPage',
  'NotificationsPage',
  'PasswordPages',
  'ProfilePage',
  'ReadingListPage',
  'SettingsPage',
];

export const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.jwt.token',
};

export const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'You have to believe',
  tagList: ['dragons'],
  createdAt: '2026-02-18T03:22:56.637Z',
  updatedAt: '2026-02-18T03:22:56.637Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  author: { username: 'anna', bio: null, image: null, following: false },
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const articleList = () => json({ articles: [dragon], articlesCount: 1 });

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// `list` verilirse ilk makale listesi isteği onunla cevaplanır.
export function stubApi(list?: Promise<Response>) {
  let pending = list;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'http://localhost').pathname;
      if (path === '/api/version') return json({ version: '0.1.0' });
      if (path === '/api/user') return json({ user: jake });
      if (path === '/api/tags') return json({ tags: ['dragons'] });
      if (path === '/api/articles') {
        const first = pending;
        pending = undefined;
        return first ?? articleList();
      }
      if (path === '/api/user/read-later') return json({ articles: [], articlesCount: 0 });
      if (path === '/api/notifications') {
        return json({ notifications: [], notificationsCount: 0, unreadCount: 0 });
      }
      if (path === '/api/notifications/read') return new Response(null, { status: 204 });
      if (path === `/api/articles/${dragon.slug}`) return json({ article: dragon });
      if (path === `/api/articles/${dragon.slug}/comments`) return json({ comments: [] });
      if (path === '/api/profiles/anna') {
        return json({ profile: { ...dragon.author, followersCount: 0, blocking: false } });
      }
      // Sunucu makale adresinde uygulamanın HTML'ini verir.
      if (path.startsWith('/article/')) return new Response('<!doctype html>', { status: 200 });
      return json({}, 404);
    }),
  );
}

// `stubApi` sonrasında çağrılır: makale adresine giden istekler `reply` ile cevaplanır ve sayılır.
export function stubArticleAddress(reply: () => Promise<Response>) {
  const api = globalThis.fetch;
  const requests = vi.fn(reply);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const { pathname } = new URL(url, 'http://localhost');
      return pathname === `/article/${dragon.slug}` ? requests() : api(input, init);
    }),
  );
  return requests;
}

// Makale sayfasının kodu `state.broken` true iken alınamaz; `state.attempts` denemeyi sayar.
export function flakyArticlePage() {
  const state = { broken: true, attempts: 0 };
  vi.doMock('../src/ArticlePage', async (importOriginal) => {
    state.attempts += 1;
    if (state.broken) throw new TypeError('Failed to fetch dynamically imported module');
    return await importOriginal<Record<string, unknown>>();
  });
  return state;
}

export const clickCard = () =>
  fireEvent.click(document.querySelector('.article-preview .preview-link')!);

export const articleShown = () =>
  document.querySelector('.article-content')?.textContent?.includes(dragon.body) ?? false;

// İzlenen her modül ilk import edildiğinde adı listeye yazılır.
export function trackModules(names: string[] = PAGES) {
  const loaded: string[] = [];
  for (const name of names) {
    const path = name === 'markdown-it' ? name : `../src/${name}`;
    vi.doMock(path, async (importOriginal) => {
      loaded.push(name);
      return await importOriginal<Record<string, unknown>>();
    });
  }
  return loaded;
}

// Verilen sayfanın kodu alınamaz.
export function breakPage(name: string) {
  vi.doMock(`../src/${name}`, () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  });
}

export function watchReload() {
  const loadFromServer = vi.fn<(url: string) => void>();
  vi.doMock('../src/pageReload', () => ({ loadFromServer }));
  return loadFromServer;
}

export const reloadedPaths = (spy: ReturnType<typeof watchReload>) =>
  spy.mock.calls.map(([url]) => new URL(String(url), 'http://localhost').pathname);

export async function openApp(path: string) {
  window.history.replaceState(null, '', path);
  const { BrowserRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

export function resetApp() {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, '__conduit_debug__');
}
