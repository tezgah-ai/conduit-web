// add-external-link-marks 1.2-1.5 unit test'leri. `Markdown` ve `SourceList` bileşenleri doğrudan
// çizilir; görünümler <App /> (router içinde), fetch ve localStorage üzerinden sınanır. Stil,
// public/styles.css'in DOM'a uygulanmasıyla (./css-cascade) doğrulanır.
//
// Coder için sözleşme: dış linkin içinde tek bir `.external-link-mark` öğesi vardır; bu öğe metin
// içermeyen bir SVG'dir ya da onu içerir. SVG'nin `width` ve `height` değeri (attribute ya da CSS;
// px, em ya da rem) bellidir ve `currentColor` ile boyanır.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { markPassages, readPassage } from '../src/highlightText';
import { Markdown } from '../src/Markdown';
import { SourceList } from '../src/SourceList';
import { computedStyles } from './css-cascade';

const NOTE = 'yeni sekmede açılır';
const EXTERNAL = 'https://example.com/docs';
const SOURCE_URL = 'https://example.com/kaynak';

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const jake = {
  username: 'jake',
  email: 'jake@example.com',
  bio: null,
  image: null,
  token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: '1', exp: 4102444800 })}.imza`,
  hideCovers: false,
};

const CREATED = '2026-12-25T10:00:00.000Z';
const LINK_TOKEN = 'q7Zr-2mX_pL9vKc4TnB8sW';

const BODY = [
  '## Bkz [belge](https://example.com/docs)',
  'Sonra [kayıt](/register) sayfasına bakın.',
].join('\n\n');

const dragon = {
  id: 7,
  slug: 'ejderha',
  title: 'Ejderha nasıl eğitilir',
  description: 'Hiç merak ettiniz mi?',
  body: BODY,
  tagList: ['ejderha'],
  series: null,
  createdAt: CREATED,
  updatedAt: CREATED,
  draft: false,
  publishAt: null,
  favorited: false,
  favoritesCount: 0,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  sources: [{ name: 'Atlas', url: SOURCE_URL }],
  author: { username: 'jake', bio: null, image: null, following: false },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let routes: Record<string, () => Response>;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const route = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
  return routes[route]?.() ?? json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  routes = {
    'GET /api/version': () => json(200, { version: '0.1.0' }),
    'GET /api/user': () => json(200, { user: jake }),
    'GET /api/user/series': () => json(200, { series: [] }),
    [`GET /api/articles/${dragon.slug}`]: () => json(200, { article: dragon }),
    [`GET /api/articles/${dragon.slug}/comments`]: () => json(200, { comments: [] }),
  };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

// Seçicideki linkler gelene kadar bekler.
async function found(selector: string): Promise<HTMLElement> {
  await waitFor(() => expect(document.querySelector(selector)).not.toBeNull());
  await act(async () => {});
  return document.querySelector<HTMLElement>(selector)!;
}

const linkTo = (root: ParentNode, href: string) => {
  const link = Array.from(root.querySelectorAll('a')).find((a) => a.getAttribute('href') === href);
  expect(link, `"${href}" linki`).toBeDefined();
  return link!;
};

const marks = (element: Element) => element.querySelectorAll('.external-link-mark');
const rel = (link: Element) => (link.getAttribute('rel') ?? '').split(/\s+/);

function expectExternal(link: Element) {
  expect(marks(link)).toHaveLength(1);
  expect(link.getAttribute('target')).toBe('_blank');
  expect(rel(link)).toContain('noopener');
}

function expectSameTab(link: Element) {
  expect(marks(link)).toHaveLength(0);
  expect(link.getAttribute('target')).not.toBe('_blank');
}

// ---------------------------------------------------------------------------------------------
// 1.2: Markdown bileşeni ve onu kullanan görünümler
// ---------------------------------------------------------------------------------------------

test('[add-external-link-marks#1.2] external links open in a new tab and carry the mark', () => {
  const { container } = render(
    <Markdown
      source={[
        `[belge](${EXTERNAL})`,
        '[şemasız](//example.com/a)',
        `[sorgulu](https://example.com/?u=${window.location.origin})`,
        '[**kalın** ve düz](http://example.org/b)',
      ].join('\n\n')}
    />,
  );

  const links = container.querySelectorAll('a');
  expect(links).toHaveLength(4);
  links.forEach(expectExternal);
});

