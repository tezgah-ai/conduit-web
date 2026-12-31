// add-article-listen unit test'leri. Uygulamaya <App /> (router içinde), fetch, localStorage,
// standart `speechSynthesis` / `SpeechSynthesisUtterance`, `pagehide` / `pageshow` olayları ve
// public/styles.css üzerinden erişir. jsdom sesli okuma yapmadığı için ikisinin sahtesi kullanılır;
// jsdom yerleşim de yapmadığı için 360 px genişlikte yana kayma burada ölçülmez.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const user = (username: string) => ({
  username,
  email: `${username}@example.com`,
  bio: null,
  image: null,
  token: `${username}.payload.signature`,
  hideCovers: false,
  notificationPreferences: {
    follow: true,
    comment: true,
    favorite: true,
    mention: true,
    reply: true,
    article: true,
  },
});

type User = ReturnType<typeof user>;

// Makalenin yazarı jake'tir.
const jake = user('jake');

const fence = (...lines: string[]) => ['```', ...lines, '```'].join('\n');

const plain = 'Birinci cümle. İkinci cümle! Üçüncü cümle? Dördüncü cümle.';

const base = {
  id: 1,
  slug: 'dinlenen-yazi',
  title: 'Dinlenen yazı',
  description: 'Okunmayacak açıklama',
  body: plain,
  tagList: ['okunmayacaketiket'],
  createdAt: '2026-12-30T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  contentWarning: null as string | null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let article: typeof base;
let account: User | null;
let navigateTo: (path: string) => unknown;

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const path = url.pathname;
  const articlePath = `/api/articles/${article.slug}`;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (path === '/api/user' && account) return json(200, { user: account });
  if (path === articlePath) return json(200, { article });
  if (path === `${articlePath}/comments`) return json(200, { comments: [] });
  if (path === '/api/draft-links/paylasim') {
    return json(200, { article: { ...article, draft: true } });
  }
  return json(404, { errors: { article: ['not found'] } });
}

// --- sahte sesli okuma ---

class FakeUtterance extends EventTarget {
  text: string;
  lang = '';
  voice: unknown = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onstart: ((event: Event) => void) | null = null;
  onend: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onpause: ((event: Event) => void) | null = null;
  onresume: ((event: Event) => void) | null = null;
  onboundary: ((event: Event) => void) | null = null;
  onmark: ((event: Event) => void) | null = null;

  constructor(text = '') {
    super();
    this.text = text;
  }

  fire(type: 'start' | 'end' | 'error', error?: string) {
    const event = Object.assign(new Event(type), { utterance: this, error });
    this[`on${type}`]?.(event);
    this.dispatchEvent(event);
  }
}

class FakeSynthesis extends EventTarget {
  // Sıradaki ilk öğe o an okunandır.
  queue: FakeUtterance[] = [];
  // Tarayıcıya verilen bütün metinler.
  given: FakeUtterance[] = [];
  // Sonuna kadar okunan metinler.
  heard: string[] = [];
  // İptal edilen metinlerin bildirdiği olay; tarayıcıya göre `error` ya da `end` gelir.
  cancelFires: 'error' | 'end' = 'error';
  paused = false;
  onvoiceschanged = null;

  get speaking() {
    return this.queue.length > 0;
  }

  get pending() {
    return this.queue.length > 1;
  }

  speak(utterance: FakeUtterance) {
    this.queue.push(utterance);
    this.given.push(utterance);
  }

