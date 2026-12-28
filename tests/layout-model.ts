// jsdom yerleşim yapmaz. Bu yardımcı, `css-cascade.ts`'in bulduğu değerlerden öğelerin yatay
// konumunu (blok, auto margin, max-width, flex ve grid sütunları) ve makale bandındaki dikey
// konumunu hesaplar. Hangi selector ya da özellikle hizalandığı önemli değildir.
import { computedStyles, type Medium } from './css-cascade';

export function layout(width: number, medium: Medium = 'screen') {
  const styles = computedStyles(width, medium);
  const value = (element: Element, property: string) => styles.value(element, property);

  // px, rem, em, %, vw, calc(), min(), max(), clamp(). Uzunluk değilse undefined.
  function pixels(element: Element, property: string, base: number): number | undefined {
    const text = value(element, property);
    if (!text || /auto|none|content|normal/.test(text)) return undefined;
    return evaluate(element, text, base);
  }

  function evaluate(element: Element, text: string, base: number): number {
    const units: Record<string, number> = {
      px: 1,
      rem: 16,
      em: styles.fontSize(element),
      '%': base / 100,
      vw: width / 100,
    };
    const expression = text
      .replace(/env\([^,()]*(?:,\s*([^()]*))?\)/g, (_, fallback) => fallback ?? '0px')
      .replace(
        /(\d*\.?\d+)(px|rem|em|%|vw)/g,
        (_, number, unit) => ` ${Number(number) * units[unit]} `,
      )
      .replace(/calc\(/g, '(');
    const clamp = (low: number, middle: number, high: number) =>
      Math.max(low, Math.min(middle, high));
    return Function('min', 'max', 'clamp', `return (${expression});`)(Math.min, Math.max, clamp);
  }

  const side = (element: Element, property: string, base: number) =>
    pixels(element, property, base) ?? 0;

  const outOfFlow = (element: Element) =>
    /^(absolute|fixed)$/.test(value(element, 'position') ?? '') ||
    value(element, 'display') === 'none';

  const order = (element: Element) => Number(value(element, 'order') ?? 0);

  const inFlow = (parent: Element) =>
    Array.from(parent.children)
      .filter((child) => !outOfFlow(child))
      .sort((a, b) => order(a) - order(b));

  function tracks(element: Element, available: number) {
    const template = value(element, 'grid-template-columns') ?? 'minmax(0, 1fr)';
    const split = (text: string) => text.match(/([\w-]+\((?:[^()]|\([^()]*\))*\)|[^\s]+)/g) ?? [];
    const list = split(template).flatMap((track) => {
      const repeat = /^repeat\(\s*(\d+)\s*,(.*)\)$/.exec(track);
      return repeat ? Array(Number(repeat[1])).fill(repeat[2].trim()) : [track];
    });
    const gap = side(element, 'column-gap', available);
    const parsed = list.map((track: string) => {
      const inner = /^minmax\([^,]*,(.*)\)$/.exec(track)?.[1].trim() ?? track;
      const fraction = /^([\d.]+)fr$/.exec(inner)?.[1];
      return fraction
        ? { fr: Number(fraction), size: 0 }
        : { fr: 0, size: evaluate(element, inner, available) };
    });
    const fixed = parsed.reduce((total, track) => total + track.size, 0);
    const fractions = parsed.reduce((total, track) => total + track.fr, 0);
    const free = available - fixed - gap * (parsed.length - 1);
    return { gap, sizes: parsed.map((t) => (t.fr ? (free * t.fr) / fractions : t.size)) };
  }

  type Box = { left: number; width: number };

  // Öğenin dolgusunun içinde kalan alan.
  function content(element: Element): Box {
    const own = box(element);
    const left = side(element, 'padding-left', own.width);
    const right = side(element, 'padding-right', own.width);
    return { left: own.left + left, width: own.width - left - right };
  }

  // Öğenin kenarlık kutusu (`getBoundingClientRect`'in yatay karşılığı).
  function box(element: Element): Box {
    const parent = element.parentElement;
    if (!parent) return { left: 0, width };
    let area = content(parent);
    const display = value(parent, 'display') ?? 'block';
    const column = /column/.test(value(parent, 'flex-direction') ?? '');
    if (/grid/.test(display)) {
      const { sizes, gap } = tracks(parent, area.width);
      const index = inFlow(parent).indexOf(element) % sizes.length;
      const before = sizes.slice(0, index).reduce((total, size) => total + size + gap, 0);
      area = { left: area.left + before, width: sizes[index] };
    } else if (/flex/.test(display) && !column && inFlow(parent)[0] !== element) {
      return { left: Number.NaN, width: area.width }; // yalnızca ilk öğenin yeri hesaplanır
    }
    const leftAuto = value(element, 'margin-left') === 'auto';
    const rightAuto = value(element, 'margin-right') === 'auto';
    const marginLeft = leftAuto ? 0 : side(element, 'margin-left', area.width);
    const marginRight = rightAuto ? 0 : side(element, 'margin-right', area.width);
    let own = pixels(element, 'width', area.width) ?? area.width - marginLeft - marginRight;
    own = Math.min(own, pixels(element, 'max-width', area.width) ?? own);
    own = Math.max(own, pixels(element, 'min-width', area.width) ?? own);
    let left = area.left + marginLeft;
    if (leftAuto && rightAuto) left = area.left + Math.max(0, (area.width - own) / 2);
    if (value(element, 'position') === 'relative') left += side(element, 'left', area.width);
    return { left, width: own };
  }

  // Yazının başladığı yer: kenarlık kutusu artı öğenin kendi sol dolgusu.
  const textLeft = (element: Element) => content(element).left;

  // --- Dikey konum (makale bandı) ---------------------------------------------------------------

  const vertical = (element: Element, property: string) => side(element, property, 0);

  const border = (element: Element) =>
    vertical(element, 'border-top-width') + vertical(element, 'border-bottom-width');

  function height(element: Element): number {
    const fixed = pixels(element, 'height', 0);
    const children = inFlow(element);
    const inner = children.length
      ? children.reduce((total, child) => total + outerHeight(child), 0)
      : styles.lineHeight(element);
    const natural =
      inner +
      vertical(element, 'padding-top') +
      vertical(element, 'padding-bottom') +
      border(element);
    return Math.max(fixed ?? natural, vertical(element, 'min-height'));
  }

  const outerHeight = (element: Element) =>
    vertical(element, 'margin-top') + height(element) + vertical(element, 'margin-bottom');

  // `root`'un üst kenarından öğenin üst kenarına uzaklık. Banddaki kapak hesaba katılmaz: kapak
  // üstteyse uzaklık kapağın alt kenarından, yandaysa bandın üst kenarından ölçülmüş olur.
  function top(element: Element, root: Element): number {
    if (element === root) return 0;
    const parent = element.parentElement!;
    const position = value(element, 'position');
    if (position === 'absolute') {
      let containing = parent;
      while (containing !== root && !value(containing, 'position')) {
        containing = containing.parentElement!;
      }
      const origin = top(containing, root);
      const margin = vertical(element, 'margin-top');
      const declared = pixels(element, 'top', height(containing));
      if (declared !== undefined) return origin + declared + margin;
      const bottom = pixels(element, 'bottom', height(containing));
      if (bottom !== undefined) return origin + height(containing) - bottom - height(element);
    }
    const siblings = Array.from(parent.children);
    const before = siblings
      .slice(0, siblings.indexOf(element))
      .filter((sibling) => !outOfFlow(sibling) && !sibling.matches('.cover'))
      .reduce((total, sibling) => total + outerHeight(sibling), 0);
    const offset = position === 'relative' ? vertical(element, 'top') : 0;
    return (
      top(parent, root) +
      vertical(parent, 'padding-top') +
      before +
      vertical(element, 'margin-top') +
      offset
    );
  }

  return { styles, value, box, textLeft, top, height, pixels: side };
}
