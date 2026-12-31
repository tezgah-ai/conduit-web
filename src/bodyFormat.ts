// Editör gövdesindeki Markdown biçimlendirmesi. Fonksiyonlar metni ve seçimi alır, yeni metni ve
// yeni seçimi döner; bir şey yapılmayacaksa aldıklarını olduğu gibi döner.
export type BodyEdit = { text: string; start: number; end: number };

type Line = { from: number; value: string };

// Satır başı: girinti ve varsa başlık ya da liste işareti.
const PREFIX = /^([ \t]*)(#{1,6}(?=\s|$)[ \t]*|[-*+](?=\s|$)[ \t]*)?/;

// Kelime: harf ve rakamlar; kesme işareti yalnızca iki harfin arasındaysa kelimeye dahildir.
const WORD = /[\p{L}\p{M}\p{N}_]+(?:['’][\p{L}\p{M}\p{N}_]+)*/gu;

// Link ve resim. Metin, bir düzey iç içe `[...]` ve resim içerebilir.
const ADDRESS = String.raw`\((?:[^()\n]|\([^()\n]*\))*\)`;
const BRACKETS = String.raw`\[(?:\\.|[^\\\[\]\n])*\]`;
const IMAGE = `!${BRACKETS}${ADDRESS}`;
const LABEL = String.raw`(?:${IMAGE}|\\.|${BRACKETS}|(?!${IMAGE})[^\\\[\]\n])*`;
const LINK = new RegExp(String.raw`(!?)\[(${LABEL})\]${ADDRESS}`, 'g');

function lines(text: string): Line[] {
  let from = 0;
  return text.split('\n').map((value) => {
    const line = { from, value };
    from += value.length + 1;
    return line;
  });
}

const lineAt = (all: Line[], position: number) =>
  all.findLastIndex((line) => line.from <= position);

// Seçimin baş ve sonundaki boşluklar dışarıda kalır.
function trim(text: string, start: number, end: number): [number, number] {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return [start, end];
}

// Yalnızca boşluktan oluşan seçim yok sayılır; boşluklar silinmez.
function selection(text: string, start: number, end: number): [number, number] {
  const [from, to] = trim(text, start, end);
  return from === to ? [start, start] : [from, to];
}

// Yıldız sayısı biçimi söyler: 1 eğik, 2 kalın, 3 ikisi birden.
type Style = { size: number; sample: string; has: (stars: number) => boolean };

const BOLD: Style = { size: 2, sample: 'kalın metin', has: (stars) => stars >= 2 };
const ITALIC: Style = { size: 1, sample: 'eğik metin', has: (stars) => stars % 2 === 1 };

// Bir satırdaki işaretlenecek parça: `from`-`to` arası yerine `open + content + close` gelir.
type Span = { from: number; to: number; open: string; content: string; close: string; on: boolean };

// Kaçışlı karakter, satır içi kod ve eşi olmayan ters tırnaklar atlanır; kalan her `*` adaydır.
const TOKENS = /\\[\s\S]|(`+)(?!`)(?:[^\n]*?[^`\n])?\1(?!`)|`+|\*/g;

const starsIn = (text: string) =>
  new Set(Array.from(text.matchAll(TOKENS)).flatMap((m) => (m[0] === '*' ? [m.index] : [])));

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);

// İki yanı boşluk olan yıldız dizisi düz metindir.
function spaced(text: string, stars: Set<number>, position: number): boolean {
  if (!stars.has(position)) return false;
  let first = position;
  while (stars.has(first - 1)) first--;
  let last = position + 1;
  while (stars.has(last)) last++;
  return isSpace(text[first - 1]) && isSpace(text[last]);
}

// Bir açılış ve kapanış eşi: `open` ve `close` işaretlerin başladığı yer, `size` yıldız sayısı.
type Pair = { open: number; close: number; size: number };

// `from`-`to` arasındaki eşleşen yıldızlar. `split`: hem yalnızca kapatabilen hem yalnızca
// açabilen bir dizi eşsiz kaldı; ikisinin de eşi aralığın dışında (`a** ve **b`). Tek yönde
// eşsiz kalan dizi düz yıldızdır (`kedi* uyur`).
function pairUp(text: string, stars: Set<number>, from: number, to: number) {
  const pairs: Pair[] = [];
  const waiting: { at: number; left: number; closes: boolean }[] = [];
  let strayCloser = false;
  let at = from;
  while (at < to) {
    if (!stars.has(at)) {
      at++;
      continue;
    }
    let next = at + 1;
    while (next < to && stars.has(next)) next++;
    const length = next - at;
    const opens = !isSpace(text[next]);
    const closes = !isSpace(text[at - 1]);
    let used = 0;
    while (closes && used < length && waiting.length > 0) {
      const opener = waiting[waiting.length - 1];
      const size = Math.min(opener.left, length - used);
      opener.left -= size;
      pairs.push({ open: opener.at + opener.left, close: at + used, size });
      used += size;
      if (opener.left === 0) waiting.pop();
    }
    if (used < length) {
      if (opens) waiting.push({ at, left: length - used, closes });
      else if (closes) strayCloser = true;
    }
    at = next;
  }
  return { pairs, split: strayCloser && waiting.some((run) => !run.closes) };
}

function span(
  text: string,
  stars: Set<number>,
  start: number,
  end: number,
  style: Style,
): Span | null {
  // Seçimin ucundaki düz yıldız ve ona bitişik boşluk işaretlerin dışında kalır.
  while (start < end && (isSpace(text[start]) || spaced(text, stars, start))) start++;
  while (end > start && (isSpace(text[end - 1]) || spaced(text, stars, end - 1))) end--;
  let from = start;
  let to = end;
  while (from < to && stars.has(from)) from++;
  while (to > from && stars.has(to - 1)) to--;
  if (from === to) return null;

  let before = from;
  while (stars.has(before - 1)) before--;
  let after = to;
  while (stars.has(after)) after++;
  const size = Math.min(from - before, after - to);

  // Uçlardaki yıldızlar tek bir çifttir. Seçim işaretleri de içeriyorsa ve içerideki işaretlerin
  // eşi dışarıda kalıyorsa (`**a** ve **b**`) öyle değildir. Yalnızca iç metin seçiliyse (ilk
  // basıştan sonraki durum) içerideki eşsiz yıldızlar yazarındır (`a* ve *b`).
  const core = pairUp(text, stars, from, to);
  const marksSelected = start < from || end > to;
  const wrapped = size > 0 && !(marksSelected && core.split);
  const first = Math.min(start, from - size);
  const last = Math.max(end, to + size);
  const inner = wrapped ? core.pairs : pairUp(text, stars, first, last).pairs;
  // İçeride aynı biçimin eşi varsa (`**a** ve **b**`) eşler kaldırılıp parçanın tamamı sarılır.
  // Düz yıldızların eşi yoktur, yerinde kalırlar.
  if (inner.some((pair) => style.has(pair.size))) {
    const pairs = wrapped ? [{ open: from - size, close: to, size }, ...inner] : inner;
    const dropped = new Set(
      pairs
        .filter((pair) => style.has(pair.size))
        .flatMap(({ open, close }) =>
          Array.from({ length: style.size }, (_, i) => [open + i, close + i]).flat(),
        ),
    );
    let content = '';
    for (let at = first; at < last; at++) if (!dropped.has(at)) content += text[at];
    return { from: first, to: last, open: '', content, close: '', on: false };
  }
  const marks = '*'.repeat(size);
  return {
    from: from - size,
    to: to + size,
    open: marks,
    content: text.slice(from, to),
    close: marks,
    on: style.has(size),
  };
}

function wordAt(text: string, position: number): [number, number] | null {
  for (const match of text.matchAll(WORD)) {
    const end = match.index + match[0].length;
    if (match.index < position && position < end) return [match.index, end];
  }
  return null;
}

function toggleStars(text: string, start: number, end: number, style: Style): BodyEdit {
  let [from, to] = selection(text, start, end);
  if (from === to) {
    const word = wordAt(text, from);
    if (!word) {
      const marks = '*'.repeat(style.size);
      const at = from + marks.length;
      return {
        text: text.slice(0, from) + marks + style.sample + marks + text.slice(from),
        start: at,
        end: at + style.sample.length,
      };
    }
    [from, to] = word;
  }

  // Her dolu satır başlık ya da liste işaretinden sonra ayrı ayrı sarılır.
  const spans: Span[] = [];
  const stars = starsIn(text);
  for (const line of lines(text)) {
    const [first, last] = trim(
      text,
      Math.max(from, line.from + PREFIX.exec(line.value)![0].length),
      Math.max(from, Math.min(to, line.from + line.value.length)),
    );
    const found = first < last ? span(text, stars, first, last, style) : null;
    if (found) spans.push(found);
  }
  if (spans.length === 0) return { text, start, end };

  const remove = spans.every((item) => item.on);
  const marks = '*'.repeat(style.size);
  let result = '';
  let copied = 0;
  let selectionStart = -1;
  let selectionEnd = 0;
  for (const item of spans) {
    let { open, close } = item;
    if (remove) {
      open = open.slice(style.size);
      close = close.slice(style.size);
    } else if (!item.on) {
      open += marks;
      close += marks;
    }
    result += text.slice(copied, item.from) + open;
    if (selectionStart < 0) selectionStart = result.length;
    result += item.content;
    selectionEnd = result.length;
    result += close;
    copied = item.to;
  }
  return { text: result + text.slice(copied), start: selectionStart, end: selectionEnd };
}

export const toggleBold = (text: string, start: number, end: number) =>
  toggleStars(text, start, end, BOLD);

export const toggleItalic = (text: string, start: number, end: number) =>
  toggleStars(text, start, end, ITALIC);

type Block = { mark: string; sample: string; has: RegExp };

const HEADING: Block = { mark: '## ', sample: 'başlık', has: /^#/ };
const LIST: Block = { mark: '- ', sample: 'liste öğesi', has: /^[-*+]/ };

function toggleLines(text: string, start: number, end: number, block: Block): BodyEdit {
  const all = lines(text);
  const first = lineAt(all, start);
  // Sonraki satırın başında biten seçim o satırı kapsamaz.
  const last = lineAt(all, end > start && text[end - 1] === '\n' ? end - 1 : end);
  const filled = all.slice(first, last + 1).filter((line) => line.value.trim() !== '');

  if (filled.length === 0) {
    if (first !== last) return { text, start, end };
    const { from, value } = all[first];
    const at = from + block.mark.length;
    return {
      text: text.slice(0, from) + block.mark + block.sample + text.slice(from + value.length),
      start: at,
      end: at + block.sample.length,
    };
  }

  const marked = (line: Line) => block.has.test(PREFIX.exec(line.value)![2] ?? '');
  const remove = filled.every(marked);
  const changes = all.map((line) => {
    const [prefix, indent] = PREFIX.exec(line.value)!;
    if (!filled.some((item) => item.from === line.from) || (!remove && marked(line))) {
      return { value: line.value, before: 0, after: 0 };
    }
    const next = remove ? indent : indent + block.mark;
    return {
      value: next + line.value.slice(prefix.length),
      before: prefix.length,
      after: next.length,
    };
  });
  const result = changes.map((change) => change.value).join('\n');
  const moved = lines(result);
  const move = (position: number) => {
    const index = lineAt(all, position);
    const { before, after } = changes[index];
    const column = position - all[index].from;
    // İşaretin içindeki konum yeni işaretin sonuna gider.
    return moved[index].from + (column <= before ? after : column - before + after);
  };
  return { text: result, start: move(start), end: move(end) };
}

export const toggleHeading = (text: string, start: number, end: number) =>
  toggleLines(text, start, end, HEADING);

export const toggleList = (text: string, start: number, end: number) =>
  toggleLines(text, start, end, LIST);

export function toggleLink(text: string, start: number, end: number): BodyEdit {
  let [from, to] = selection(text, start, end);
  if (text.slice(from, to).includes('\n')) return { text, start, end };

  for (const match of text.matchAll(LINK)) {
    const [whole, image, label] = match;
    const last = match.index + whole.length;
    const inside =
      from === to ? match.index < from && to < last : match.index <= from && to <= last;
    if (!inside) continue;
    if (image) return { text, start, end };
    return {
      text: text.slice(0, match.index) + label + text.slice(last),
      start: match.index,
      end: match.index + label.length,
    };
  }

  // Satırın başlık ya da liste işareti linkin dışında kalır.
  if (from < to) {
    const line = lines(text)[lineAt(lines(text), from)];
    from = Math.min(to, Math.max(from, line.from + PREFIX.exec(line.value)![0].length));
  }
  const label = text.slice(from, to) || 'link metni';
  const address = 'https://';
  const selected = from === to ? label : address;
  const at = from + (from === to ? 1 : label.length + 3);
  return {
    text: `${text.slice(0, from)}[${label}](${address})${text.slice(to)}`,
    start: at,
    end: at + selected.length,
  };
}