  // Gerçek tarayıcıdaki gibi iptal olayları sonradan gelir.
  cancel() {
    const canceled = this.queue.splice(0);
    setTimeout(() => {
      canceled.forEach((utterance, index) => {
        if (this.cancelFires === 'end') utterance.fire('end');
        else utterance.fire('error', index === 0 ? 'interrupted' : 'canceled');
      });
    }, 0);
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  getVoices() {
    return [];
  }
}

let synth: FakeSynthesis;

beforeEach(() => {
  article = base;
  account = null;
  synth = new FakeSynthesis();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-paper');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});

function supportSpeech() {
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
}

const content = () => document.querySelector<HTMLElement>('.article-content');

async function openApp() {
  vi.resetModules();
  const { MemoryRouter, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function Probe() {
    navigateTo = useNavigate();
    return null;
  }

  render(
    <MemoryRouter initialEntries={[`/article/${article.slug}`]}>
      <App />
      <Probe />
    </MemoryRouter>,
  );
}

async function openArticle() {
  await openApp();
  await waitFor(() => expect(content()?.textContent?.trim()).toBeTruthy());
}

const NAMES = ['Dinle', 'Duraklat', 'Sürdür', 'Durdur'];
const button = (name: string) => screen.queryByRole('button', { name });
const shownButtons = () => NAMES.filter((name) => button(name) !== null);

async function expectButtons(...names: string[]) {
  await waitFor(() => expect(shownButtons()).toEqual(names));
}

async function press(name: string) {
  const target = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(target);
  });
}

// Bekleyen olayları ve state güncellemelerini işler.
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

async function current() {
  await waitFor(() => expect(synth.queue.length).toBeGreaterThan(0));
  return synth.queue[0];
}

async function playOne() {
  const utterance = await current();
  await act(async () => {
    synth.queue.shift();
    synth.heard.push(utterance.text);
    utterance.fire('start');
    utterance.fire('end');
  });
}

// `word` geçen metin okunmaya başlayana kadar ilerler.
async function playUntil(word: string) {
  for (let step = 0; step < 500; step++) {
    const utterance = await current();
    if (utterance.text.includes(word)) {
      await act(async () => utterance.fire('start'));
      return;
    }
    await playOne();
  }
  throw new Error(`not spoken: ${word}`);
}

// Sıra boşalana kadar okur.
async function finish() {
  await current();
  for (let step = 0; step < 500; step++) {
    await settle();
    if (synth.queue.length === 0) return;
    await playOne();
  }
  throw new Error('speech never ends');
}

const words = (text: string) => text.replace(/[.,;:!?…]/g, ' ').split(/\s+/).filter(Boolean);
const heardWords = () => words(synth.heard.join(' '));
const squeeze = (texts: string[]) => texts.join('').replace(/\s+/g, '');

// --- 1.1: okunacak metin ---

test('[add-article-listen#1.1] code, buttons, images and addresses are not read', async () => {
  supportSpeech();
  article = {
    ...base,
    body: [
      '## Bölüm',
      '',
      'Önce `satirkodu` sonra [bağlantı](https://example.com/adres) gelir.',
      '',
      fence('gizliblok = 1'),
      '',
      '    girintiliblok',
      '',
      '![resimyazisi](https://example.com/resim.png)',
      '',
      'Son.',
    ].join('\n'),
  };
  await openArticle();

  await press('Dinle');
  await finish();

  expect(heardWords()).toEqual(words('Dinlenen yazı Bölüm Önce sonra bağlantı gelir Son'));
});

test('[add-article-listen#1.1] headings, paragraphs, list items and cells end a sentence', async () => {
  supportSpeech();
  article = {
    ...base,
    body: [
      '## Meyveler',
      '',
      'Giriş paragrafı',
      '',
      '- Elma',
      '- Armut',
      '',
      '| Ad | Renk |',
      '|---|---|',
      '| Kiraz | Kırmızı |',
      '',
      'Kapanış',
    ].join('\n'),
  };
  await openArticle();

  await press('Dinle');
  await finish();

  expect(synth.heard.map((text) => words(text).join(' '))).toEqual([
    'Dinlenen yazı',
    'Meyveler',
    'Giriş paragrafı',
    'Elma',
    'Armut',
    'Ad',
    'Renk',
    'Kiraz',
    'Kırmızı',
    'Kapanış',
  ]);
});

// --- 1.2: parçalar, sıra ve dil ---

test('[add-article-listen#1.2] the title is read first and everything is Turkish', async () => {
  supportSpeech();
  await openArticle();

  await press('Dinle');
  await finish();

  expect(words(synth.heard[0])).toEqual(['Dinlenen', 'yazı']);
  expect(heardWords()).toEqual(words(`Dinlenen yazı ${plain}`));
  expect(synth.given.map((utterance) => utterance.lang)).toEqual(synth.given.map(() => 'tr-TR'));
});

test('[add-article-listen#1.2] a long sentence is split between words into 200 characters', async () => {
  supportSpeech();
  const long = Array.from({ length: 80 }, (_, index) => `sözcük${index}`).join(' ');
  article = { ...base, body: [long, '', 'Bitiş.'].join('\n') };
  await openArticle();

  await press('Dinle');
  await finish();

  expect(heardWords()).toEqual(words(`Dinlenen yazı ${long} Bitiş`));
  for (const { text } of synth.given) expect(text.length).toBeLessThanOrEqual(200);
});

test('[add-article-listen#1.2] a single word without a boundary is split too', async () => {
  supportSpeech();
  const word = 'abcdefghi'.repeat(50);
  article = { ...base, body: word };
  await openArticle();

  await press('Dinle');
  await finish();

  expect(squeeze(synth.heard.slice(1))).toBe(word);
  for (const { text } of synth.given) expect(text.length).toBeLessThanOrEqual(200);
});

// --- 1.3: düğmeler ---

test('[add-article-listen#1.3] Dinle is above the body and nothing is read by itself', async () => {
  supportSpeech();
  await openArticle();

  const listen = await screen.findByRole('button', { name: 'Dinle' });
  await settle();

  expect(shownButtons()).toEqual(['Dinle']);
  expect(content()!.contains(listen)).toBe(false);
  expect(listen.compareDocumentPosition(content()!) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  expect(synth.given).toEqual([]);
});

test('[add-article-listen#1.3] the buttons follow the reading state', async () => {
  supportSpeech();
  await openArticle();

  await press('Dinle');
  await expectButtons('Duraklat', 'Durdur');
  await press('Duraklat');
  await expectButtons('Sürdür', 'Durdur');
  await press('Sürdür');
  await expectButtons('Duraklat', 'Durdur');
  await finish();
  await expectButtons('Dinle');
});

test.each(['speechSynthesis', 'SpeechSynthesisUtterance'])(
  '[add-article-listen#1.3] there is no button when only %s is missing',
  async (missing) => {
    // Önce ikisi de varken düğme görünür; sonra biri eksik açılır.
    supportSpeech();
    await openArticle();
    await screen.findByRole('button', { name: 'Dinle' });
    cleanup();
    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', vi.fn(fakeFetch));
    vi.stubGlobal('scrollTo', vi.fn());
    if (missing !== 'speechSynthesis') vi.stubGlobal('speechSynthesis', synth);
    if (missing !== 'SpeechSynthesisUtterance') {
      vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    }

    await openArticle();
    await settle();

    expect(shownButtons()).toEqual([]);
    expect(content()!.textContent).toContain('Birinci cümle.');
  },
);

test('[add-article-listen#1.3] the content warning gate has no Dinle until accepted', async () => {
  supportSpeech();
  article = { ...base, contentWarning: 'Şiddet' };
  await openApp();
  const accept = await screen.findByRole('button', { name: 'Yine de oku' });

  expect(shownButtons()).toEqual([]);
  await act(async () => {
    fireEvent.click(accept);
  });

  await expectButtons('Dinle');
});

test('[add-article-listen#1.3] the author gets Dinle on a draft, the shared draft page does not', async () => {
  supportSpeech();
  account = jake;
  localStorage.setItem('jwtToken', jake.token);
  article = { ...base, draft: true };
  await openArticle();
  await expectButtons('Dinle');

  await act(async () => {
    await navigateTo('/draft/paylasim');
  });
  await waitFor(() =>
    expect(document.querySelector('.article-page .banner')?.textContent).toContain('Taslak'),
  );
  await settle();

  expect(shownButtons()).toEqual([]);
});

// --- 1.4: duraklatma, sürdürme, durdurma ---

test.each(['error', 'end'] as const)(
  '[add-article-listen#1.4] Duraklat cancels and Sürdür restarts the sentence (canceled fires %s)',
  async (fires) => {
    supportSpeech();
    synth.cancelFires = fires;
    await openArticle();
    await press('Dinle');
    await playUntil('Üçüncü');

    await press('Duraklat');
    await settle();

    expect(synth.queue).toEqual([]);
    await expectButtons('Sürdür', 'Durdur');
    expect(screen.queryByText('Sesli okunamadı')).toBeNull();

    synth.heard = [];
    await press('Sürdür');
    await settle();
    await expectButtons('Duraklat', 'Durdur');
    await finish();

    expect(heardWords()).toEqual(words('Üçüncü cümle Dördüncü cümle'));
  },
);

test('[add-article-listen#1.4] a split sentence resumes from its beginning', async () => {
  supportSpeech();
  const long = Array.from({ length: 80 }, (_, index) => `sözcük${index}`).join(' ');
  article = { ...base, body: `Kısa giriş. ${long}.` };
  await openArticle();
  await press('Dinle');
  await playUntil('sözcük70');

  await press('Duraklat');
  await settle();
  synth.heard = [];
  await press('Sürdür');
  await finish();

  expect(heardWords()).toEqual(words(long));
});

test('[add-article-listen#1.4] Durdur ends the reading and Dinle starts from the title', async () => {
  supportSpeech();
  await openArticle();
  await press('Dinle');
  await playUntil('İkinci');

  await press('Durdur');
  await settle();

  expect(synth.queue).toEqual([]);
  await expectButtons('Dinle');
  expect(screen.queryByText('Sesli okunamadı')).toBeNull();

  synth.heard = [];
  await press('Dinle');
  await finish();

  expect(heardWords()).toEqual(words(`Dinlenen yazı ${plain}`));
});

// --- 1.5: sayfadan ayrılma ---

test('[add-article-listen#1.5] leaving the article inside the app cancels the reading', async () => {
  supportSpeech();
  await openArticle();
  await press('Dinle');
  await playUntil('İkinci');

  await act(async () => {
    await navigateTo('/');
  });
  await settle();

  expect(content()).toBeNull();
  expect(synth.queue).toEqual([]);
});

test.each([
  ['reading', false],
  ['paused', true],
])(
  '[add-article-listen#1.5] pagehide cancels while %s and a restored page shows Dinle',
  async (_state, pause) => {
    supportSpeech();
    await openArticle();
    await press('Dinle');
    await playUntil('İkinci');
    if (pause) await press('Duraklat');

    await act(async () => {
      window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
    });
    await settle();

    expect(synth.queue).toEqual([]);

    await act(async () => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    });
    await expectButtons('Dinle');
    expect(screen.queryByText('Sesli okunamadı')).toBeNull();

    synth.heard = [];
    await press('Dinle');
    await finish();
    expect(words(synth.heard[0])).toEqual(['Dinlenen', 'yazı']);
  },
);

// --- 1.6: okuma hatası ---

test('[add-article-listen#1.6] a speech error shows Sesli okunamadı and Dinle', async () => {
  supportSpeech();
  await openArticle();
  await press('Dinle');
  const utterance = await current();

  await act(async () => {
    synth.queue.shift();
    utterance.fire('error', 'synthesis-failed');
  });
  await settle();

  const message = screen.getByText('Sesli okunamadı');
  expect(computedStyles().displayed(message)).toBe(true);
  await expectButtons('Dinle');
  expect(synth.queue).toEqual([]);
});

test.each(['interrupted', 'canceled'])(
  '[add-article-listen#1.6] an %s event is not reported as a failure',
  async (error) => {
    supportSpeech();
    await openArticle();
    await press('Dinle');
    const utterance = await current();

    await act(async () => {
      synth.queue.shift();
      utterance.fire('error', error);
    });
    await settle();

    expect(screen.queryByText('Sesli okunamadı')).toBeNull();
  },
);

// --- 1.7: klavye odağı, yazdırma ve temalar ---

test('[add-article-listen#1.7] keyboard focus stays on the speech buttons as they change', async () => {
  supportSpeech();
  await openArticle();
  const expectFocus = async () => {
    await settle();
    expect(NAMES.map(button).filter(Boolean)).toContain(document.activeElement);
  };
  const activate = async (name: string) => {
    const target = await screen.findByRole('button', { name });
    target.focus();
    await press(name);
    await expectFocus();
  };

  await activate('Dinle');
  await activate('Duraklat');
  await activate('Sürdür');
  await activate('Durdur');
  await activate('Dinle');
  // Okuma kendiliğinden bitince de odak kaybolmaz.
  button('Duraklat')!.focus();
  await finish();
  await expectButtons('Dinle');
  await expectFocus();
});

test('[add-article-listen#1.7] none of the buttons is printed', async () => {
  supportSpeech();
  await openArticle();
  // A4 kâğıdın CSS px genişliği.
  const expectHidden = () => {
    const print = computedStyles(794, 'print');
    for (const name of shownButtons()) expect(print.displayed(button(name)!), name).toBe(false);
  };

  await expectButtons('Dinle');
  expectHidden();
  await press('Dinle');
  await expectButtons('Duraklat', 'Durdur');
  expectHidden();
  await press('Duraklat');
  await expectButtons('Sürdür', 'Durdur');
  expectHidden();
});

test.each([
  ['white', {}],
  ['paper', { paper: 'on' }],
  ['dark', { theme: 'dark' }],
] as [string, Record<string, string>][])(
  '[add-article-listen#1.7] the buttons are readable on the %s ground',
  async (_ground, stored) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
    supportSpeech();
    await openArticle();
    const expectReadable = () => {
      const styles = computedStyles();
      for (const name of shownButtons()) {
        const target = button(name)!;
        expect(styles.displayed(target), name).toBe(true);
        expect(
          contrast(styles.color(target), styles.visibleBackground(target)),
          name,
        ).toBeGreaterThanOrEqual(4.5);
      }
    };

    await expectButtons('Dinle');
    expectReadable();
    await press('Dinle');
    await expectButtons('Duraklat', 'Durdur');
    expectReadable();
    await press('Duraklat');
    await expectButtons('Sürdür', 'Durdur');
    expectReadable();
  },
);
