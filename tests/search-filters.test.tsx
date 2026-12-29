// add-search-filters unit test'leri. Uygulamaya <App /> (router içinde), API istemcisi, fetch ve
// localStorage üzerinden erişir. jsdom yerleşim yapmaz: görünüm public/styles.css'in öğeye
// uyguladığı değerlerden hesaplanır (bkz. css-cascade.ts).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';

vi.setConfig({ testTimeout: 20000 });

type Article = {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  author: { username: string; bio: string | null; image: string | null; following: boolean };
};

const dragon: Article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'It takes a Jacobian. efsane',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'bob', bio: null, image: null, following: false },
};

const phoenix: Article = {
  ...dragon,
  slug: 'raising-a-phoenix',
  title: 'Raising a phoenix',
  description: 'Ashes everywhere',
  body: 'Fire and feathers. efsane',
  tagList: ['birds'],
  favoritesCount: 1,
};

// En yeniden eskiye: "Makale <count>" ilk, "Makale 1" son sıradadır.
const many = (count: number): Article[] =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return { ...dragon, slug: `makale-${number}`, title: `Makale ${number}` };
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let listQueries: URLSearchParams[];
let articles: Article[];

const lastListQuery = () => listQueries.at(-1)!;

// Sahte liste: `q` kelimelerini arar, `sort=favorites` gelirse beğeniye göre sıralar.
function listResponse(query: URLSearchParams) {
  const words = (query.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = articles.filter((article) => {
    const text = [article.title, article.description, article.body, ...article.tagList]
      .join('\n')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (query.get('sort') === 'favorites') {
    found.sort((a, b) => b.favoritesCount - a.favoritesCount);
  }
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('offset') ?? 0);
  return json(200, {
    articles: found.slice(offset, offset + limit).map(({ body: _body, ...rest }) => rest),
    articlesCount: found.length,
  });
}

async function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  if (url.pathname === '/api/version') return json(200, { version: '0.1.0' });
  if (url.pathname === '/api/tags') return json(200, { tags: [] });
  if (url.pathname === '/api/articles') {
    listQueries.push(url.searchParams);
    return listResponse(url.searchParams);
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  listQueries = [];
  articles = [dragon, phoenix];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

let goTo: (to: string) => void;

async function openApp(path: string) {
  vi.resetModules();
  const { MemoryRouter, useLocation, useNavigate } = await import('react-router');
  const { App } = await import('../src/App');

  function LocationProbe() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    goTo = (to) => void navigate(to);
    return <output data-testid="location">{pathname + search}</output>;
  }

  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId('location').textContent!;

// Parametrelerin sırası önemli değildir.
const addressParams = () =>
  Object.fromEntries(new URL(address(), 'http://localhost').searchParams);

const cardTitles = () =>
  Array.from(document.querySelectorAll('.article-preview')).map((card) =>
    card.querySelector('.preview-link h1')?.textContent?.trim(),
  );

const filters = () => document.querySelector('.search-filters');

function selectBox(name: 'period' | 'sort') {
  const select = document.querySelector<HTMLSelectElement>(
    `.search-filters select[name="${name}"]`,
  );
  expect(select, `${name} kutusu`).not.toBeNull();
  return select!;
}

const findSelect = (name: 'period' | 'sort') => waitFor(() => selectBox(name));

const optionTexts = (select: HTMLSelectElement) =>
  Array.from(select.options, (option) => option.textContent?.trim());

const selected = (name: 'period' | 'sort') =>
  selectBox(name).selectedOptions[0]?.textContent?.trim();

function choose(name: 'period' | 'sort', text: string) {
  const select = selectBox(name);
  const option = Array.from(select.options).find((item) => item.textContent?.trim() === text);
  expect(option, `"${text}" seçeneği`).toBeTruthy();
  fireEvent.change(select, { target: { value: option!.value } });
}

function searchBox() {
  const input = document.querySelector<HTMLInputElement>('.search-form input[name="q"]');
  expect(input, 'arama kutusu').not.toBeNull();
  return input!;
}

const type = (text: string) => fireEvent.change(searchBox(), { target: { value: text } });

function clickPage(number: string) {
  const item = Array.from(document.querySelectorAll('.pagination .page-item')).find(
    (element) => element.textContent?.trim() === number,
  );
  expect(item, `"${number}" sayfa düğmesi`).toBeTruthy();
  fireEvent.click(item!.querySelector('a, button') ?? item!);
}

// Aramanın bekleme süresinden uzun bir süre geçirir.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)));

// 2.1: API istemcisi

test('[add-search-filters#2.1] fetchArticles sends period with the other list parameters', async () => {
  const { fetchArticles } = await import('../src/api');

  for (const period of ['week', 'month', 'year'] as const) {
    await fetchArticles(
      { limit: 20, offset: 40, q: 'efsane', sort: 'favorites', period },
      null,
    );

    expect(Object.fromEntries(lastListQuery())).toEqual({
      limit: '20',
      offset: '40',
      q: 'efsane',
      sort: 'favorites',
      period,
    });
  }

  await fetchArticles({ limit: 20, offset: 0 }, null);
  expect(lastListQuery().has('period')).toBe(false);
});

// 2.2: seçim kutuları

test('[add-search-filters#2.2] a search shows labelled period and sort boxes with the defaults', async () => {
  await openApp('/');
  await waitFor(() => expect(cardTitles()).toHaveLength(2));
  expect(filters()).toBeNull();

  type('phoenix');

  const period = await findSelect('period');
  const sort = selectBox('sort');
  expect(optionTexts(period)).toEqual([
    'Tüm zamanlar',
    'Son bir hafta',
    'Son bir ay',
    'Son bir yıl',
  ]);
  expect(optionTexts(sort)).toEqual(['En yeni', 'En çok beğenilen']);
  expect(selected('period')).toBe('Tüm zamanlar');
  expect(selected('sort')).toBe('En yeni');
  for (const select of [period, sort]) {
    const label =
      select.getAttribute('aria-label') ??
      select.getAttribute('aria-labelledby') ??
      select.labels?.[0]?.textContent;
    expect(label?.trim(), `${select.name} etiketi`).toBeTruthy();
  }
});

test.each([
  { period: 'week', periodText: 'Son bir hafta' },
  { period: 'month', periodText: 'Son bir ay' },
  { period: 'year', periodText: 'Son bir yıl' },
])(
  '[add-search-filters#2.2] period=$period in the address selects "$periodText"',
  async ({ period, periodText }) => {
    await openApp(`/?q=efsane&period=${period}&sort=favorites`);

    await findSelect('period');

    expect(selected('period')).toBe(periodText);
    expect(selected('sort')).toBe('En çok beğenilen');
  },
);

test('[add-search-filters#2.2] unknown values in the address count as the defaults', async () => {
  await openApp('/?q=phoenix&period=abc&sort=abc');

  await findSelect('period');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title]));

  expect(selected('period')).toBe('Tüm zamanlar');
  expect(selected('sort')).toBe('En yeni');
  expect(lastListQuery().has('period')).toBe(false);
  expect(lastListQuery().has('sort')).toBe(false);
});

