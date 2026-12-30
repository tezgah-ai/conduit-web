// fix-form-spacing-and-enter-key unit test'leri. Uygulamaya <App /> (router içinde), fetch,
// localStorage ve public/styles.css üzerinden erişir. jsdom yerleşim yapmaz: dikey boşluk, stil
// dosyasının öğelere uyguladığı margin, padding, çerçeve ve gap değerlerinden hesaplanır.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computedStyles } from './css-cascade';
import { pageReady } from './page-ready';
import { styleOf } from './styles-cascade';

const WIDTHS = [1280, 360];
const MIN_GAP = 8;

vi.setConfig({ testTimeout: 20000 });

const anna = {
  username: 'anna',
  email: 'anna@anna.anna',
  bio: null,
  image: null,
  token: 'anna.payload.signature',
};

// Yazar jake'tir; okuyucu ve listelerin sahibi anna'dır.
const article = {
  slug: 'how-to-train-your-dragon',
  title: 'How to train your dragon',
  description: 'Ever wonder how?',
  body: 'Herkez geldi.',
  tagList: ['dragons'],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  draft: false,
  publishAt: null,
  commentsClosed: false,
  pinned: false,
  readLater: false,
  readingProgress: 0,
  series: null,
  author: { username: 'jake', bio: null, image: null, following: false },
};

const list = { id: 1, name: 'Sonra okunacaklar', articlesCount: 0 };
let lists: (typeof list)[];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const { pathname } = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
  const route = `${method} ${pathname}`;
  const articlePath = `/api/articles/${article.slug}`;

  if (route === 'GET /api/version') return json(200, { version: '0.1.0' });
  if (route === 'GET /api/user') return json(200, { user: anna });
  if (route === 'GET /api/tags') return json(200, { tags: [] });
  if (route === 'GET /api/articles') return json(200, { articles: [], articlesCount: 0 });
  if (route === 'GET /api/notifications') {
    return json(200, { notifications: [], notificationsCount: 0, unreadCount: 0 });
  }
  if (route === `GET ${articlePath}`) return json(200, { article });
  if (route === `GET ${articlePath}/comments`) return json(200, { comments: [] });
  if (route === 'GET /api/user/lists') return json(200, { lists });
  if (route === `GET /api/user/lists/${list.id}/articles`) {
    return json(200, { list, articles: [], articlesCount: 0 });
  }
  if (route === `POST ${articlePath}/suggestions`) {
    const { original, correction } = body.suggestion;
    if (!original.trim() || !correction.trim()) {
      return json(422, { errors: { original: ["can't be blank"] } });
    }
    return json(201, {
      suggestion: {
        id: 1,
        original,
        correction,
        status: 'pending',
        createdAt: '2026-12-26T10:00:00.000Z',
        sender: { username: anna.username, image: null },
      },
    });
  }
  return json(404, { errors: { article: ['not found'] } });
}

