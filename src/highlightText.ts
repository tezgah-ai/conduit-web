// Gövde metninde saklanan cümleler: seçimin okunması ve işaretlenmesi. Metin, gövdenin metin
// düğümlerinden boşluk dizileri tek boşluğa indirilerek kurulur. `data-no-highlight` taşıyan
// öğelerin yazısı (kod bloğunun düğmesi) metnin parçası değildir.

export type Passage = { text: string; occurrence: number };

const SKIPPED = '[data-no-highlight]';

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (node) =>
    node.parentElement?.closest(SKIPPED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

// `positions[i]`, `text[i]` karakterinin ham metindeki yeridir.
function squeeze(raw: string) {
  let text = '';
  const positions: number[] = [];
  for (let index = 0; index < raw.length; index++) {
    const space = /\s/.test(raw[index]);
    if (space && (text === '' || text.endsWith(' '))) continue;
    text += space ? ' ' : raw[index];
    positions.push(index);
  }
  return { text, positions };
}

const rawText = (nodes: Text[]) => nodes.map((node) => node.data).join('');

// Aynı metnin geçtiği yerler; üst üste binenler de sayılır.
function matches(text: string, part: string): number[] {
  const found: number[] = [];
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) found.push(at);
  return found;
}

// Seçim bütünüyle gövdede değilse ya da yalnızca boşluksa `null`.
export function readPassage(root: Node, range: Range): Passage | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  // Konumun, atlanan yazılar sayılmadan, ham metindeki yeri.
  const offsetOf = (container: Node, offset: number) => {
    const before = document.createRange();
    before.setStart(root, 0);
    before.setEnd(container, offset);
    const fragment = before.cloneContents();
    fragment.querySelectorAll(SKIPPED).forEach((element) => element.remove());
    return fragment.textContent!.length;
  };
  const start = offsetOf(range.startContainer, range.startOffset);
  const end = offsetOf(range.endContainer, range.endOffset);

  const { text, positions } = squeeze(rawText(textNodes(root)));
  let from = positions.findIndex((position) => position >= start);
  if (from < 0) return null;
  let to = from;
  while (to < positions.length && positions[to] < end) to++;
  if (text[from] === ' ') from++;
  const selected = text.slice(from, to).trimEnd();
  if (selected === '') return null;
  return {
    text: selected,
    occurrence: matches(text, selected).filter((at) => at < from).length,
  };
}

// Bu öğelerin doğrudan altındaki boşluk düğümleri yerleşim içindir; işaretlenmez.
const BLOCK_PARENTS = 'div, ul, ol, li, table, thead, tbody, tr, blockquote';

// Cümleleri `mark.highlight` ile işaretler. Gövdede bulunamayanların sırasını ve işaretleri kaldıran
// fonksiyonu döner.
export function markPassages(root: Element, passages: Passage[]) {
  const nodes = textNodes(root);
  const raw = rawText(nodes);
  const { text, positions } = squeeze(raw);
  const covered = new Array<boolean>(raw.length).fill(false);
  const missing: number[] = [];

  passages.forEach((passage, index) => {
    const part = squeeze(passage.text).text.trimEnd();
    const found = part === '' ? [] : matches(text, part);
    if (found.length === 0) {
      missing.push(index);
      return;
    }
    const at = found[passage.occurrence] ?? found[0];
    covered.fill(true, positions[at], positions[at + part.length - 1] + 1);
  });

  const marks: HTMLElement[] = [];
  let offset = 0;
  for (const node of nodes) {
    const base = offset;
    const { length } = node;
    offset += length;
    if (!node.data.trim() && node.parentElement?.matches(BLOCK_PARENTS)) continue;
    // Sondan başa bölünür: öndeki konumlar değişmez.
    let end = length;
    while (end > 0) {
      let start = end - 1;
      const marked = covered[base + start];
      while (start > 0 && covered[base + start - 1] === marked) start--;
      if (marked) {
        if (end < node.length) node.splitText(end);
        const piece = start > 0 ? node.splitText(start) : node;
        const mark = document.createElement('mark');
        mark.className = 'highlight';
        piece.replaceWith(mark);
        mark.append(piece);
        marks.push(mark);
      }
      end = start;
    }
  }

  function unmark() {
    for (const mark of marks) {
      const parent = mark.parentNode;
      mark.replaceWith(...mark.childNodes);
      parent?.normalize();
    }
  }

  return { missing, unmark };
}