// 2.3: seçimden adrese

test('[add-search-filters#2.3] choosing values writes them to the address', async () => {
  await openApp('/?q=efsane');
  await findSelect('period');

  choose('period', 'Son bir hafta');
  await waitFor(() => expect(addressParams()).toEqual({ q: 'efsane', period: 'week' }));

  choose('sort', 'En çok beğenilen');
  await waitFor(() =>
    expect(addressParams()).toEqual({ q: 'efsane', period: 'week', sort: 'favorites' }),
  );
});

test('[add-search-filters#2.3] choosing the defaults removes the parameters', async () => {
  await openApp('/?q=efsane&period=week&sort=favorites');
  await findSelect('period');

  choose('period', 'Tüm zamanlar');
  await waitFor(() => expect(addressParams()).toEqual({ q: 'efsane', sort: 'favorites' }));

  choose('sort', 'En yeni');
  await waitFor(() => expect(address()).toBe('/?q=efsane'));
});

test('[add-search-filters#2.3] choosing a value on page 2 shows the first page', async () => {
  articles = many(51);
  await openApp('/?q=Makale&page=2');
  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));

  choose('sort', 'En çok beğenilen');

  await waitFor(() => expect(addressParams()).toEqual({ q: 'Makale', sort: 'favorites' }));
  await waitFor(() => expect(cardTitles()).toHaveLength(50));
  expect(lastListQuery().get('offset') ?? '0').toBe('0');
});

test('[add-search-filters#2.3] text not yet in the address survives choosing a period', async () => {
  await openApp('/?q=phoenix');
  await findSelect('period');

  type('dragon');
  choose('period', 'Son bir hafta');

  await waitFor(() => expect(addressParams()).toEqual({ q: 'dragon', period: 'week' }));
  await settle();
  expect(addressParams()).toEqual({ q: 'dragon', period: 'week' });
  expect(searchBox().value).toBe('dragon');
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title]));
});

// 2.4: seçimlerin listeye ve sayfalamaya uygulanması

test('[add-search-filters#2.4] the list is requested and ordered by the chosen values', async () => {
  await openApp('/?q=efsane');
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title, phoenix.title]));

  choose('sort', 'En çok beğenilen');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title, dragon.title]));
  expect(lastListQuery().get('sort')).toBe('favorites');

  choose('period', 'Son bir ay');
  await waitFor(() => expect(lastListQuery().get('period')).toBe('month'));
  expect(lastListQuery().get('sort')).toBe('favorites');
  expect(lastListQuery().get('q')).toBe('efsane');
  // Arama susturulan etiketli yazıları gizlemez.
  expect(lastListQuery().has('hideMuted')).toBe(false);
});

