// Sesli okunacak metni çizilmiş gövdeden çıkarır ve tarayıcıya tek tek verilecek parçalara böler.

// Tarayıcıya tek seferde verilen metnin üst sınırı.
export const MAX_SPEECH_CHUNK = 200;

// Kod, düğme yazıları ve resimler okunmaz.
const SKIPPED = 'pre, code, button, img, svg, [role="button"]';

// Bu öğelerin başı ve sonu cümle sınırıdır.
const BLOCKS = 'address, blockquote, div, h1, h2, h3, h4, h5, h6, hr, li, ol, p, table, td, th, tr, ul';

const ADDRESS = /(?:https?:\/\/|mailto:|www\.)\S+/gi;

// `start`, parçanın ait olduğu cümlenin ilk parçasının sırasıdır.
export type SpeechChunk = { text: string; start: number };

// Yazısı adresin kendisi olan link (`<https://...>`) okunmaz.
function isAddressLink(element: Element): boolean {
  if (element.tagName !== 'A') return false;
  const href = element.getAttribute('href') ?? '';
  const label = element.textContent ?? '';
  return [label, `mailto:${label}`].some((text) => encodeURI(text) === href || text === href);
}

// Gövdenin okunacak metni, blok sınırlarından ayrılmış olarak.
function blockTexts(root: Node): string[] {
  const blocks: string[] = [];
  let current = '';

  function close() {
    blocks.push(current);
    current = '';
  }

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) current += node.textContent;
    if (!(node instanceof Element)) return;
    const block = node.matches(BLOCKS);
    if (block) close();
    if (node.tagName === 'BR') current += ' ';
    else if (!node.matches(SKIPPED) && !isAddressLink(node)) node.childNodes.forEach(walk);
    // Atlanan kod bloğu da öncesindeki metni sonrasından ayırır.
    if (block || node.tagName === 'PRE') close();
  }

  walk(root);
  close();
  return blocks;
}

// Nokta, ünlem, soru işareti ya da üç noktadan sonraki boşlukta bölünür. Sıra sayısı (`19. yüzyıl`)
// cümle sonu değildir.
function sentences(text: string): string[] {
  return text
    .replace(ADDRESS, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…]["'”’»)\]]*) (?!(?<=\p{N}\. )\p{Ll})/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
}

// Sığmayan cümle sözcük sınırından, sınırdan uzun tek sözcük de kendi içinde bölünür.
function pieces(sentence: string): string[] {
  const result: string[] = [];
  let current = '';
  for (const word of sentence.split(' ')) {
    const joined = current ? `${current} ${word}` : word;
    if (joined.length <= MAX_SPEECH_CHUNK) {
      current = joined;
      continue;
    }
    if (current) result.push(current);
    current = '';
    // Karakter karakter eklenir: iki birimlik karakterler ortadan bölünmez.
    for (const char of word) {
      if (current.length + char.length > MAX_SPEECH_CHUNK) {
        result.push(current);
        current = '';
      }
      current += char;
    }
  }
  if (current) result.push(current);
  return result;
}

// Önce başlık, sonra gövde.
export function speechChunks(title: string, body: Node): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  for (const block of [title, ...blockTexts(body)]) {
    for (const sentence of sentences(block)) {
      const start = chunks.length;
      chunks.push(...pieces(sentence).map((text) => ({ text, start })));
    }
  }
  return chunks;
}
