// add-editor-format-toolbar unit test'leri: saf biçimlendirme fonksiyonları. Modül
// `src/bodyFormat`:
//
//   type BodyEdit = { text: string; start: number; end: number }   // start/end: seçim
//   toggleBold(text, start, end): BodyEdit
//   toggleItalic(text, start, end): BodyEdit
//   toggleHeading(text, start, end): BodyEdit
//   toggleList(text, start, end): BodyEdit
//   toggleLink(text, start, end): BodyEdit
//
// Bir şey yapılmayacaksa fonksiyon metni olduğu gibi döner.
//
// Testlerde seçim `«...»`, seçimsiz imleç `|` ile gösterilir.
import { expect, test } from 'vitest';

type BodyEdit = { text: string; start: number; end: number };
type Name = 'toggleBold' | 'toggleItalic' | 'toggleHeading' | 'toggleList' | 'toggleLink';

function parse(marked: string): BodyEdit {
  const cursor = marked.indexOf('|');
  if (cursor >= 0) return { text: marked.replace('|', ''), start: cursor, end: cursor };
  const start = marked.indexOf('«');
  const end = marked.indexOf('»') - 1;
  return { text: marked.replace('«', '').replace('»', ''), start, end };
}

const show = ({ text, start, end }: BodyEdit) =>
  start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`;

const selected = ({ text, start, end }: BodyEdit) => text.slice(start, end);

async function apply(name: Name, input: string | BodyEdit): Promise<BodyEdit> {
  const module = await import('../src/bodyFormat');
  const { text, start, end } = typeof input === 'string' ? parse(input) : input;
  return module[name](text, start, end);
}

// Sonuçtaki seçimin üstüne yazar: kullanıcının düğmeden sonra yazmaya devam etmesi.
const type = ({ text, start, end }: BodyEdit, written: string) =>
  text.slice(0, start) + written + text.slice(end);

// ---------------------------------------------------------------------------------------------
// 1.1: kalın ve eğik
// ---------------------------------------------------------------------------------------------

test('[add-editor-format-toolbar#1.1] bold and italic wrap the selection and toggle back', async () => {
  const bold = await apply('toggleBold', 'Bu «kedi» güzel');
  expect(show(bold)).toBe('Bu **«kedi»** güzel');
  expect(show(await apply('toggleBold', bold))).toBe('Bu «kedi» güzel');

  const italic = await apply('toggleItalic', 'Bu «kedi» güzel');
  expect(show(italic)).toBe('Bu *«kedi»* güzel');
  expect(show(await apply('toggleItalic', italic))).toBe('Bu «kedi» güzel');
});

test('[add-editor-format-toolbar#1.1] the number of asterisks tells bold, italic and both apart', async () => {
  const cases: [Name, string, string][] = [
    ['toggleItalic', 'Bu **«kedi»** güzel', 'Bu ***«kedi»*** güzel'],
    ['toggleBold', 'Bu *«kedi»* güzel', 'Bu ***«kedi»*** güzel'],
    ['toggleItalic', 'Bu ***«kedi»*** güzel', 'Bu **«kedi»** güzel'],
    ['toggleBold', 'Bu ***«kedi»*** güzel', 'Bu *«kedi»* güzel'],
  ];
  for (const [name, input, expected] of cases) {
    expect(show(await apply(name, input)), `${name} ${input}`).toBe(expected);
  }
});

test('[add-editor-format-toolbar#1.1] a selection that includes the markers is unwrapped', async () => {
  expect(show(await apply('toggleBold', 'Bu «**kedi**» güzel'))).toBe('Bu «kedi» güzel');
  expect(show(await apply('toggleItalic', 'Bu «*kedi*» güzel'))).toBe('Bu «kedi» güzel');
  expect((await apply('toggleItalic', 'Bu «***kedi***» güzel')).text).toBe('Bu **kedi** güzel');
  expect((await apply('toggleBold', 'Bu «***kedi***» güzel')).text).toBe('Bu *kedi* güzel');
});

test('[add-editor-format-toolbar#1.1] spaces at the ends of the selection stay outside', async () => {
  expect(show(await apply('toggleBold', 'Bu «kedi »güzel'))).toBe('Bu **«kedi»** güzel');
  expect(show(await apply('toggleItalic', 'Bu« kedi »güzel'))).toBe('Bu *«kedi»* güzel');
});

test('[add-editor-format-toolbar#1.1] without a selection the word around the cursor is used', async () => {
  expect((await apply('toggleItalic', 'Bu ke|di güzel')).text).toBe('Bu *kedi* güzel');
  expect((await apply('toggleBold', 'Bu kedi gü|zel')).text).toBe('Bu kedi **güzel**');
  expect((await apply('toggleBold', 'Bu **ke|di** güzel')).text).toBe('Bu kedi güzel');
});

test('[add-editor-format-toolbar#1.1] without a word a selected sample text is inserted', async () => {
  expect(show(await apply('toggleBold', '|'))).toBe('**«kalın metin»**');
  expect(show(await apply('toggleItalic', '|'))).toBe('*«eğik metin»*');
  expect(show(await apply('toggleBold', 'bir | iki'))).toBe('bir **«kalın metin»** iki');
});

test('[add-editor-format-toolbar#1.6] a selection of only spaces deletes nothing', async () => {
  for (const [name, sample, wrapped] of [
    ['toggleBold', 'kalın metin', '**kalın metin**'],
    ['toggleItalic', 'eğik metin', '*eğik metin*'],
  ] as const) {
    const result = await apply(name, 'bir «   » iki');

    expect(selected(result)).toBe(sample);
    expect(result.text).toContain(wrapped);
    expect(result.text.replace(wrapped, '')).toBe('bir     iki');
  }
});

test('[add-editor-format-toolbar#1.1] each filled line is wrapped on its own and unwrapped again', async () => {
  const bold = await apply('toggleBold', '«bir\n\niki»');
  expect(bold.text).toBe('**bir**\n\n**iki**');
  expect((await apply('toggleBold', bold)).text).toBe('bir\n\niki');

  const italic = await apply('toggleItalic', '«bir\niki»');
  expect(italic.text).toBe('*bir*\n*iki*');
  expect((await apply('toggleItalic', italic)).text).toBe('bir\niki');
});

test('[add-editor-format-toolbar#1.1] the markers go after heading and list markers', async () => {
  const bold = await apply('toggleBold', '«## bir\n- iki»');

  expect(bold.text).toBe('## **bir**\n- **iki**');
  expect((await apply('toggleBold', bold)).text).toBe('## bir\n- iki');
});

test('[add-editor-format-toolbar#1.6] a partly wrapped set of lines is completed, not removed', async () => {
  expect((await apply('toggleBold', '«**bir**\niki»')).text).toBe('**bir**\n**iki**');
});

// ---------------------------------------------------------------------------------------------
// 1.2: başlık ve liste
// ---------------------------------------------------------------------------------------------

test('[add-editor-format-toolbar#1.2] heading marks the line of the selection and toggles back', async () => {
  const heading = await apply('toggleHeading', 'Gi«ri»ş\nmetin');
  expect(heading.text).toBe('## Giriş\nmetin');
  expect((await apply('toggleHeading', heading)).text).toBe('Giriş\nmetin');
});

test('[add-editor-format-toolbar#1.2] a heading of any level is removed', async () => {
  for (const marks of ['#', '##', '###', '######']) {
    const result = await apply('toggleHeading', `${marks} Alt ba|şlık`);
    expect(result.text, marks).toBe('Alt başlık');
  }
});

test('[add-editor-format-toolbar#1.2] list marks the selected lines and toggles back', async () => {
  const list = await apply('toggleList', '«elma\n\narmut»');
  expect(list.text).toBe('- elma\n\n- armut');
  expect((await apply('toggleList', list)).text).toBe('elma\n\narmut');
});

test('[add-editor-format-toolbar#1.2] a half listed selection is completed', async () => {
  expect((await apply('toggleList', '«- elma\narmut»')).text).toBe('- elma\n- armut');
});

test('[add-editor-format-toolbar#1.2] * and + lines count as list lines', async () => {
  expect((await apply('toggleList', '«* elma\n+ armut»')).text).toBe('elma\narmut');
});

test('[add-editor-format-toolbar#1.2] heading and list markers replace each other', async () => {
  expect((await apply('toggleList', '## Mey|veler')).text).toBe('- Meyveler');
  expect((await apply('toggleHeading', '- Mey|veler')).text).toBe('## Meyveler');
  expect((await apply('toggleHeading', '* Mey|veler')).text).toBe('## Meyveler');
});

test('[add-editor-format-toolbar#1.2] a selection ending at the start of the next line skips it', async () => {
  expect((await apply('toggleList', '«elma\n»armut')).text).toBe('- elma\narmut');
  expect((await apply('toggleHeading', '«elma\n»armut')).text).toBe('## elma\narmut');
});

test('[add-editor-format-toolbar#1.2] on an empty line the writer can go on typing after the marker', async () => {
  expect(type(await apply('toggleList', '|'), 'elma')).toBe('- elma');
  expect(type(await apply('toggleHeading', 'metin\n|'), 'Giriş')).toBe('metin\n## Giriş');
});

// ---------------------------------------------------------------------------------------------
// 1.3: link
// ---------------------------------------------------------------------------------------------

test('[add-editor-format-toolbar#1.3] the selection becomes a link with the address selected', async () => {
  const link = await apply('toggleLink', '«Belgeye» bak');
  expect(show(link)).toBe('[Belgeye](«https://») bak');
  expect(show(await apply('toggleLink', link))).toBe('«Belgeye» bak');
});

test('[add-editor-format-toolbar#1.3] without a selection a selected sample link is inserted', async () => {
  expect(show(await apply('toggleLink', '|'))).toBe('[«link metni»](https://)');
});

test('[add-editor-format-toolbar#1.3] inside a link, in the text or the address, only the text is left', async () => {
  for (const input of [
    'Bkz. [Bel|geye](https://example.com) bak',
    'Bkz. [Bel«gey»e](https://example.com) bak',
    'Bkz. [Belgeye](https://exam|ple.com) bak',
    'Bkz. [Belgeye](https://«example».com) bak',
  ]) {
    expect((await apply('toggleLink', input)).text, input).toBe('Bkz. Belgeye bak');
  }
});

test('[add-editor-format-toolbar#1.3] nothing happens inside an image', async () => {
  for (const input of ['![ke|di](https://a.com/k.png)', '![«kedi»](https://a.com/k.png)', '![kedi](https://a.com/|k.png)']) {
    expect((await apply('toggleLink', input)).text, input).toBe(parse(input).text);
  }
});

test('[fix-link-button-and-section-scroll#1.1] a link whose text has square brackets is left as its text', async () => {
  for (const [input, expected] of [
    ['Bak [[1] kay|nak](https://a.com) burada', 'Bak «[1] kaynak» burada'],
    ['Bak [[1|] kaynak](https://a.com) burada', 'Bak «[1] kaynak» burada'],
    ['Bak [[1] kaynak](https://a|.com) burada', 'Bak «[1] kaynak» burada'],
    ['Bak «[[1] kaynak](https://a.com)» burada', 'Bak «[1] kaynak» burada'],
    ['[kaynak [1] ve [2] not|u](https://a.com)', '«kaynak [1] ve [2] notu»'],
  ]) {
    expect(show(await apply('toggleLink', input)), input).toBe(expected);
  }
});

test('[fix-link-button-and-section-scroll#1.2] a linked image keeps the image with the cursor in the image, the address or all selected', async () => {
  for (const input of [
    '[![ke|di](r.png)](https://b.com)',
    '[![kedi](r.p|ng)](https://b.com)',
    '[![kedi](r.png)](https://b|.com)',
    '«[![kedi](r.png)](https://b.com)»',
  ]) {
    expect(show(await apply('toggleLink', input)), input).toBe('«![kedi](r.png)»');
  }
  expect(
    show(await apply('toggleLink', 'Bak [küçük ![ke|di](r.png) resmi](https://b.com) burada')),
  ).toBe('Bak «küçük ![kedi](r.png) resmi» burada');
});

test('[fix-link-button-and-section-scroll#1.2] an image without a link is left as it is', async () => {
  for (const input of [
    'Bak ![ke|di](r.png) burada',
    'Bak ![kedi](r|.png) burada',
    'Bak «![kedi](r.png)» burada',
    '[not](https://a.com) ![ke|di](r.png)',
  ]) {
    expect((await apply('toggleLink', input)).text, input).toBe(parse(input).text);
  }
});

test('[fix-link-button-and-section-scroll#1.2] of two links on a line only the one with the cursor is removed', async () => {
  for (const [input, expected] of [
    ['[[1] a|a](https://a.com) ve [[2] bb](https://b.com)', '«[1] aa» ve [[2] bb](https://b.com)'],
    ['[[1] aa](https://a.com) ve [[2] b|b](https://b.com)', '[[1] aa](https://a.com) ve «[2] bb»'],
    [
      '[![a](a.png)](https://a.com) [![b](b.png)](https://b|.com)',
      '[![a](a.png)](https://a.com) «![b](b.png)»',
    ],
  ]) {
    expect(show(await apply('toggleLink', input)), input).toBe(expected);
  }
});

test('[fix-link-button-and-section-scroll#1.2] plain brackets before a link do not become part of it', async () => {
  for (const [input, expected] of [
    ['[1] [kay|nak](https://a.com)', '[1] «kaynak»'],
    ['[1] ve [[2] kay|nak](https://a.com)', '[1] ve «[2] kaynak»'],
    ['[1] [![ke|di](r.png)](https://b.com)', '[1] «![kedi](r.png)»'],
  ]) {
    expect(show(await apply('toggleLink', input)), input).toBe(expected);
  }
});

test('[add-editor-format-toolbar#1.3] nothing happens for a selection over several lines', async () => {
  expect((await apply('toggleLink', '«bir\niki»')).text).toBe('bir\niki');
});

// ---------------------------------------------------------------------------------------------
// fix-italic-literal-asterisks: yazarın düz yıldızları. `\` içeren metinler String.raw ile yazılır.
// ---------------------------------------------------------------------------------------------

// Her durum: [fonksiyon, girdi, beklenen sonuç].
async function expectResults(cases: [Name, string, string][]) {
  for (const [name, input, expected] of cases) {
    expect(show(await apply(name, input)), `${name} ${input}`).toBe(expected);
  }
}

test('[fix-italic-literal-asterisks#1.1] an asterisk with a space on both sides is kept', async () => {
  await expectResults([
    ['toggleItalic', '«5 * 3»', '*«5 * 3»*'],
    ['toggleBold', '«2 ** 3»', '**«2 ** 3»**'],
  ]);
});

test('[fix-italic-literal-asterisks#1.1] escaped asterisks are kept', async () => {
  await expectResults([
    ['toggleItalic', String.raw`«\*yıldız\*»`, String.raw`*«\*yıldız\*»*`],
    ['toggleItalic', String.raw`«a \* b»`, String.raw`*«a \* b»*`],
    ['toggleBold', String.raw`«a \*\* b»`, String.raw`**«a \*\* b»**`],
  ]);
});

test('[fix-italic-literal-asterisks#1.1] asterisks in inline code are kept', async () => {
  await expectResults([
    ['toggleItalic', '«`a*b*c` notu»', '*«`a*b*c` notu»*'],
    ['toggleBold', '«`a**b**c` notu»', '**«`a**b**c` notu»**'],
  ]);
});

test('[fix-italic-literal-asterisks#1.1] an asterisk without a partner is kept', async () => {
  await expectResults([
    ['toggleItalic', '«5*3»', '*«5*3»*'],
    ['toggleBold', '«5**3»', '**«5**3»**'],
    ['toggleItalic', '«kedi* uyur»', '*«kedi* uyur»*'],
  ]);
});

test('[fix-italic-literal-asterisks#1.1] matching marks are merged and the plain asterisk stays', async () => {
  await expectResults([
    ['toggleItalic', '«*kedi* ve 5 * 3»', '*«kedi ve 5 * 3»*'],
    ['toggleBold', '«**kedi** ve 2 ** 3»', '**«kedi ve 2 ** 3»**'],
  ]);
});

test('[fix-italic-literal-asterisks#1.2] a plain asterisk at an end of the selection stays outside the marks', async () => {
  await expectResults([
    ['toggleItalic', '«5 *» 3', '*«5»* * 3'],
    ['toggleItalic', '5 «* 3»', '5 * *«3»*'],
    ['toggleBold', '«2 **» 3', '**«2»** ** 3'],
  ]);
});

test('[fix-italic-literal-asterisks#1.2] an escaped asterisk is not parted from its backslash', async () => {
  await expectResults([
    ['toggleItalic', String.raw`«yıldız\*»`, String.raw`*«yıldız\*»*`],
    ['toggleItalic', String.raw`«\*yıldız»`, String.raw`*«\*yıldız»*`],
    ['toggleBold', String.raw`«\*yıldız\*»`, String.raw`**«\*yıldız\*»**`],
  ]);
});

test('[fix-italic-literal-asterisks#1.3] a second press removes only the marks that were added', async () => {
  for (const name of ['toggleItalic', 'toggleBold'] as const) {
    const mark = name === 'toggleItalic' ? '*' : '**';
    for (const written of ['5 * 3', '5*3', String.raw`\*yıldız\*`, '2 ** 3']) {
      const first = await apply(name, `«${written}»`);
      expect(show(first), `${name} ${written}`).toBe(`${mark}«${written}»${mark}`);
      expect(show(await apply(name, first)), `${name} ${written} again`).toBe(`«${written}»`);
    }
  }
});

test('[fix-italic-literal-asterisks#1.3] a second press keeps an unpaired asterisk with a space on one side', async () => {
  for (const [name, mark, written] of [
    ['toggleItalic', '*', 'kedi* uyur'],
    ['toggleItalic', '*', 'a *b'],
    ['toggleBold', '**', 'kedi** uyur'],
    ['toggleBold', '**', 'a **b'],
    // Biri yalnız kapatan, biri yalnız açan iki yıldız: birbirinin eşi değildir.
    ['toggleItalic', '*', 'a* ve *b'],
    ['toggleBold', '**', 'a** ve **b'],
  ] as const) {
    const first = await apply(name, `«${written}»`);
    expect(show(first), `${name} ${written}`).toBe(`${mark}«${written}»${mark}`);
    expect(show(await apply(name, first)), `${name} ${written} again`).toBe(`«${written}»`);
  }
});

test('[fix-italic-literal-asterisks#1.3] a selection with the marks around a plain asterisk is unwrapped', async () => {
  await expectResults([
    ['toggleItalic', '«*5 * 3*»', '«5 * 3»'],
    ['toggleBold', '«**2 ** 3**»', '«2 ** 3»'],
  ]);
});

test('[fix-italic-literal-asterisks#1.3] the part wrapped beside a plain asterisk toggles back', async () => {
  const first = await apply('toggleItalic', '«5 *» 3');
  expect(show(first)).toBe('*«5»* * 3');
  expect(show(await apply('toggleItalic', first))).toBe('«5» * 3');
});

test('[fix-italic-literal-asterisks#1.4] a mixed selection loses its mark pairs but not the plain asterisks', async () => {
  await expectResults([
    ['toggleItalic', String.raw`«*a* \* *b*»`, String.raw`*«a \* b»*`],
    ['toggleBold', '«**a** ** **b**»', '**«a ** b»**'],
  ]);
});