beforeEach(() => {
  lists = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openApp(path: string) {
  localStorage.setItem('jwtToken', anna.token);
  vi.resetModules();
  const { MemoryRouter } = await import('react-router');
  const { App } = await import('../src/App');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await pageReady();
}

// --- Dikey boşluk hesabı -------------------------------------------------------------------------

type Styles = ReturnType<typeof computedStyles>;

function display(styles: Styles, element: Element): string {
  const declared = styles.value(element, 'display');
  if (declared) return declared;
  if (element.matches('span, a, label, kbd, strong, em')) return 'inline';
  if (element.matches('input, button, textarea, select')) return 'inline-block';
  return 'block';
}

const isContainer = (styles: Styles, element: Element) =>
  /flex|grid/.test(display(styles, element));

// `upper`ın alt kenarı ile ondan sonra gelen `lower`ın üst kenarı arasındaki en az px.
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
    if (element.textContent?.trim() || element.querySelector('input, textarea, button, img')) return;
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
        let sibling =
          side === 'bottom' ? node.nextElementSibling : node.previousElementSibling;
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
    const row =
      /flex/.test(display(styles, common)) &&
      !/column/.test(
        `${styles.value(common, 'flex-direction') ?? ''} ${styles.value(common, 'flex-flow') ?? ''}`,
      );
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

function expectGap(upper: Element, lower: Element, what: string) {
  for (const width of WIDTHS) {
    const gap = verticalGap(computedStyles(width), upper, lower);
    expect(gap, `${what}, ${width}px`).toBeGreaterThanOrEqual(MIN_GAP);
  }
}

const button = (name: string) => screen.getByRole('button', { name });

// --- 1.1: yeni liste formu -----------------------------------------------------------------------

test('[fix-form-spacing-and-enter-key#1.1] the new list form on the lists page is spaced from the empty message', async () => {
  await openApp('/lists');
  const box = await screen.findByLabelText('Yeni liste adı');

  expectGap(box, button('Oluştur'), 'kutu - Oluştur');
  expectGap(button('Oluştur'), screen.getByText('Henüz listeniz yok.'), 'Oluştur - boş metin');
});

test('[fix-form-spacing-and-enter-key#1.1] the create button on the lists page is spaced from the first list row', async () => {
  lists = [list];
  await openApp('/lists');
  await screen.findByLabelText('Yeni liste adı');
  const row = screen.getByRole('link', { name: /Sonra okunacaklar/ }).closest('li')!;

  expectGap(button('Oluştur'), row, 'Oluştur - ilk liste satırı');
});

test('[fix-form-spacing-and-enter-key#1.1] the new list form in the add to list panel is spaced', async () => {
  await openApp(`/article/${article.slug}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Listeye Ekle' }));
  const box = await screen.findByLabelText('Yeni liste adı');

  expectGap(box, button('Oluştur'), 'kutu - Oluştur');
});

// --- 1.2: ad değiştirme formu --------------------------------------------------------------------

test('[fix-form-spacing-and-enter-key#1.2] the rename form keeps space between the name box and its buttons', async () => {
  await openApp(`/lists/${list.id}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Adını Değiştir' }));
  const box = screen.getByLabelText('Liste adı');

  expectGap(box, button('Kaydet'), 'kutu - Kaydet');
  expectGap(box, button('Vazgeç'), 'kutu - Vazgeç');
});

// --- 1.3: yazım hatası formu ---------------------------------------------------------------------

async function openTypoForm() {
  await openApp(`/article/${article.slug}`);
  const opener = await screen.findByRole('button', { name: 'Yazım Hatası Bildir' });
  fireEvent.click(opener);
  const original = screen.getByLabelText('Hatalı cümle');
  const correction = screen.getByLabelText('Doğrusu');
  const form = original.closest('form')!;
  return {
    opener,
    original,
    correction,
    form,
    originalLabel: within(form).getByText('Hatalı cümle'),
    correctionLabel: within(form).getByText('Doğrusu'),
    send: within(form).getByRole('button', { name: 'Gönder' }),
  };
}

test('[fix-form-spacing-and-enter-key#1.3] the open typo form has space between its parts', async () => {
  const { opener, original, correction, originalLabel, correctionLabel, send } =
    await openTypoForm();

  expectGap(opener, originalLabel, 'Yazım Hatası Bildir - Hatalı cümle etiketi');
  expectGap(original, correctionLabel, 'Hatalı cümle kutusu - Doğrusu etiketi');
  expectGap(correction, send, 'Doğrusu kutusu - Gönder');
});

test('[fix-form-spacing-and-enter-key#1.3] the error list and the sent message are spaced from the report button', async () => {
  const { opener, original, correction, form, send } = await openTypoForm();

  fireEvent.click(send);
  const errors = await waitFor(() => {
    const element = document.querySelector('.error-messages');
    expect(element).not.toBeNull();
    return element!;
  });
  expectGap(opener, errors, 'Yazım Hatası Bildir - hata listesi');

  fireEvent.change(original, { target: { value: 'Herkez geldi.' } });
  fireEvent.change(correction, { target: { value: 'Herkes geldi.' } });
  await waitFor(() => expect((send as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(send);
  const sent = await screen.findByText('Öneriniz yazara gönderildi');
  expectGap(opener, sent, 'Yazım Hatası Bildir - onay metni');
});

// --- 1.4: kısayol penceresi ----------------------------------------------------------------------

async function openShortcuts() {
  // jsdom `<dialog>` yöntemlerini ve `:modal` seçicisini içermez.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  const query = document.querySelector.bind(document);
  vi.spyOn(document, 'querySelector').mockImplementation((selector: string) =>
    selector === 'dialog:modal' ? null : query(selector),
  );
  await openApp('/');
  fireEvent.keyDown(document.body, { key: '?' });
  const dialog = await screen.findByRole('dialog', { name: 'Klavye kısayolları' });
  return within(dialog).getByText('Enter');
}

test('[fix-form-spacing-and-enter-key#1.4] the Enter key name cannot break onto two lines', async () => {
  const key = await openShortcuts();

  for (const width of WIDTHS) {
    const value = (property: string) => styleOf(key, property, { width }) ?? '';
    const noWrap =
      /nowrap|^pre$/.test(value('white-space')) ||
      /nowrap/.test(value('text-wrap')) ||
      // Sözcük ortasından bölmeye izin verilmiyorsa tek sözcük olan `Enter` bölünmez.
      (/^(normal|)$/.test(value('overflow-wrap')) && /^(normal|keep-all|)$/.test(value('word-break')));
    expect(noWrap, `${width}px`).toBe(true);
  }
});

test('[fix-form-spacing-and-enter-key#1.4] the key column is wide enough for Enter', async () => {
  const key = await openShortcuts();
  const column = key.closest('dt')!;
  const row = column.parentElement!;

  for (const width of WIDTHS) {
    const styles = computedStyles(width);
    // Tek aralıklı yazıda harf genişliği yaklaşık 0.6em'dir. Tuşa ayrı bir yazı boyutu
    // verilmemişse pencerenin yazı boyutu esas alınır.
    const fontSize = styles.declared(key, 'font-size')
      ? styles.fontSize(key)
      : styles.fontSize(column);
    const needed =
      'Enter'.length * 0.6 * fontSize +
      ['padding-left', 'padding-right', 'border-left-width', 'border-right-width'].reduce(
        (total, property) => total + styles.length(key, property),
        0,
      );

    const [, , ...rest] = (styles.value(column, 'flex') ?? '').split(/\s+/);
    const sizes = [
      rest.join(' ') || undefined,
      styles.value(column, 'flex-basis'),
      styles.value(column, 'width'),
      styles.value(column, 'min-width'),
    ];
    const fixed = Math.max(
      0,
      ...['flex-basis', 'width', 'min-width'].map((property) => styles.length(column, property) || 0),
      ...sizes.map((size) => {
        const match = /^([\d.]+)(px|rem|em)$/.exec(size ?? '');
        if (!match) return 0;
        const unit = { px: 1, rem: 16, em: styles.fontSize(column) }[match[2] as 'px' | 'rem' | 'em'];
        return Number(match[1]) * unit;
      }),
    );
    // Sütun genişliğini içeriğinden alıyorsa her zaman sığar.
    const fitsContent =
      sizes.some((size) => /content/.test(size ?? '')) ||
      /^(none|auto)$|\sauto$/.test(styles.value(column, 'flex') ?? '') ||
      (/grid/.test(display(styles, row)) &&
        /auto|content/.test(styles.value(row, 'grid-template-columns') ?? '')) ||
      /table/.test(display(styles, column));

    expect(fitsContent || fixed >= needed, `${width}px: ${fixed}px < ${needed}px`).toBe(true);
  }
});

// --- 1.5: üç formun birlikte korunması ------------------------------------------------------------

test('[fix-form-spacing-and-enter-key#1.5] no box of the three forms touches the element below it', async () => {
  await openApp('/lists');
  const create = await screen.findByLabelText('Yeni liste adı');
  expectGap(create, button('Oluştur'), 'yeni liste formu');

  cleanup();
  await openApp(`/lists/${list.id}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Adını Değiştir' }));
  expectGap(screen.getByLabelText('Liste adı'), button('Kaydet'), 'ad değiştirme formu');

  cleanup();
  const { correction, send } = await openTypoForm();
  expectGap(correction, send, 'yazım hatası formu');
});
