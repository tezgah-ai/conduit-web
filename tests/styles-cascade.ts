// public/styles.css'i verilen ekran genişliğinde uygular. jsdom @media, var() ve env() hesaplamadığı
// için cascade (media, özgüllük, sıra, kalıtım, var(), light-dark()) burada yapılır. Böylece testler
// class adlarına ya da kuralların nasıl yazıldığına değil, öğeye uygulanan değere bakar.
import { readFileSync } from 'node:fs';

type Declaration = { property: string; value: string; important: boolean };
type Rule = { selectors: string[]; media: string[]; declarations: Declaration[]; order: number };
export type Options = { width?: number; pseudo?: 'before' | 'after' };

// Parantez ve tırnak içindekileri bölmeden ayırır.
function split(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let part = '';
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (depth === 0 && separator.test(char)) {
      parts.push(part.trim());
      part = '';
      continue;
    }
    part += char;
  }
  parts.push(part.trim());
  return parts.filter(Boolean);
}

const SIDES = ['top', 'right', 'bottom', 'left'];

function box(value: string, name: (side: string) => string): [string, string][] {
  const [top, right = top, bottom = top, left = right] = split(value, /\s/);
  return [top, right, bottom, left].map((item, index) => [name(SIDES[index]), item]);
}

// Kısa yazımları ve mantıksal özellikleri testlerin sorduğu tekil özelliklere açar.
function expand(property: string, value: string): [string, string][] {
  const parts = split(value, /\s/);
  const [first, second = first] = parts;
  switch (property) {
    case 'padding':
    case 'margin':
      return box(value, (side) => `${property}-${side}`);
    case 'inset':
      return box(value, (side) => side);
    case 'padding-block':
    case 'margin-block': {
      const base = property.split('-')[0];
      return [
        [`${base}-top`, first],
        [`${base}-bottom`, second],
      ];
    }
    case 'inset-block':
      return [
        ['top', first],
        ['bottom', second],
      ];
    case 'padding-block-end':
      return [['padding-bottom', value]];
    case 'margin-block-end':
      return [['margin-bottom', value]];
    case 'inset-block-end':
      return [['bottom', value]];
    case 'block-size':
      return [['height', value]];
    case 'max-inline-size':
      return [['max-width', value]];
    case 'word-wrap':
      return [['overflow-wrap', value]];
    case 'overflow':
      return [
        ['overflow-x', first],
        ['overflow-y', second],
      ];
    case 'background': {
      const color = parts.find((part) =>
        /^(#|rgba?\(|var\(|light-dark\(|white$|black$|transparent$)/i.test(part),
      );
      return [['background-color', color ?? 'transparent']];
    }
    case 'font': {
      const tokens = split(value.replace(/\s*\/\s*/g, '/'), /\s/);
      const size = tokens.findIndex((token) =>
        /^(\d*\.?\d+(px|rem|em|%|pt|vw)|clamp\(|calc\()|\//.test(token),
      );
      return [['font-family', size < 0 ? value : tokens.slice(size + 1).join(' ')]];
    }
    default:
      return [[property, value]];
  }
}

function parse(css: string): Rule[] {
  const rules: Rule[] = [];
  const stack: { prelude: string; selectors: string[]; media: string[]; body: string[] }[] = [];
  let buffer = '';
  let depth = 0;
  let quote = '';
  let order = 0;

  const flush = () => {
    const block = stack[stack.length - 1];
    if (block && buffer.trim()) block.body.push(buffer.trim());
    buffer = '';
  };

  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (depth === 0 && char === '{') {
      const prelude = buffer.trim();
      buffer = '';
      const parent = stack[stack.length - 1];
      let selectors = parent?.selectors ?? [];
      let media = parent?.media ?? [];
      if (prelude.startsWith('@media')) media = [...media, prelude.slice(6).trim()];
      else if (/^@(keyframes|-webkit-keyframes|font-face)/.test(prelude)) media = [...media, 'print'];
      else if (!prelude.startsWith('@')) {
        const children = split(prelude, /,/);
        selectors = selectors.length
          ? children.map((child) => {
              const scope = `:is(${selectors.join(',')})`;
              return child.includes('&') ? child.replace(/&/g, scope) : `${scope} ${child}`;
            })
          : children;
      }
      stack.push({ prelude, selectors, media, body: [] });
      continue;
    } else if (depth === 0 && char === ';') {
      flush();
      continue;
    } else if (depth === 0 && char === '}') {
      flush();
      const block = stack.pop();
      if (!block) continue;
      const declarations = block.body.flatMap((line) => {
        const colon = line.indexOf(':');
        if (colon < 0) return [];
        const name = line.slice(0, colon).trim();
        const property = name.startsWith('--') ? name : name.toLowerCase();
        const raw = line.slice(colon + 1).trim();
        const important = /!\s*important$/i.test(raw);
        return expand(property, raw.replace(/\s*!\s*important$/i, '')).map(([p, v]) => ({
          property: p,
          value: v,
          important,
        }));
      });
      rules.push({
        selectors: block.selectors,
        media: block.media,
        declarations,
        order: order++,
      });
      continue;
    }
    buffer += char;
  }
  return rules;
}

let parsed: Rule[] | undefined;
const rules = () => (parsed ??= parse(readFileSync('public/styles.css', 'utf8')));

export function mediaApplies(query: string, width: number): boolean {
  return split(query, /,/).some((item) => {
    if (/print|prefers-|hover|pointer|orientation|forced-colors/.test(item)) return false;
    const pixels = (number: string, unit: string) => Number(number) * (/r?em/.test(unit) ? 16 : 1);
    const compare = (left: number, operator: string, right: number) =>
      operator === '<'
        ? left < right
        : operator === '<='
          ? left <= right
          : operator === '>'
            ? left > right
            : left >= right;
    const matches = Array.from(item.matchAll(/\(([^()]*)\)/g), ([, feature]) => {
      const minMax = /^\s*(min|max)-width\s*:\s*([\d.]+)(px|rem|em)\s*$/.exec(feature);
      if (minMax) {
        const limit = pixels(minMax[2], minMax[3]);
        return minMax[1] === 'min' ? width >= limit : width <= limit;
      }
      const range =
        /^\s*(?:([\d.]+)(px|rem|em)\s*(<=?|>=?)\s*)?width(?:\s*(<=?|>=?)\s*([\d.]+)(px|rem|em))?\s*$/.exec(
          feature,
        );
      if (!range) return false;
      const [, low, lowUnit, lowOperator, highOperator, high, highUnit] = range;
      return (
        (!low || compare(pixels(low, lowUnit), lowOperator, width)) &&
        (!high || compare(width, highOperator, pixels(high, highUnit)))
      );
    }).every(Boolean);
    return /^\s*not\b/.test(item) ? !matches : matches;
  });
}

function specificity(selector: string): number {
  const flat = selector.replace(/:where\([^()]*\)/g, '').replace(/:(is|not|has)\(/g, ' (');
  const ids = flat.match(/#[\w-]+/g)?.length ?? 0;
  const classes = flat.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g)?.length ?? 0;
  const tags =
    flat.replace(/\[[^\]]*\]/g, '').match(/(^|[\s>+~(,])[a-z][\w-]*|::[\w-]+/gi)?.length ?? 0;
  return ids * 10000 + classes * 100 + tags;
}

function matches(element: Element, selector: string, pseudo?: string): boolean {
  const suffix = /::?(before|after)$/.exec(selector);
  if ((suffix?.[1] ?? undefined) !== pseudo) return false;
  const base = suffix ? selector.slice(0, suffix.index) || '*' : selector;
  try {
    return element.matches(/[\s>+~]$/.test(base) ? `${base}*` : base);
  } catch {
    return false; // jsdom'un tanımadığı tarayıcıya özel selector'lar
  }
}

// Öğeye doğrudan uygulanan (kalıtım hariç) değer.
function cascaded(element: Element, property: string, options: Options): string | undefined {
  const { width = 360, pseudo } = options;
  let best: { rank: number[]; value: string } | undefined;
  const inline = pseudo ? '' : (element as HTMLElement).style?.getPropertyValue(property);
  if (inline) return inline;
  for (const rule of rules()) {
    // Selector eşleştirmesi pahalıdır; özelliği bildirmeyen kurallar önce elenir.
    if (!rule.declarations.some((declaration) => declaration.property === property)) continue;
    if (!rule.media.every((query) => mediaApplies(query, width))) continue;
    const weights = rule.selectors
      .filter((selector) => matches(element, selector, pseudo))
      .map(specificity);
    if (!weights.length) continue;
    for (const declaration of rule.declarations) {
      if (declaration.property !== property) continue;
      const rank = [declaration.important ? 1 : 0, Math.max(...weights), rule.order];
      const difference = best
        ? rank[0] - best.rank[0] || rank[1] - best.rank[1] || rank[2] - best.rank[2]
        : 1;
      if (difference >= 0) best = { rank, value: declaration.value };
    }
  }
  return best?.value;
}

const INHERITED = /^(--|color$|font-family$|overflow-wrap$|word-break$|white-space$|visibility$)/;

function closing(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    if (text[index] === ')' && --depth === 0) return index;
  }
  return text.length;
}

function substitute(element: Element, value: string, options: Options): string {
  const found = /(var|light-dark)\(/.exec(value);
  if (!found) return value;
  const open = found.index + found[0].length - 1;
  const end = closing(value, open);
  const inner = value.slice(open + 1, end);
  let result: string;
  if (found[1] === 'var') {
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    result =
      styleOf(element, name, { width: options.width }) ??
      (comma < 0 ? '' : inner.slice(comma + 1).trim());
  } else {
    const [light, dark] = split(inner, /,/);
    result = document.documentElement.getAttribute('data-theme') === 'dark' ? dark : light;
  }
  return substitute(element, value.slice(0, found.index) + result + value.slice(end + 1), options);
}

export function styleOf(
  element: Element,
  property: string,
  options: Options = {},
): string | undefined {
  const value = cascaded(element, property, options);
  if (value === undefined || value === 'inherit') {
    const parent = options.pseudo ? element : element.parentElement;
    if (parent && (value === 'inherit' || INHERITED.test(property))) {
      return styleOf(parent, property, { width: options.width });
    }
    return undefined;
  }
  return substitute(element, value, options);
}

type Rgba = [number, number, number, number];

function rgba(value: string): Rgba {
  const text = value.trim().toLowerCase();
  if (text === 'white') return [255, 255, 255, 1];
  if (text === 'black') return [0, 0, 0, 1];
  if (text === 'transparent' || text === 'none') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length < 6 ? Array.from(hex, (c) => c + c).join('') : hex;
    const [r, g, b, a = 255] = full.match(/../g)!.map((pair) => parseInt(pair, 16));
    return [r, g, b, a / 255];
  }
  const parts = /^rgba?\((.*)\)$/.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean);
  if (!parts) throw new Error(`tanınmayan renk: ${value}`);
  const [r, g, b, a = '1'] = parts;
  return [Number(r), Number(g), Number(b), a.endsWith('%') ? parseFloat(a) / 100 : Number(a)];
}

const over = (top: Rgba, bottom: Rgba): Rgba => [
  top[0] * top[3] + bottom[0] * (1 - top[3]),
  top[1] * top[3] + bottom[1] * (1 - top[3]),
  top[2] * top[3] + bottom[2] * (1 - top[3]),
  1,
];

const css = ([r, g, b]: Rgba) => `rgb(${[r, g, b].map(Math.round).join(', ')})`;

function background(element: Element, width?: number): Rgba {
  const below: Rgba = element.parentElement
    ? background(element.parentElement, width)
    : [255, 255, 255, 1];
  const own = styleOf(element, 'background-color', { width });
  return own ? over(rgba(own), below) : below;
}

// Ekranda görünen zemin ve yazı rengi, `rgb(r, g, b)` biçiminde.
export const backgroundColor = (element: Element, width?: number) =>
  css(background(element, width));

export const textColor = (element: Element, width?: number) =>
  css(over(rgba(styleOf(element, 'color', { width }) ?? 'black'), background(element, width)));

export function contrast(element: Element, width?: number): number {
  const luminance = (color: string) => {
    const [r, g, b] = rgba(color)
      .slice(0, 3)
      .map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [
    luminance(textColor(element, width)),
    luminance(backgroundColor(element, width)),
  ].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}
