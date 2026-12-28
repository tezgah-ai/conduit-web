// fix-reading-option-buttons unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Görünüm, public/styles.css'in DOM'a uygulanmasıyla (./css-cascade)
// doğrulanır; jsdom yerleşim hesaplamaz, ölçüler bildirilen değerlerden bulunur.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { pageReady } from './page-ready';

const article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'anah', bio: null, image: null, following: false },
};

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const path = url.pathname;
  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === `/api/articles/${article.slug}`) return json(200, { article });
  if (path === `/api/articles/${article.slug}/comments`) return json(200, { comments: [] });
  return json(404, { errors: { article: ['not found'] } });
}

function resetDocument() {
  const root = document.documentElement;
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
}

beforeEach(() => {
  localStorage.clear();
  resetDocument();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  // Cihaz tercihi açık temadır (jsdom'da window.matchMedia yoktur).
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /prefers-color-scheme\s*:\s*light/.test(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetDocument();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const settingsButton = () => screen.getByRole('button', { name: 'Okuma ayarları' });

async function openPanel() {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[`/article/${article.slug}`]}>
      <App />
    </MemoryRouter>,
  );
  await pageReady();
  await waitFor(() => settingsButton());
  fireEvent.click(settingsButton());
}

type GroupName = 'Yazı boyutu' | 'Yazı tipi' | 'Zemin';

const options: Record<GroupName, string[]> = {
  'Yazı boyutu': ['Küçük', 'Normal', 'Büyük', 'En büyük'],
  'Yazı tipi': ['Tırnaklı', 'Düz'],
  Zemin: ['Beyaz', 'Kâğıt', 'Gece'],
};

const option = (group: GroupName, name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole('button', { name });

const allOptions = () =>
  (Object.keys(options) as GroupName[]).flatMap((group) =>
    options[group].map((name) => ({ name, element: option(group, name) })),
  );

// Telefon ve masaüstü genişliği.
const WIDTHS = [360, 1280];

// Kalıtımla gelen değer de sayılır; `normal` 400, `bold` 700'dür.
function weight(element: Element, width: number): string {
  const styles = computedStyles(width);
  let value: string | undefined;
  for (let node: Element | null = element; node && !value; node = node.parentElement) {
    value = styles.value(node, 'font-weight');
  }
  if (value === undefined || value === 'normal') return '400';
  return value === 'bold' ? '700' : value;
}

// Her seçenek butonunun kalınlığı, adıyla birlikte.
const weights = (width: number) =>
  Object.fromEntries(allOptions().map(({ name, element }) => [name, weight(element, width)]));

// Yalnızca verilen adlar 700, ötekiler 400'dür.
const boldOnly = (...bold: string[]) =>
  Object.fromEntries(
    Object.values(options)
      .flat()
      .map((name) => [name, bold.includes(name) ? '700' : '400']),
  );

const padding = (element: Element, width: number) => {
  const styles = computedStyles(width);
  return ['top', 'right', 'bottom', 'left'].map((side) =>
    styles.length(element, `padding-${side}`),
  );
};

test('[fix-reading-option-buttons#1.1] option buttons have normal weight unless selected, 4px 8px padding and are at least 44x44', async () => {
  await openPanel();

  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    for (const { name, element } of allOptions()) {
      const label = `${name} @ ${width}px`;
      if (element.getAttribute('aria-pressed') !== 'true') {
        expect(weight(element, width), label).toBe('400');
      }
      expect(padding(element, width), label).toEqual([4, 8, 4, 8]);
      expect(styles.length(element, 'min-height'), label).toBeGreaterThanOrEqual(44);
      expect(styles.length(element, 'min-width'), label).toBeGreaterThanOrEqual(44);
      expect(styles.length(element, 'border-top-left-radius'), label).toBe(9);
    }
  }
});

test('[fix-reading-option-buttons#1.1] the "Okuma ayarları" button keeps its weight, padding and pill shape', async () => {
  await openPanel();

  for (const width of WIDTHS) {
    const button = settingsButton();
    expect(weight(button, width)).toBe('700');
    expect(padding(button, width)).toEqual([4, 12, 4, 12]);
    expect(computedStyles(width).length(button, 'border-top-left-radius')).toBe(99);
  }
});

test('[fix-reading-option-buttons#1.2] only the selected option of each group is written at weight 700', async () => {
  await openPanel();

  for (const width of WIDTHS) {
    expect(weights(width), `${width}px`).toEqual(boldOnly('Normal', 'Tırnaklı', 'Beyaz'));
  }
});

test('[fix-reading-option-buttons#1.3] the bold weight moves to the newly selected option in every group', async () => {
  await openPanel();

  fireEvent.click(option('Yazı boyutu', 'Büyük'));
  expect(weights(360)).toEqual(boldOnly('Büyük', 'Tırnaklı', 'Beyaz'));

  fireEvent.click(option('Yazı tipi', 'Düz'));
  expect(weights(360)).toEqual(boldOnly('Büyük', 'Düz', 'Beyaz'));

  fireEvent.click(option('Zemin', 'Kâğıt'));
  expect(weights(360)).toEqual(boldOnly('Büyük', 'Düz', 'Kâğıt'));

  fireEvent.click(option('Zemin', 'Gece'));
  expect(weights(360)).toEqual(boldOnly('Büyük', 'Düz', 'Gece'));
});