test('[add-external-link-marks#1.2] links of the site stay as they are', () => {
  const origin = window.location.origin;
  const { container } = render(
    <Markdown
      source={[
        '[göreli](/register)',
        '[parça](#hazirlik)',
        `[tam](${origin}/login)`,
        '[posta](mailto:jake@example.com)',
        `[dış](${EXTERNAL})`,
      ].join('\n\n')}
    />,
  );

  expectExternal(linkTo(container, EXTERNAL));
  for (const href of ['/register', '#hazirlik', `${origin}/login`, 'mailto:jake@example.com']) {
    expectSameTab(linkTo(container, href));
  }
});

test('[add-external-link-marks#1.2] with newTab, links of the site open in a new tab unmarked', () => {
  const { container } = render(
    <Markdown source={`[kayıt](/register) [belge](${EXTERNAL})`} newTab />,
  );

  expectExternal(linkTo(container, EXTERNAL));
  const own = linkTo(container, '/register');
  expect(own.getAttribute('target')).toBe('_blank');
  expect(rel(own)).toContain('noopener');
  expect(marks(own)).toHaveLength(0);
});

test('[add-external-link-marks#1.2] an unresolvable address is not marked and does not break the body', () => {
  const broken = 'http://example.com:99999/';
  const { container } = render(<Markdown source={`[bozuk](${broken}) [belge](${EXTERNAL})`} />);

  expectExternal(linkTo(container, EXTERNAL));
  expectSameTab(linkTo(container, broken));
  expect(container.textContent).toContain('bozuk');
});

test('[add-external-link-marks#1.2] the article page marks external body links only', async () => {
  await openApp(`/article/${dragon.slug}`);
  const content = await found('.article-content');

  expectExternal(linkTo(content, EXTERNAL));
  expectSameTab(linkTo(content, '/register'));
});

test('[add-external-link-marks#1.2] the shared draft page marks external body and source links', async () => {
  routes[`GET /api/draft-links/${LINK_TOKEN}`] = () =>
    json(200, { article: { ...dragon, draft: true } });
  await openApp(`/draft/${LINK_TOKEN}`);
  const content = await found('.article-content');

  expectExternal(linkTo(content, EXTERNAL));
  expectSameTab(linkTo(content, '/register'));
  expectExternal(linkTo(document.querySelector('.article-sources')!, SOURCE_URL));
});

test('[add-external-link-marks#1.2] an old version marks external body links', async () => {
  const summary = { id: 3, savedAt: CREATED, title: 'Eski başlık' };
  routes[`GET /api/articles/${dragon.slug}/versions`] = () =>
    json(200, { versions: [summary], versionsCount: 1 });
  routes[`GET /api/articles/${dragon.slug}/versions/3`] = () =>
    json(200, {
      version: { ...summary, description: 'Eski açıklama', body: BODY, tagList: [] },
    });
  localStorage.setItem('jwtToken', jake.token);
  await openApp(`/article/${dragon.slug}/versions`);
  fireEvent.click(await screen.findByRole('button', { name: /Eski başlık/ }));
  const content = await found('.version-content');

  expectExternal(linkTo(content, EXTERNAL));
  expectSameTab(linkTo(content, '/register'));
});

test('[add-external-link-marks#1.2] the editor preview marks external body and source links', async () => {
  localStorage.setItem('jwtToken', jake.token);
  await openApp(`/editor/${dragon.slug}`);
  await found('textarea[name="body"]');
  fireEvent.click(screen.getByRole('button', { name: 'Önizle' }));
  const preview = await found('.editor-preview');

  expectExternal(linkTo(preview, EXTERNAL));
  expectExternal(linkTo(preview, SOURCE_URL));
  const own = linkTo(preview, '/register');
  expect(own.getAttribute('target')).toBe('_blank');
  expect(marks(own)).toHaveLength(0);
});

