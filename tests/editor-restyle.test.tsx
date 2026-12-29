// restyle-editor-and-settings unit test'leri (editör). Uygulamaya yalnızca <App /> (router
// içinde), fetch ve localStorage üzerinden erişir. Kapağın renkleri prototipteki `pal` kuralıyla
// `.cover` öğesinde (ya da içindeki/çevresindeki bir öğede) inline `--cb`, `--cp`, `--ch`, `--ct`
// CSS değişkenleri olarak beklenir.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PAL, art, hash } from './kanal-prototype';

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'header.payload.signature',
};

const dragon = {
  slug: 'how-to-train-your-dragon',
  title: 'Ejderha nasıl eğitilir',
  description: 'Hiç merak ettiniz mi?',
  body: 'Bir Jacobian gerekir',
  tagList: ['ejderha', 'eğitim'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  draft: false,
  publishAt: null,
  favorited: false,
  favoritesCount: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;
let posted: unknown[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  if (route === 'POST /api/articles') {
    const { article } = JSON.parse(String(init?.body));
    posted.push(article);
    return json(201, { article: { ...dragon, ...article } });
  }
  return routes[route]?.() ?? json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  posted = [];
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user': () => json(200, { user: jake }),
  };
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openEditor(path = '/editor') {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelector('input[name="title"]')).not.toBeNull());
}

async function openArticleEditor(overrides: Partial<typeof dragon> = {}) {
  const article = { ...dragon, ...overrides };
  routes[`GET /api/articles/${article.slug}`] = () => json(200, { article });
  await openEditor(`/editor/${article.slug}`);
}

const input = (selector: string) => {
  const element = document.querySelector<HTMLInputElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
};

const titleInput = () => input('input[name="title"]');
const tagInput = () => input('input[placeholder="Etiket girin"]');

const fillTitle = (value: string) => fireEvent.change(titleInput(), { target: { value } });

function addTag(tag: string) {
  fireEvent.change(tagInput(), { target: { value: tag } });
  fireEvent.keyDown(tagInput(), { key: 'Enter', code: 'Enter' });
}

function removeTag(tag: string) {
  const icon = Array.from(document.querySelectorAll('.tag-list .ion-close-round')).find(
    (element) => element.parentElement?.textContent?.trim() === tag,
  );
  expect(icon, `"${tag}" etiketinin silme ikonu`).toBeTruthy();
  fireEvent.click(icon!);
}

function cover() {
  const element = document.querySelector('.editor-page .cover');
  expect(element, '.editor-page .cover').not.toBeNull();
  return element!;
}

const shownPaths = () =>
  Array.from(cover().querySelectorAll('svg path')).map((path) => path.getAttribute('d'));

const expectedPaths = (title: string) =>
  Array.from(
    new DOMParser()
      .parseFromString(art(title, 18, 5), 'text/html')
      .querySelectorAll('svg path'),
  ).map((path) => path.getAttribute('d'));

function colors() {
  const element = cover();
  const styled = [
    element.closest<HTMLElement>('[style*="--cb"]'),
    element as HTMLElement,
    ...element.querySelectorAll<HTMLElement>('[style]'),
  ].find((candidate) => candidate?.style.getPropertyValue('--cb'));
  return ['--cb', '--cp', '--ch', '--ct'].map((name) =>
    styled?.style.getPropertyValue(name).trim().toLowerCase(),
  );
}

const paletteIndex = (tag: string) => hash(tag) % 6;
const paletteOf = (tag: string) => PAL[paletteIndex(tag)];

// İlk etiketin sırası 0 değildir; ikincisinin sırası ilkinden farklıdır.
const candidates = ['ekip', 'mimari', 'test', 'devops', 'performans', 'inceleme', 'operasyon'];
const first = candidates.find((tag) => paletteIndex(tag) !== 0)!;
const second = candidates.find((tag) => paletteIndex(tag) !== paletteIndex(first))!;

// 1.2: kapak önizlemesi

test('[restyle-editor-and-settings#1.2] the new article editor shows a hidden cover above the form', async () => {
  await openEditor();

  expect(cover().getAttribute('aria-hidden')).toBe('true');
  expect(cover().querySelector('svg')).not.toBeNull();
  expect(
    cover().compareDocumentPosition(titleInput()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(shownPaths()).toEqual(expectedPaths(''));
  expect(colors()).toEqual(PAL[0]);
});

test('[restyle-editor-and-settings#1.2] the pattern follows the title as it is typed', async () => {
  await openEditor();

  for (const title of ['Okunabilir kod incelemesi', 'Kuyruklar yalan söylemez', '']) {
    fillTitle(title);
    expect(shownPaths()).toEqual(expectedPaths(title));
  }
});

test('[restyle-editor-and-settings#1.2] the colours come from the first added tag', async () => {
  await openEditor();

  fireEvent.change(tagInput(), { target: { value: first } });
  expect(colors()).toEqual(PAL[0]);

  addTag(first);
  expect(colors()).toEqual(paletteOf(first));

  addTag(second);
  expect(colors()).toEqual(paletteOf(first));

  removeTag(first);
  expect(colors()).toEqual(paletteOf(second));

  removeTag(second);
  expect(colors()).toEqual(PAL[0]);
});

test('[restyle-editor-and-settings#1.2] /editor/:slug shows the cover of the saved title and first tag', async () => {
  await openArticleEditor({ tagList: [first, second] });

  expect(cover().getAttribute('aria-hidden')).toBe('true');
  expect(shownPaths()).toEqual(expectedPaths(dragon.title));
  expect(colors()).toEqual(paletteOf(first));
});

// 1.3: buton çubuğu

const BUTTONS = ['Makaleyi Yayımla', 'Taslak Kaydet', 'Makaleyi Zamanla', 'Önizle'];

const editorButtons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.editor-page .publish-bar button'));

test('[restyle-editor-and-settings#1.3] the buttons are no longer floated and only publish is primary', async () => {
  await openEditor();

  const buttons = editorButtons();
  expect(buttons.map((button) => button.textContent?.trim())).toEqual(BUTTONS);
  for (const button of buttons) {
    expect(button.classList.contains('pull-xs-right'), button.textContent!).toBe(false);
  }
  expect(buttons.map((button) => button.classList.contains('btn-primary'))).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

test('[restyle-editor-and-settings#1.3] a published article has publish and preview, not floated', async () => {
  await openArticleEditor();

  const buttons = editorButtons();
  expect(buttons.map((button) => button.textContent?.trim())).toEqual([
    'Makaleyi Yayımla',
    'Önizle',
  ]);
  for (const button of buttons) {
    expect(button.classList.contains('pull-xs-right'), button.textContent!).toBe(false);
  }
  expect(buttons.map((button) => button.classList.contains('btn-primary'))).toEqual([true, false]);
});

// 1.5: yeni yerleşimde editörün davranışı

test('[restyle-editor-and-settings#1.5] publishing from the editor with a cover sends the typed article', async () => {
  await openEditor();

  fillTitle('Okunabilir kod incelemesi');
  fireEvent.change(input('input[name="description"]'), { target: { value: 'Özet' } });
  fireEvent.change(document.querySelector('textarea[name="body"]')!, {
    target: { value: 'Metin' },
  });
  addTag(first);
  expect(shownPaths()).toEqual(expectedPaths('Okunabilir kod incelemesi'));

  fireEvent.click(screen.getByRole('button', { name: 'Makaleyi Yayımla' }));

  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0]).toEqual({
    title: 'Okunabilir kod incelemesi',
    description: 'Özet',
    body: 'Metin',
    tagList: [first],
    draft: false,
  });
});
