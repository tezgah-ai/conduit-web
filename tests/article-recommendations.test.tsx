// add-article-recommendations unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Yerleşim, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { pageReady } from './page-ready';

type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

const account = (username: string): User => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
});

// Makalenin yazarı jake'tir; anna yazar olmayan bir okuyucudur.
const jake = account('jake');
const anna = account('anna');

const dragon = {
  id: 1,
  slug: 'ilk-makale',
  title: 'İlk makale',
  description: 'Açıklama',
  body: 'Gövde',
  tagList: ['dragons'],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  contentWarning: null,
  sources: [],
  author: { username: 'jake', bio: null, image: null, following: false },
};

type Follower = { username: string; image: string | null; recommended: boolean };

const follower = (username: string, recommended = false): Follower => ({
  username,
  image: null,
  recommended,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const failure = (field: string, message: string) =>
  json(422, { errors: { [field]: [message] } });

const recommendationsPath = `/api/articles/${dragon.slug}/recommendations`;

type Call = { method: string; path: string; headers: Headers; body: any };

let calls: Call[];
let article: typeof dragon;
let user: User | null;
let followers: Follower[];
let notifications: unknown[];
// Verilirse öneri isteğinin cevabını bu belirler.
let postAnswer: (() => Response) | null;
// Uygulamanın o anki adresi.
let address: string;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request ? request.url : String(input), 'http://localhost');
  const call: Call = {
    method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init?.headers ?? request?.headers),
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const { method, path, body } = call;

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/user' && user) return json(200, { user });
  if (path === '/api/notifications') {
    return json(200, {
      notifications,
      notificationsCount: notifications.length,
      unreadCount: 0,
    });
  }
  if (path === '/api/user/lists') return json(200, { lists: [] });
  if (path === `/api/articles/${article.slug}`) return json(200, { article });
  if (path === `/api/articles/${article.slug}/comments`) return json(200, { comments: [] });
  if (path === recommendationsPath && method === 'GET') return json(200, { followers });
  if (path === recommendationsPath && method === 'POST') {
    if (postAnswer) return postAnswer();
    const { recipient, note } = body.recommendation;
    const text = String(note ?? '').trim();
    if (text.length > 280) return failure('note', 'is too long (maximum is 280 characters)');
    followers = followers.map((item) =>
      item.username === recipient ? { ...item, recommended: true } : item,
    );
    return json(201, {
      recommendation: { recipient, note: text || null, createdAt: '2026-12-30T10:00:00.000Z' },
    });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeAll(() => {
  // jsdom `<dialog>` yöntemlerini içermez.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.show ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  calls = [];
  article = dragon;
  user = null;
  followers = [follower('ayse'), follower('veli')];
  notifications = [];
  postAnswer = null;
  address = '';
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

function signedIn(who: User) {
  user = who;
  localStorage.setItem('jwtToken', who.token);
}

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    address = useLocation().pathname;
    return null;
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
  await pageReady();
}

async function openArticle() {
  await openApp(`/article/${article.slug}`);
  await waitFor(() =>
    expect(document.querySelector('.article-page')?.textContent).toContain(article.title),
  );
}

const shareButton = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'Öner' });

async function findShareButton() {
  await waitFor(() => expect(shareButton()).not.toBeNull());
  return shareButton()!;
}

const recipientSelect = () =>
  document.querySelector<HTMLSelectElement>('select[name="recipient"]');
const noteField = () => document.querySelector<HTMLTextAreaElement>('textarea[name="note"]');

// Not alanıyla aynı paneldeki `Gönder` (sayfanın başka formlarındaki aynı adlı düğme sayılmaz).
function sendButton(): HTMLButtonElement | null {
  for (let node = noteField()?.parentElement; node; node = node.parentElement) {
    const found = within(node).queryAllByRole<HTMLButtonElement>('button', { name: 'Gönder' });
    if (found.length > 0) return found[0];
  }
  return null;
}

const options = () => Array.from(recipientSelect()?.options ?? []);
const optionTexts = () => options().map((option) => option.textContent?.trim());
const option = (text: string) => options().find((item) => item.textContent?.trim() === text);

async function openPanel() {
  fireEvent.click(await findShareButton());
  await waitFor(() => {
    expect(noteField()).not.toBeNull();
    expect(options().length).toBeGreaterThan(followers.length);
  });
}

function choose(username: string) {
  fireEvent.change(recipientSelect()!, { target: { value: option(username)!.value } });
}

function write(note: string) {
  fireEvent.change(noteField()!, { target: { value: note } });
}

async function send() {
  await waitFor(() => expect(sendButton()!.disabled).toBe(false));
  fireEvent.click(sendButton()!);
}

const posts = () =>
  calls.filter((call) => call.method === 'POST' && call.path === recommendationsPath);

// Panelin (düğme ile not alanının ortak çevresinin) içindeki hata listeleri.
function panelErrors() {
  let common: HTMLElement = shareButton()!;
  while (!common.contains(noteField())) common = common.parentElement!;
  return Array.from(common.querySelectorAll<HTMLElement>('.error-messages'));
}

const clickOn = (target: Element) => {
  fireEvent.pointerDown(target);
  fireEvent.mouseDown(target);
  fireEvent.pointerUp(target);
  fireEvent.mouseUp(target);
  fireEvent.click(target);
};

// --- 2.1: düğme ve panel -------------------------------------------------------------------------

test.each([
  ['a reader', anna],
  ['the author', jake],
])(
  '[add-article-recommendations#2.1] %s gets the Öner button inside the toolbar',
  async (_who, who) => {
    signedIn(who);
    await openArticle();

    const button = await findShareButton();

    expect(screen.getByRole('toolbar', { name: 'İşlemler' }).contains(button)).toBe(true);
  },
);

test('[add-article-recommendations#2.1] a visitor and a draft have no Öner button', async () => {
  signedIn(jake);
  await openArticle();
  await findShareButton();

  cleanup();
  article = { ...dragon, draft: true };
  await openArticle();
  await screen.findByRole('button', { name: 'Diğer işlemler' });
  expect(shareButton()).toBeNull();

  cleanup();
  localStorage.clear();
  user = null;
  article = dragon;
  await openArticle();
  await screen.findByRole('button', { name: 'Linki Kopyala' });
  expect(shareButton()).toBeNull();
});

test('[add-article-recommendations#2.1] the panel has the recipient, the note and Gönder', async () => {
  signedIn(anna);
  await openArticle();
  expect(recipientSelect()).toBeNull();

  await openPanel();

  expect(recipientSelect()).not.toBeNull();
  expect(sendButton()).not.toBeNull();
  const get = calls.find((call) => call.method === 'GET' && call.path === recommendationsPath)!;
  expect(get.headers.get('Authorization')).toBe(`Token ${anna.token}`);
});

test('[add-article-recommendations#2.1] sending shows the confirmation and empties the note', async () => {
  signedIn(jake);
  await openArticle();
  await openPanel();

  choose('veli');
  write('Oku bunu');
  await send();

  await screen.findByText('Öneri gönderildi');
  await waitFor(() => expect(noteField()!.value).toBe(''));
  expect(posts()).toHaveLength(1);
  expect(posts()[0].body).toEqual({ recommendation: { recipient: 'veli', note: 'Oku bunu' } });
  expect(posts()[0].headers.get('Authorization')).toBe(`Token ${jake.token}`);
});

test.each([1024, 360])(
  '[add-article-recommendations#2.1] the Öner button looks like the other toolbar buttons at %i px',
  async (width) => {
    signedIn(anna);
    await openArticle();
    const button = await findShareButton();
    const other = await screen.findByRole('button', { name: 'Listeye Ekle' });
    const styles = computedStyles(width);

    for (const property of ['min-width', 'min-height', 'display']) {
      expect(styles.value(button, property), property).toBe(styles.value(other, property));
    }
    expect(styles.color(button)).toEqual(styles.color(other));
    expect(styles.background(button)).toEqual(styles.background(other));
    expect(styles.borderColor(button, 'top')).toEqual(styles.borderColor(other, 'top'));
  },
);

test('[add-article-recommendations#2.1] pressing the button again closes the panel', async () => {
  signedIn(anna);
  await openArticle();
  expect((await findShareButton()).getAttribute('aria-expanded')).toBe('false');
  await openPanel();
  expect(shareButton()!.getAttribute('aria-expanded')).toBe('true');

  clickOn(shareButton()!);

  await waitFor(() => expect(noteField()).toBeNull());
  expect(shareButton()!.getAttribute('aria-expanded')).toBe('false');
});

test('[add-article-recommendations#2.1] Escape closes the panel and focuses the button', async () => {
  signedIn(anna);
  await openArticle();
  await openPanel();

  fireEvent.keyDown(noteField()!, { key: 'Escape' });

  await waitFor(() => expect(noteField()).toBeNull());
  expect(document.activeElement).toBe(shareButton());
});

test('[add-article-recommendations#2.1] a click outside closes the panel and a click inside does not', async () => {
  signedIn(anna);
  await openArticle();
  await openPanel();

  clickOn(noteField()!);
  expect(noteField()).not.toBeNull();

  clickOn(document.querySelector('.article-content')!);

  await waitFor(() => expect(noteField()).toBeNull());
});

test('[add-article-recommendations#2.1] only one of the toolbar panels is open', async () => {
  signedIn(anna);
  await openArticle();
  await openPanel();
  const lists = screen.getByRole('button', { name: 'Listeye Ekle' });

  // Klavyeyle açma: dışarı tıklama olayı üretilmez.
  fireEvent.click(lists);

  await waitFor(() => expect(noteField()).toBeNull());
  expect(lists.getAttribute('aria-expanded')).toBe('true');

  fireEvent.click(shareButton()!);

  await waitFor(() => expect(noteField()).not.toBeNull());
  expect(lists.getAttribute('aria-expanded')).toBe('false');
});

test('[add-article-recommendations#2.1] a user without followers sees the sentence and no Gönder', async () => {
  followers = [];
  signedIn(jake);
  await openArticle();

  fireEvent.click(await findShareButton());

  await screen.findByText('Önerebileceğiniz bir takipçiniz yok.');
  expect(screen.queryByRole('button', { name: 'Gönder' })).toBeNull();
});

// --- 2.1: paneldeki boşluklar ve not yazısı ------------------------------------------------------

type Styles = ReturnType<typeof computedStyles>;

function display(styles: Styles, element: Element): string {
  const declared = styles.value(element, 'display');
  if (declared) return declared;
  if (element.matches('span, a, label, strong, em')) return 'inline';
  if (element.matches('input, button, textarea, select')) return 'inline-block';
  return 'block';
}

const isContainer = (styles: Styles, element: Element) =>
  /flex|grid/.test(display(styles, element));

// Belgede önce gelen `upper`ın alt kenarı ile `lower`ın üst kenarı arasındaki px.
function verticalGap(styles: Styles, upper: Element, lower: Element): number {
  expect(
    upper.compareDocumentPosition(lower) & Node.DOCUMENT_POSITION_FOLLOWING,
    'alttaki öğe sonra gelmeli',
  ).toBeTruthy();

  let common = upper.parentElement!;
  while (!common.contains(lower)) common = common.parentElement!;

  const chain = (element: Element) => {
    const nodes = [element];
    while (nodes[nodes.length - 1].parentElement !== common) {
      nodes.push(nodes[nodes.length - 1].parentElement!);
    }
    return nodes;
  };

  let added = 0; // toplanan boşluklar
  let collapsed = 0; // birleşen (collapse) blok margin'leri

  // İki öğe arasında kalan boş ayraç öğeleri de yer kaplar.
  const spacer = (element: Element) => {
    if (element.textContent?.trim() || element.querySelector('input, textarea, button, select')) {
      return;
    }
    if (display(styles, element) === 'none') return;
    for (const property of ['height', 'padding-top', 'padding-bottom', 'margin-bottom']) {
      added += styles.length(element, property);
    }
  };

  const walk = (nodes: Element[], side: 'top' | 'bottom') => {
    nodes.forEach((node, index) => {
      const parent = node.parentElement!;
      const kind = display(styles, node);
      // Satır içi öğenin dikey margin'i yerleşimi etkilemez (flex/grid öğesi değilse).
      if (kind !== 'inline' || isContainer(styles, parent)) {
        const margin = styles.length(node, `margin-${side}`);
        if (/^(block|flex|grid|list-item)$/.test(kind) && !isContainer(styles, parent)) {
          collapsed = Math.max(collapsed, margin);
        } else {
          added += margin;
        }
      }
      if (index > 0) {
        added += styles.length(node, `padding-${side}`);
        added += styles.length(node, `border-${side}-width`);
      }
      if (parent !== common) {
        let sibling = side === 'bottom' ? node.nextElementSibling : node.previousElementSibling;
        while (sibling) {
          spacer(sibling);
          sibling = side === 'bottom' ? sibling.nextElementSibling : sibling.previousElementSibling;
        }
      }
    });
  };

  const above = chain(upper);
  const below = chain(lower);
  walk(above, 'bottom');
  walk(below, 'top');

  let between = above[above.length - 1].nextElementSibling;
  while (between && between !== below[below.length - 1]) {
    spacer(between);
    between = between.nextElementSibling;
  }

  if (isContainer(styles, common)) {
    const flow = `${styles.value(common, 'flex-direction') ?? ''} ${styles.value(common, 'flex-flow') ?? ''}`;
    const row = /flex/.test(display(styles, common)) && !/column/.test(flow);
    const wraps = /wrap/.test(
      `${styles.value(common, 'flex-wrap') ?? ''} ${styles.value(common, 'flex-flow') ?? ''}`.replace(
        'nowrap',
        '',
      ),
    );
    // Sarmayan yatay flex içinde öğeler yan yanadır; aralarında dikey boşluk olmaz.
    if (row && !wraps) return 0;
    added += styles.length(common, 'row-gap');
  }

  return added + collapsed;
}

function expectGap(first: Element, second: Element, what: string) {
  const ordered = first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING;
  const [upper, lower] = ordered ? [first, second] : [second, first];
  for (const width of [1280, 360]) {
    const gap = verticalGap(computedStyles(width), upper, lower);
    expect(gap, `${what}, ${width}px`).toBeGreaterThanOrEqual(8);
  }
}

test('[add-article-recommendations#2.1] the panel fields, the button and the messages are spaced', async () => {
  signedIn(jake);
  await openArticle();
  await openPanel();
  choose('veli');

  expectGap(recipientSelect()!, noteField()!, 'alıcı - not');
  expectGap(noteField()!, sendButton()!, 'not - Gönder');

  write('a'.repeat(281));
  await send();
  await waitFor(() => expect(panelErrors()).toHaveLength(1));
  expectGap(sendButton()!, panelErrors()[0], 'Gönder - hata listesi');

  write('Kısa not');
  await send();
  const confirmation = await screen.findByText('Öneri gönderildi');
  expectGap(sendButton()!, confirmation, 'Gönder - onay metni');
});

test.each([1280, 360])(
  '[add-article-recommendations#2.1] the note is written in 16 px at %i px',
  async (width) => {
    signedIn(jake);
    await openArticle();
    await openPanel();
    const styles = computedStyles(width);

    // Bildirim yoksa tarayıcı `textarea` yazısını 16 px'ten küçük gösterir.
    expect(styles.declared(noteField()!, 'font-size')).toBeDefined();
    expect(styles.fontSize(noteField()!)).toBe(16);
  },
);

// --- 2.2: alıcı seçimi ---------------------------------------------------------------------------

test('[add-article-recommendations#2.2] the select opens on the empty choice and Gönder waits for a recipient', async () => {
  signedIn(jake);
  await openArticle();
  await openPanel();

  expect(recipientSelect()!.value).toBe('');
  expect(recipientSelect()!.selectedOptions[0].textContent?.trim()).toBe('Takipçi seçin');
  expect(optionTexts()).toEqual(['Takipçi seçin', 'ayse', 'veli']);
  expect(sendButton()!.disabled).toBe(true);

  write('Oku');
  expect(sendButton()!.disabled).toBe(true);

  choose('ayse');
  expect(sendButton()!.disabled).toBe(false);

  fireEvent.change(recipientSelect()!, { target: { value: '' } });
  expect(sendButton()!.disabled).toBe(true);
});

test('[add-article-recommendations#2.2] already recommended followers cannot be chosen', async () => {
  followers = [follower('ayse'), follower('veli', true)];
  signedIn(jake);
  await openArticle();
  await openPanel();

  expect(optionTexts()).toEqual(['Takipçi seçin', 'ayse', 'veli (önerildi)']);
  expect(option('veli (önerildi)')!.disabled).toBe(true);
  expect(option('ayse')!.disabled).toBe(false);
});

test('[add-article-recommendations#2.2] the recipient becomes unavailable right after sending', async () => {
  signedIn(jake);
  await openArticle();
  await openPanel();

  choose('veli');
  await send();

  await screen.findByText('Öneri gönderildi');
  await waitFor(() => expect(option('veli (önerildi)')?.disabled).toBe(true));
  expect(option('ayse')!.disabled).toBe(false);
  expect(posts()[0].body.recommendation.note ?? '').toBe('');
});

// --- 2.3: hata mesajları -------------------------------------------------------------------------

test.each([
  ['recommendation', 'already sent', 'Bu yazıyı bu kişiye zaten önerdiniz'],
  ['recommendation', 'daily limit reached', 'Günde en fazla on öneri gönderebilirsiniz'],
  ['recipient', 'not a follower', 'Bu kişi takipçiniz değil'],
  ['note', 'is too long (maximum is 280 characters)', 'Metin en fazla 280 karakter olabilir'],
])(
  '[add-article-recommendations#2.3] "%s %s" is shown in Turkish and the note is kept',
  async (field, message, sentence) => {
    postAnswer = () => failure(field, message);
    signedIn(jake);
    await openArticle();
    await openPanel();
    const note = 'a'.repeat(281);

    choose('veli');
    write(note);
    await send();

    await waitFor(() => expect(panelErrors()).toHaveLength(1));
    expect(panelErrors()[0].textContent?.trim()).toBe(sentence);
    expect(noteField()!.value).toBe(note);
    expect(screen.queryByText('Öneri gönderildi')).toBeNull();
  },
);

// --- 2.4: bildirimler sayfası --------------------------------------------------------------------

const recommendation = (note: string | null) => ({
  id: 5,
  type: 'recommendation',
  actor: { username: 'ali', bio: null, image: null, following: false },
  article: { slug: dragon.slug, title: dragon.title },
  recommendation: { note },
  read: false,
  createdAt: '2026-12-30T10:00:00.000Z',
});

const sentence = `ali, ${dragon.title} makalesini size önerdi`;

async function findNotificationLink() {
  await waitFor(() =>
    expect(document.querySelector('.notification-item a')?.textContent).toContain(sentence),
  );
  return document.querySelector<HTMLAnchorElement>('.notification-item a')!;
}

test('[add-article-recommendations#2.4] the notification shows the sentence and the note as text and leads to the article', async () => {
  notifications = [recommendation('<b>bak</b>')];
  signedIn(anna);
  await openApp('/notifications');

  const link = await findNotificationLink();

  expect(link.textContent).toContain('<b>bak</b>');
  expect(link.querySelector('b')).toBeNull();

  fireEvent.click(link);

  await waitFor(() => expect(address).toBe(`/article/${dragon.slug}`));
});

test('[add-article-recommendations#2.4] a recommendation without a note shows only the sentence', async () => {
  notifications = [recommendation(null)];
  signedIn(anna);
  await openApp('/notifications');

  const link = await findNotificationLink();

  expect(link.querySelector('.notification-text')?.textContent ?? link.textContent).not.toContain(
    'null',
  );
});
