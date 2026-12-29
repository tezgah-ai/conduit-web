// add-editor-format-toolbar unit test'leri: araç çubuğu. Uygulamaya <App /> (router içinde),
// fetch ve localStorage üzerinden erişir. jsdom'da `document.execCommand` yoktur; onu kullanan
// testler yalnızca `insertText`'i taklit eden bir sürümünü kendileri tanımlar.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles, contrast } from './css-cascade';

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const jake = {
  username: 'jake',
  email: 'jake@example.com',
  bio: null,
  image: null,
  token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: '1', exp: 4102444800 })}.signature`,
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

const dragon = {
  slug: 'ejderha',
  title: 'Ejderha nasıl eğitilir',
  description: 'Hiç merak ettiniz mi?',
  body: 'Kayıtlı gövde',
  tagList: ['ejderha'],
  series: null,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  draft: false,
  publishAt: null,
  favorited: false,
  favoritesCount: 0,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const NAMES = ['Kalın', 'Eğik', 'Başlık', 'Liste', 'Link'];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let written: string[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const route = `${method} ${url.pathname}`;
  if (method !== 'GET') written.push(route);
  if (route === 'GET /api/user') return json(200, { user: jake });
  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/user/series') return json(200, { series: [] });
  if (route === `GET /api/articles/${dragon.slug}`) return json(200, { article: dragon });
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  written = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(document, 'execCommand');
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openEditor(path = '/editor') {
  localStorage.setItem('jwtToken', jake.token);
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelector('textarea[name="body"]')).not.toBeNull());
  await act(async () => {});
}

const body = () => document.querySelector<HTMLTextAreaElement>('textarea[name="body"]')!;
const toolbar = () => screen.getByRole('toolbar', { name: 'Biçimlendirme' });
const toolButtons = () => within(toolbar()).getAllByRole('button') as HTMLButtonElement[];
const tool = (name: string) =>
  within(toolbar()).getByRole('button', { name }) as HTMLButtonElement;

function write(value: string, selection = '') {
  fireEvent.change(body(), { target: { value } });
  const start = selection ? value.indexOf(selection) : value.length;
  body().focus();
  body().setSelectionRange(start, start + selection.length);
}

// Gerçek bir tıklama gibi: odak önce butona geçer.
function press(name: string) {
  const button = tool(name);
  button.focus();
  fireEvent.click(button);
}

const selection = () => body().value.slice(body().selectionStart, body().selectionEnd);

function stubExecCommand(supported: boolean) {
  const execCommand = vi.fn((command: string, _ui?: boolean, text?: string) => {
    const area = document.activeElement;
    if (!supported || command !== 'insertText' || !(area instanceof HTMLTextAreaElement)) {
      return false;
    }
    const { selectionStart, selectionEnd, value } = area;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setValue.call(area, value.slice(0, selectionStart) + text + value.slice(selectionEnd));
    const cursor = selectionStart + String(text).length;
    area.setSelectionRange(cursor, cursor);
    area.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
  return execCommand;
}

// ---------------------------------------------------------------------------------------------
// 1.4: araç çubuğu
// ---------------------------------------------------------------------------------------------

test('[add-editor-format-toolbar#1.4] five non-submitting buttons stand above the body field', async () => {
  await openEditor();

  expect(toolButtons().map((button) => button.textContent?.trim())).toEqual(NAMES);
  for (const button of toolButtons()) {
    expect(button.type).toBe('button');
    expect(button.classList.contains('btn')).toBe(true);
    expect(button.disabled).toBe(false);
  }
  expect(toolbar().compareDocumentPosition(body()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('[add-editor-format-toolbar#1.4] a button changes the body and leaves focus and selection there', async () => {
  await openEditor();
  write('Bu kedi güzel', 'kedi');

  press('Kalın');

  await waitFor(() => expect(body().value).toBe('Bu **kedi** güzel'));
  await waitFor(() => expect(selection()).toBe('kedi'));
  expect(document.activeElement).toBe(body());
  expect(written).toEqual([]);

  press('Kalın');

  await waitFor(() => expect(body().value).toBe('Bu kedi güzel'));
  await waitFor(() => expect(selection()).toBe('kedi'));
  expect(document.activeElement).toBe(body());
});

test('[add-editor-format-toolbar#1.4] every button applies its own format on the edit page too', async () => {
  await openEditor(`/editor/${dragon.slug}`);
  const cases: [string, string][] = [
    ['Kalın', '**kedi**'],
    ['Eğik', '*kedi*'],
    ['Başlık', '## kedi'],
    ['Liste', '- kedi'],
    ['Link', '[kedi](https://)'],
  ];

  for (const [name, expected] of cases) {
    write('kedi', 'kedi');
    press(name);
    await waitFor(() => expect(body().value, name).toBe(expected));
    expect(document.activeElement, name).toBe(body());
  }
  expect(written).toEqual([]);
});

test('[add-editor-format-toolbar#1.4] the change is made with insertText so that it can be undone', async () => {
  const execCommand = stubExecCommand(true);
  await openEditor();
  write('Bu kedi güzel', 'kedi');

  press('Kalın');

  await waitFor(() => expect(body().value).toBe('Bu **kedi** güzel'));
  expect(execCommand.mock.calls.map(([command]) => command)).toContain('insertText');
  await waitFor(() => expect(selection()).toBe('kedi'));
  expect(document.activeElement).toBe(body());

  fireEvent.click(screen.getByRole('button', { name: 'Önizle' }));
  expect(
    document.querySelector('.editor-preview .article-content strong')?.textContent,
  ).toBe('kedi');
});

test('[add-editor-format-toolbar#1.4] the body is still changed when insertText is not supported', async () => {
  stubExecCommand(false);
  await openEditor();
  write('Bu kedi güzel', 'kedi');

  press('Kalın');

  await waitFor(() => expect(body().value).toBe('Bu **kedi** güzel'));
  await waitFor(() => expect(selection()).toBe('kedi'));
});

test('[add-editor-format-toolbar#1.6] the preview and the stored draft see the change', async () => {
  const { readDraft } = await import('../src/editorDrafts');
  await openEditor();
  write('kedi', 'kedi');

  press('Kalın');

  await waitFor(() => expect(readDraft(jake.token)?.body).toBe('**kedi**'));
  fireEvent.click(screen.getByRole('button', { name: 'Önizle' }));
  expect(
    document.querySelector('.editor-preview .article-content strong')?.textContent,
  ).toBe('kedi');
});

test('[add-editor-format-toolbar#1.4] the buttons are disabled while a draft waits for a choice', async () => {
  const { writeDraft } = await import('../src/editorDrafts');
  writeDraft(jake.token, undefined, {
    title: '',
    description: '',
    body: 'Yarım kalan gövde',
    tagList: [],
    series: '',
    publishAt: '',
  });
  await openEditor();

  expect(toolButtons()).toHaveLength(5);
  expect(toolButtons().every((button) => button.matches(':disabled'))).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'At' }));

  expect(toolButtons().some((button) => button.matches(':disabled'))).toBe(false);
});

// ---------------------------------------------------------------------------------------------
// 1.5: yerleşim ve temalar
// ---------------------------------------------------------------------------------------------

test('[add-editor-format-toolbar#1.5] the buttons are at least 44 px, 8 px apart and wrap', async () => {
  await openEditor();

  for (const width of [360, 1280]) {
    const styles = computedStyles(width);
    for (const button of toolButtons()) {
      const name = `${button.textContent} ${width}`;
      expect(styles.length(button, 'min-height'), name).toBeGreaterThanOrEqual(44);
      expect(
        Math.max(styles.length(button, 'min-width'), styles.fixedWidth(button, 'width')),
        name,
      ).toBeGreaterThanOrEqual(44);
    }
    const row = tool('Kalın').parentElement!;
    expect(styles.value(row, 'display')).toMatch(/flex$/);
    expect(styles.value(row, 'flex-wrap') ?? styles.value(row, 'flex-flow')).toMatch(/^(.* )?wrap$/);
    expect(styles.length(row, 'column-gap')).toBeGreaterThanOrEqual(8);
    expect(styles.length(row, 'row-gap')).toBeGreaterThanOrEqual(8);
  }
});

test('[add-editor-format-toolbar#1.5] the buttons are readable in the light and dark themes', async () => {
  await openEditor();

  for (const theme of ['light', 'dark']) {
    document.documentElement.setAttribute('data-theme', theme);
    const styles = computedStyles(1280);
    for (const button of toolButtons()) {
      expect(
        contrast(styles.color(button), styles.visibleBackground(button)),
        `${theme} ${button.textContent}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
});