// ---------------------------------------------------------------------------------------------
// 1.3: kaynak listesi
// ---------------------------------------------------------------------------------------------

test('[add-external-link-marks#1.3] an external source opens in a new tab and keeps its rel', () => {
  const { container } = render(<SourceList sources={[{ name: 'Atlas', url: SOURCE_URL }]} />);

  const link = linkTo(container, SOURCE_URL);
  expectExternal(link);
  expect(rel(link)).toEqual(expect.arrayContaining(['noopener', 'noreferrer', 'nofollow']));
});

test('[add-external-link-marks#1.3] a source on the site is not marked; newTab still applies', () => {
  const own = `${window.location.origin}/article/ejderha`;
  const sources = [
    { name: 'Bizden', url: own },
    { name: 'Atlas', url: SOURCE_URL },
  ];

  const page = render(<SourceList sources={sources} />);
  expectExternal(linkTo(page.container, SOURCE_URL));
  expectSameTab(linkTo(page.container, own));
  expect(rel(linkTo(page.container, own))).toEqual(
    expect.arrayContaining(['noopener', 'noreferrer', 'nofollow']),
  );
  page.unmount();

  const preview = render(<SourceList sources={sources} newTab />);
  expect(linkTo(preview.container, own).getAttribute('target')).toBe('_blank');
  expect(marks(linkTo(preview.container, own))).toHaveLength(0);
  expectExternal(linkTo(preview.container, SOURCE_URL));
});

test('[add-external-link-marks#1.3] an address that is not a link gets no mark', () => {
  const { container } = render(
    <SourceList
      sources={[
        { name: 'Dosya', url: 'ftp://example.com/dosya' },
        { name: 'Şemasız', url: '//example.com/a' },
        { name: 'Atlas', url: SOURCE_URL },
      ]}
    />,
  );

  const items = container.querySelectorAll('li');
  expect(marks(items[0])).toHaveLength(0);
  expect(marks(items[1])).toHaveLength(0);
  expect(marks(items[2])).toHaveLength(1);
});

// ---------------------------------------------------------------------------------------------
// 1.4: metinsiz SVG, erişilebilir ad, değişmeyen textContent
// ---------------------------------------------------------------------------------------------

function expectTextlessSvg(link: Element) {
  expect(marks(link)).toHaveLength(1);
  const mark = marks(link)[0];
  expect(mark.matches('svg') || mark.querySelector('svg') !== null).toBe(true);
  expect(mark.textContent).toBe('');
}

test('[add-external-link-marks#1.4] the mark adds to the accessible name, not to the text', () => {
  const { container } = render(
    <Markdown source={`[belge](${EXTERNAL}) [kayıt](/register)`} />,
  );
  const view = within(container);

  const link = view.getByRole('link', { name: new RegExp(`belge.*${NOTE}`) });
  expect(link.textContent).toBe('belge');
  expectTextlessSvg(link);
  expect(view.getByRole('link', { name: 'kayıt' }).textContent).toBe('kayıt');
});

test('[add-external-link-marks#1.4] a linked image is named by its alt text and the note', () => {
  const { container } = render(
    <Markdown source="[![kedi](https://example.com/kedi.png)](https://example.com/)" />,
  );

  const link = within(container).getByRole('link', { name: new RegExp(`kedi.*${NOTE}`) });
  expectTextlessSvg(link);
});

test('[add-external-link-marks#1.4] a source link keeps the address as its only text', () => {
  const { container } = render(<SourceList sources={[{ name: 'Atlas', url: SOURCE_URL }]} />);

  const link = within(container).getByRole('link', { name: new RegExp(NOTE) });
  expect(link.textContent).toBe(SOURCE_URL);
  expectTextlessSvg(link);
});

