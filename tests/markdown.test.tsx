// replace-markdown-parser unit test'leri. Bileşene yalnızca <Markdown source="..." /> ile erişir
// ve oluşan DOM'u kontrol eder.
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Markdown } from '../src/Markdown';

afterEach(() => {
  cleanup();
});

const show = (...blocks: string[]) => render(<Markdown source={blocks.join('\n\n')} />).container;

const all = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll(selector));

const texts = (container: HTMLElement, selector: string) =>
  all(container, selector).map((element) => element.textContent?.trim());

const attributes = (container: HTMLElement, selector: string, name: string) =>
  all(container, selector).map((element) => element.getAttribute(name));

// Eski ayrıştırıcı entity'leri yazıldığı gibi gösterir; markdown-it karakter olarak gösterir.
const ENTITY = '&copy;';

// 1.1: paketler

test('[replace-markdown-parser#1.1] markdown-it is a dependency and its types are a dev dependency', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));

  expect(Object.keys(manifest.dependencies)).toContain('markdown-it');
  expect(Object.keys(manifest.devDependencies)).toContain('@types/markdown-it');
});

// 1.2: markdown-it ile gösterim

test('[replace-markdown-parser#1.2] raw HTML stays plain text while entities become characters', () => {
  const container = show('<b>ham</b>', ENTITY);

  expect(container.textContent).toContain('<b>ham</b>');
  expect(container.querySelector('b')).toBeNull();
  expect(container.textContent).toContain('©');
});

test('[add-article-tables#1.2] table syntax is shown as a table', () => {
  const container = show('| a | b |\n|---|---|\n| c | d |', ENTITY);

  expect(texts(container, 'table th')).toEqual(['a', 'b']);
  expect(texts(container, 'table td')).toEqual(['c', 'd']);
  expect(container.textContent).not.toContain('|');
  expect(container.textContent).toContain('©');
});

test('[replace-markdown-parser#1.2] a bare address is not turned into a link', () => {
  const container = show('https://example.com/docs www.example.com a@b.com', ENTITY);

  expect(container.querySelector('a')).toBeNull();
  expect(container.textContent).toContain('https://example.com/docs www.example.com a@b.com');
  expect(container.textContent).toContain('©');
});

test('[replace-markdown-parser#1.2] struck through text is a del element', () => {
  const container = show('~~silik~~', ENTITY);

  expect(texts(container, 'del')).toEqual(['silik']);
  expect(container.querySelector('s')).toBeNull();
  expect(container.textContent).toContain('©');
});

test('[replace-markdown-parser#1.2] an e-mail address in angle brackets is a mailto link', () => {
  const container = show('<a@b.com>');

  expect(attributes(container, 'a', 'href')).toEqual(['mailto:a@b.com']);
  expect(texts(container, 'a')).toEqual(['a@b.com']);
});

test('[replace-markdown-parser#1.2] a quote deeper than 12 levels is shown as real quotes', () => {
  const container = show(`${'> '.repeat(15)}derin`);

  expect(all(container, 'blockquote')).toHaveLength(15);
  expect(container.textContent?.trim()).toBe('derin');
});

// 1.3: adres kuralı

test('[replace-markdown-parser#1.3] http, https, mailto and relative addresses are kept', () => {
  const container = show(
    '[bir](http://example.com/a)',
    '[iki](https://example.com/b)',
    '[üç](mailto:a@b.com)',
    '[dört](/article/x)',
    '![resim](/default-avatar.svg)',
    ENTITY,
  );

  expect(attributes(container, 'a', 'href')).toEqual([
    'http://example.com/a',
    'https://example.com/b',
    'mailto:a@b.com',
    '/article/x',
  ]);
  expect(attributes(container, 'img', 'src')).toEqual(['/default-avatar.svg']);
  expect(attributes(container, 'img', 'alt')).toEqual(['resim']);
  expect(container.textContent).toContain('©');
});

test.each([
  'javascript:window.__xss=3',
  'JavaScript:window.__xss=3',
  'javascript&#58;window.__xss=3',
  'vbscript:x',
  'file:///etc/passwd',
  'data:text/html,x',
  'ftp://example.com/x',
])('[replace-markdown-parser#1.3] a link to %s shows only its text', (address) => {
  const container = show(`[tıkla](${address})`, ENTITY);

  expect(container.querySelector('a')).toBeNull();
  expect(texts(container, 'p')).toEqual(['tıkla', '©']);
});

test('[replace-markdown-parser#1.3] the address rule also covers reference links and autolinks', () => {
  const container = show(
    '[belge][guvenli]',
    '[dosya][guvensiz]',
    '<ftp://example.com/y>',
    '[guvenli]: https://example.com/docs\n[guvensiz]: ftp://example.com/x',
  );

  expect(attributes(container, 'a', 'href')).toEqual(['https://example.com/docs']);
  expect(texts(container, 'a')).toEqual(['belge']);
  expect(texts(container, 'p')).toContain('dosya');
  expect(container.textContent).toContain('ftp://example.com/y');
});

test.each([
  'javascript:window.__xss=3',
  'data:image/png;base64,iVBORw0KGgo=',
  'ftp://example.com/x.png',
])('[replace-markdown-parser#1.3] an image from %s shows only its alt text', (address) => {
  const container = show(`![logo](${address})`, ENTITY);

  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('a')).toBeNull();
  expect(texts(container, 'p')).toEqual(['logo', '©']);
});

// 1.4: hız ve desteklenen öğeler

const LIMIT_MS = 5000;
// Süre aşımı test timeout'una değil, süre assertion'ına takılsın.
const TIMEOUT_MS = 120_000;

function timed(...blocks: string[]) {
  const start = performance.now();
  const container = show(...blocks);
  return { container, elapsed: performance.now() - start };
}

test.each([
  ['**a ', 102400],
  ['[a](b', 81920],
])(
  '[replace-markdown-parser#1.4] a 400 KB body of repeated "%s" is rendered quickly',
  (part, count) => {
    const { container, elapsed } = timed(part.repeat(count), ENTITY);

    expect(elapsed).toBeLessThan(LIMIT_MS);
    expect(container.textContent).toContain(part.repeat(3));
    expect(container.textContent).toContain('©');
  },
  TIMEOUT_MS,
);

test(
  '[replace-markdown-parser#1.4] a 200 KB body of nested quote markers is rendered quickly',
  () => {
    const { container, elapsed } = timed('> '.repeat(102400), ENTITY);

    expect(elapsed).toBeLessThan(LIMIT_MS);
    expect(all(container, 'blockquote').length).toBeGreaterThan(12);
    expect(container.textContent).toContain('©');
  },
  TIMEOUT_MS,
);

test('[replace-markdown-parser#1.4] the supported elements are shown', () => {
  const container = show(
    '## Başlık',
    '**kalın**',
    '*eğik*',
    '~~silik~~',
    '[belge](https://example.com/docs)',
    '- madde',
    '> alıntı',
    '```\nkod satırı\n```',
    ENTITY,
  );

  expect(texts(container, 'h2')).toEqual(['Başlık']);
  expect(texts(container, 'strong')).toEqual(['kalın']);
  expect(texts(container, 'em')).toEqual(['eğik']);
  expect(texts(container, 'del')).toEqual(['silik']);
  expect(texts(container, 'a[href="https://example.com/docs"]')).toEqual(['belge']);
  expect(texts(container, 'ul li')).toEqual(['madde']);
  expect(texts(container, 'blockquote')).toEqual(['alıntı']);
  expect(texts(container, 'pre code')).toEqual(['kod satırı']);
  expect(container.textContent).toContain('©');
});