test('[add-search-filters#2.4] the page links keep the chosen values', async () => {
  articles = many(51);
  await openApp('/?q=Makale&period=year&sort=favorites');
  await waitFor(() => expect(cardTitles()).toHaveLength(50));

  clickPage('2');

  await waitFor(() => expect(cardTitles()).toEqual(['Makale 1']));
  expect(addressParams()).toEqual({ q: 'Makale', period: 'year', sort: 'favorites', page: '2' });
  expect(lastListQuery().get('period')).toBe('year');
  expect(lastListQuery().get('sort')).toBe('favorites');
  expect(lastListQuery().get('offset')).toBe('50');

  clickPage('1');

  await waitFor(() => expect(cardTitles()).toHaveLength(50));
  expect(addressParams()).toEqual({ q: 'Makale', period: 'year', sort: 'favorites' });
});

test('[add-search-filters#2.4] emptying the box removes period and sort', async () => {
  await openApp('/?q=no-match-text&period=week&sort=favorites');
  await waitFor(() => expect(document.querySelector('.empty-feed-message')).not.toBeNull());

  type('');

  await waitFor(() => expect(address()).toBe('/'));
  await waitFor(() => expect(cardTitles()).toHaveLength(2));
  expect(filters()).toBeNull();
  expect(lastListQuery().has('period')).toBe(false);
  expect(lastListQuery().has('sort')).toBe(false);
});

test('[add-search-filters#2.4] without a search, period and sort are not applied', async () => {
  await openApp('/?period=week&sort=favorites');
  await waitFor(() => expect(cardTitles()).toHaveLength(2));

  expect(filters()).toBeNull();
  expect(lastListQuery().has('period')).toBe(false);
  expect(lastListQuery().has('sort')).toBe(false);
});

// 2.5: görünüm

test.each(['light', 'dark'])(
  '[add-search-filters#2.5] the boxes look like the other form fields in the %s theme',
  async (theme) => {
    localStorage.setItem('theme', theme);
    await openApp('/?q=efsane');
    await findSelect('period');
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe(theme));

    for (const width of [1280, 360]) {
      const styles = computedStyles(width);
      const input = searchBox();
      for (const name of ['period', 'sort'] as const) {
        const select = selectBox(name);
        const where = `${name} kutusu, ${width}px`;
        const height = Math.max(
          styles.length(select, 'height'),
          styles.length(select, 'min-height'),
        );
        expect(height, `${where}: yükseklik`).toBeCloseTo(46, 0);
        expect(styles.fontSize(select), `${where}: font-size`).toBe(16);
        expect(styles.length(select, 'border-top-left-radius'), `${where}: köşe`).toBe(10);
        expect(styles.borderColor(select, 'top'), `${where}: çerçeve`).toEqual(
          styles.borderColor(input, 'top'),
        );
        expect(styles.background(select), `${where}: zemin`).toEqual(styles.background(input));
        expect(styles.color(select), `${where}: yazı rengi`).toEqual(styles.color(input));
      }
    }

    // Dar ekrandan geniş sabit ölçü, sayfayı yana kaydırır (360 px - iki yanda 15 px).
    const narrow = computedStyles(360);
    for (const element of [filters()!, selectBox('period'), selectBox('sort')]) {
      expect(narrow.fixedWidth(element, 'width')).toBeLessThanOrEqual(330);
      expect(narrow.fixedWidth(element, 'min-width')).toBeLessThanOrEqual(330);
    }
  },
);

// 2.6: adres ile seçimlerin eşleşmesi ve yazarken seçim değiştirme

test('[add-search-filters#2.6] the boxes follow the address when it changes from outside', async () => {
  await openApp('/?q=efsane');
  await findSelect('period');

  act(() => goTo('/?q=efsane&period=month&sort=favorites'));
  await waitFor(() => expect(selected('period')).toBe('Son bir ay'));
  expect(selected('sort')).toBe('En çok beğenilen');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title, dragon.title]));

  act(() => goTo('/?q=efsane'));
  await waitFor(() => expect(selected('period')).toBe('Tüm zamanlar'));
  expect(selected('sort')).toBe('En yeni');
  await waitFor(() => expect(cardTitles()).toEqual([dragon.title, phoenix.title]));
});

test('[add-search-filters#2.6] changing the search text keeps the chosen values', async () => {
  await openApp('/?q=no-match-text&period=week&sort=favorites');
  await findSelect('period');

  type('efsane');

  await waitFor(() =>
    expect(addressParams()).toEqual({ q: 'efsane', period: 'week', sort: 'favorites' }),
  );
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title, dragon.title]));
  expect(selected('period')).toBe('Son bir hafta');
  expect(selected('sort')).toBe('En çok beğenilen');
  expect(lastListQuery().get('period')).toBe('week');
});

test('[add-search-filters#2.6] choosing a sort while typing keeps both the text and the choice', async () => {
  await openApp('/?q=dragon&period=year');
  await findSelect('sort');

  type('efsane');
  choose('sort', 'En çok beğenilen');

  await waitFor(() =>
    expect(addressParams()).toEqual({ q: 'efsane', period: 'year', sort: 'favorites' }),
  );
  await settle();
  expect(addressParams()).toEqual({ q: 'efsane', period: 'year', sort: 'favorites' });
  expect(searchBox().value).toBe('efsane');
  await waitFor(() => expect(cardTitles()).toEqual([phoenix.title, dragon.title]));
});