test('[add-external-link-marks#1.4] a saved sentence across an external link is still found', () => {
  const { container } = render(<Markdown source={`Önce [belge](${EXTERNAL}) sonra gelir.`} />);
  const root = container.firstElementChild!;
  expectTextlessSvg(linkTo(root, EXTERNAL));

  const range = document.createRange();
  range.selectNodeContents(root.querySelector('p')!);
  expect(readPassage(root, range)).toEqual({ text: 'Önce belge sonra gelir.', occurrence: 0 });

  const { missing } = markPassages(root, [{ text: 'Önce belge sonra', occurrence: 0 }]);
  expect(missing).toEqual([]);
  const highlighted = Array.from(root.querySelectorAll('mark.highlight'), (m) => m.textContent);
  expect(highlighted.join('')).toBe('Önce belge sonra');
});

test('[add-external-link-marks#1.4] contents and section link names ignore the mark', async () => {
  await openApp(`/article/${dragon.slug}`);
  const content = await found('.article-content');
  expectTextlessSvg(linkTo(content, EXTERNAL));

  expect(content.querySelector('h2')!.textContent).toBe('Bkz belge');
  const entry = await found('.article-toc nav a');
  expect(entry.textContent).toBe('Bkz belge');
  const button = content.querySelector('.section-link')!;
  expect(button.getAttribute('data-section')).toBe('bkz-belge');
  expect(button.getAttribute('aria-label')).toBe('Bkz belge bölümünün linkini kopyala');
});

// ---------------------------------------------------------------------------------------------
// 1.5: stil
// ---------------------------------------------------------------------------------------------

// Gövdedeki ve kaynak listesindeki dış linkler.
async function articleLinks() {
  await openApp(`/article/${dragon.slug}`);
  const content = await found('.article-content');
  const sources = await found('.article-sources');
  const links = [linkTo(content, EXTERNAL), linkTo(sources, SOURCE_URL)];
  links.forEach(expectTextlessSvg);
  return links;
}

const svgOf = (link: Element) => {
  const mark = marks(link)[0];
  return mark.matches('svg') ? mark : mark.querySelector('svg')!;
};

test.each(['light', 'dark'])(
  '[add-external-link-marks#1.5] the mark follows the link colour in the %s theme',
  async (theme) => {
    const links = await articleLinks();
    document.documentElement.setAttribute('data-theme', theme);
    const styles = computedStyles();

    for (const link of links) {
      const svg = svgOf(link);
      expect(styles.color(svg)).toEqual(styles.color(link));
      const paints = [svg, ...svg.querySelectorAll('*')].flatMap((element) =>
        ['fill', 'stroke'].flatMap((property) => {
          const value = styles.value(element, property) ?? element.getAttribute(property);
          return value ? [value.toLowerCase()] : [];
        }),
      );
      expect(paints).toContain('currentcolor');
      expect(paints.filter((paint) => !['currentcolor', 'none', 'inherit'].includes(paint))).toEqual(
        [],
      );
    }
  },
);

test('[add-external-link-marks#1.5] the mark is smaller than the link text', async () => {
  const links = await articleLinks();
  const styles = computedStyles();

  for (const link of links) {
    const svg = svgOf(link);
    const text = styles.fontSize(link);
    for (const side of ['width', 'height']) {
      const value = styles.value(svg, side) ?? svg.getAttribute(side) ?? '';
      const unit = value.endsWith('rem')
        ? styles.fontSize(document.documentElement)
        : value.endsWith('em')
          ? styles.fontSize(svg)
          : 1;
      const pixels = parseFloat(value) * unit;
      expect(pixels, `${side}: "${value}"`).toBeGreaterThan(0);
      expect(pixels, `${side}: "${value}"`).toBeLessThan(text);
    }
  }
});

test('[add-external-link-marks#1.5] the mark is hidden in print while the link text stays', async () => {
  const [link] = await articleLinks();

  const screenStyles = computedStyles();
  expect(screenStyles.displayed(marks(link)[0])).toBe(true);

  const print = computedStyles(794, 'print');
  expect(print.displayed(link)).toBe(true);
  expect(print.displayed(marks(link)[0])).toBe(false);
});
