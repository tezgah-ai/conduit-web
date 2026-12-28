// jsdom yerleşim yapmaz ve `var()`, `rem`, `calc()` değerlerini hesaplamaz. Bu yardımcı,
// public/styles.css'i (ve sayfadaki <style> öğelerini) DOM'a uygulayıp tarayıcının hesaplayacağı
// değeri bulur. Hangi selector, class ya da attribute kullanıldığı önemli değildir.
import { readFileSync } from 'node:fs';

type Declaration = { value: string; important: boolean };
type Rule = { selector: string; declarations: Map<string, Declaration> };
export type Rgba = [number, number, number, number];
type LineHeight = { factor: number } | { px: number };

// Parantez, köşeli parantez ve tırnak içindeki ayraçları atlayarak böler.
function split(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === separator && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function addDeclaration(target: Map<string, Declaration>, text: string) {
  const colon = text.indexOf(':');
  if (colon < 0) return;
  let property = text.slice(0, colon).trim();
  if (!property.startsWith('--')) property = property.toLowerCase();
  let value = text.slice(colon + 1).trim();
  const important = /!\s*important$/i.test(value);
  value = value.replace(/!\s*important$/i, '').trim();

  const set = (name: string, next: string) => {
    if (target.get(name)?.important && !important) return;
    target.set(name, { value: next, important });
  };

  if (property === 'background') set('background-color', value);
  else if (property === 'font') {
    const match = /(?:^|\s)([\d.]+(?:px|rem|em|%))(?:\s*\/\s*([\d.]+(?:px|rem|em|%)?))?\s+(.+)$/.exec(
      value,
    );
    set('font-size', match ? match[1] : value);
    set('line-height', match ? (match[2] ?? 'normal') : value);
    set('font-family', match ? match[3] : value);
  } else {
    set(property, value);
    for (const [name, part] of longhands(property, value)) set(name, part);
  }
}

const SIDES = ['top', 'right', 'bottom', 'left'];
export type Side = 'top' | 'right' | 'bottom' | 'left';

// Kısayolu tarayıcı gibi uzun adlarına açar; böylece sonradan gelen kısayol ya da uzun ad kazanır.
function longhands(property: string, value: string): [string, string][] {
  if (['border', ...SIDES.map((side) => `border-${side}`)].includes(property)) {
    return borderLonghands(property, value);
  }
  if (['border-color', 'border-width', 'border-style'].includes(property)) {
    const [top = value, right = top, bottom = top, left = right] = split(
      value.replace(/\s+/g, ' '),
      ' ',
    );
    const part = property.slice('border-'.length);
    return [top, right, bottom, left].map((item, index) => [`border-${SIDES[index]}-${part}`, item]);
  }
  if (property === 'padding-block' || property === 'padding-inline') {
    const [start = value, end = start] = split(value.replace(/\s+/g, ' '), ' ');
    const [first, second] = property === 'padding-block' ? ['top', 'bottom'] : ['left', 'right'];
    return [
      [`padding-${first}`, start],
      [`padding-${second}`, end],
    ];
  }
  if (property === 'list-style') {
    // Konum ve görsel dışındaki sözcük işaret türüdür; yalnızca `none` yazılmışsa tür de `none`'dır.
    const tokens = split(value.replace(/\s+/g, ' '), ' ').filter(
      (token) => !/^(inside|outside)$|^url\(|gradient\(/i.test(token),
    );
    const kind =
      tokens.find((token) => !/^none$/i.test(token)) ?? (tokens.length ? 'none' : 'disc');
    return [['list-style-type', kind]];
  }
  if (!['margin', 'padding', 'border-radius', 'gap'].includes(property)) return [];
  const [first = value, second = first, third = first, fourth = second] = split(
    split(value, '/')[0].replace(/\s+/g, ' '),
    ' ',
  );
  if (property === 'gap') {
    return [
      ['row-gap', first],
      ['column-gap', second],
    ];
  }
  const names =
    property === 'border-radius'
      ? ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => `border-${c}-radius`)
      : ['top', 'right', 'bottom', 'left'].map((side) => `${property}-${side}`);
  return [first, second, third, fourth].map((part, index) => [names[index], part]);
}

// `border` ve `border-<kenar>` kısayolunun kenarlara verdiği renk, kalınlık ve çizgi stili.
function borderLonghands(property: string, value: string): [string, string][] {
  const style = /^(none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/i;
  const width = /^(-?[\d.]+(px|rem|em)?|thin|medium|thick|calc\(.*\))$/i;
  const keyword = /^(inherit|initial|unset|revert)$/i.test(value);
  const tokens = split(value.replace(/\s+/g, ' '), ' ');
  const color = keyword
    ? value
    : (tokens.find((token) => !style.test(token) && !width.test(token)) ?? 'currentcolor');
  const size = keyword
    ? value
    : tokens.some((token) => /^none$/i.test(token))
      ? '0'
      : (tokens.find((token) => width.test(token)) ?? 'medium');
  const line = keyword ? value : (tokens.find((token) => style.test(token)) ?? 'none');
  const sides = property === 'border' ? SIDES : [property.slice('border-'.length)];
  return sides.flatMap((side): [string, string][] => [
    [`border-${side}-color`, color],
    [`border-${side}-width`, size],
    [`border-${side}-style`, line],
  ]);
}

export type Medium = 'screen' | 'print';

function mediaMatches(query: string, width: number, medium: Medium): boolean {
  return split(query, ',').some((alternative) => {
    const negated = /^\s*not\s+/i.test(alternative);
    const matched = alternative
      .replace(/^\s*(not|only)\s+/i, '')
      .split(/\band\b/i)
      .every((part) => {
        const text = part.trim().toLowerCase();
        if (text === '' || text === 'all') return true;
        if (text === 'screen' || text === 'print') return text === medium;
        const match = /^\(\s*(min|max)-width\s*:\s*([\d.]+)(px|rem|em)\s*\)$/.exec(text);
        if (!match) return false;
        const limit = Number(match[2]) * (match[3] === 'px' ? 1 : 16);
        return match[1] === 'min' ? width >= limit : width <= limit;
      });
    return negated ? !matched : matched;
  });
}

function parseRules(css: string, width: number, medium: Medium): Rule[] {
  const rules: Rule[] = [];
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let index = 0;

  function block(selectors: string[], declarations: Map<string, Declaration> | null, skip: boolean) {
    let buffer = '';
    let quote = '';
    let depth = 0;
    while (index < source.length) {
      const char = source[index++];
      if (quote) {
        if (char === quote) quote = '';
        buffer += char;
      } else if (char === '"' || char === "'") {
        quote = char;
        buffer += char;
      } else if (char === '(') {
        depth++;
        buffer += char;
      } else if (char === ')') {
        depth--;
        buffer += char;
      } else if (depth > 0) {
        buffer += char;
      } else if (char === ';') {
        if (declarations) addDeclaration(declarations, buffer);
        buffer = '';
      } else if (char === '}') {
        break;
      } else if (char === '{') {
        const prelude = buffer.trim();
        buffer = '';
        if (prelude.startsWith('@')) {
          const media = /^@media\s+([\s\S]+)$/i.exec(prelude);
          const applies = media
            ? mediaMatches(media[1], width, medium)
            : /^@(supports|layer)\b/i.test(prelude);
          let inner: Map<string, Declaration> | null = null;
          if (selectors.length) {
            inner = new Map();
            if (!skip && applies) {
              for (const selector of selectors) rules.push({ selector, declarations: inner });
            }
          }
          block(selectors, inner, skip || !applies);
        } else {
          const own = split(prelude, ',');
          const combined = selectors.length
            ? selectors.flatMap((parent) =>
                own.map((child) =>
                  child.includes('&')
                    ? child.replaceAll('&', `:is(${parent})`)
                    : `:is(${parent}) ${child}`,
                ),
              )
            : own;
          const inner = new Map<string, Declaration>();
          if (!skip) {
            for (const selector of combined) rules.push({ selector, declarations: inner });
          }
          block(combined, inner, skip);
        }
      } else buffer += char;
    }
    if (declarations && buffer.trim()) addDeclaration(declarations, buffer);
  }

  block([], null, false);
  return rules;
}

function specificity(selector: string): number {
  let score = 0;
  let rest = selector;
  // :where() sayılmaz; :is(), :not() ve :has() en güçlü argümanı kadar sayılır.
  for (;;) {
    const match = /:(where|is|not|has)\(/.exec(rest);
    if (!match) break;
    let depth = 1;
    let end = match.index + match[0].length;
    while (end < rest.length && depth > 0) {
      if (rest[end] === '(') depth++;
      if (rest[end] === ')') depth--;
      end++;
    }
    const inside = rest.slice(match.index + match[0].length, end - 1);
    if (match[1] !== 'where') score += Math.max(0, ...split(inside, ',').map(specificity));
    rest = `${rest.slice(0, match.index)} ${rest.slice(end)}`;
  }
  const attributes = rest.match(/\[[^\]]*\]/g)?.length ?? 0;
  rest = rest.replace(/\[[^\]]*\]/g, ' ');
  const ids = rest.match(/#[\w-]+/g)?.length ?? 0;
  const classes = rest.match(/(\.[\w-]+|(?<!:):[\w-]+(\([^)]*\))?)/g)?.length ?? 0;
  rest = rest.replace(/(#|\.|::?)[\w-]+(\([^)]*\))?/g, ' ');
  const types = rest.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g)?.length ?? 0;
  return score + ids * 10000 + (classes + attributes) * 100 + types;
}

// Uzunluk ifadesini hesaplar: px, rem, em, %, calc(), min(), max(), clamp().
function evaluate(text: string, emBase: number, rootSize: number): { value: number; length: boolean } {
  const tokens = text.toLowerCase().match(/[a-z]+\(|\d*\.?\d+(px|rem|em|%)?|[-+*/(),]/g) ?? [];
  let position = 0;
  type Result = { value: number; length: boolean };

  function sum(): Result {
    let left = product();
    while (tokens[position] === '+' || tokens[position] === '-') {
      const operator = tokens[position++];
      const right = product();
      left = {
        value: operator === '+' ? left.value + right.value : left.value - right.value,
        length: left.length || right.length,
      };
    }
    return left;
  }

  function product(): Result {
    let left = unary();
    while (tokens[position] === '*' || tokens[position] === '/') {
      const operator = tokens[position++];
      const right = unary();
      left = {
        value: operator === '*' ? left.value * right.value : left.value / right.value,
        length: left.length || right.length,
      };
    }
    return left;
  }

  function unary(): Result {
    const token = tokens[position++] ?? '';
    if (token === '-' || token === '+') {
      const next = unary();
      return { value: token === '-' ? -next.value : next.value, length: next.length };
    }
    if (token === '(' || token.endsWith('(')) {
      const values = [sum()];
      while (tokens[position] === ',') {
        position++;
        values.push(sum());
      }
      position++;
      const numbers = values.map((item) => item.value);
      const length = values.some((item) => item.length);
      if (token === 'min(') return { value: Math.min(...numbers), length };
      if (token === 'max(') return { value: Math.max(...numbers), length };
      if (token === 'clamp(') {
        return { value: Math.max(numbers[0], Math.min(numbers[1], numbers[2])), length };
      }
      return values[0];
    }
    const number = parseFloat(token);
    if (token.endsWith('rem')) return { value: number * rootSize, length: true };
    if (token.endsWith('em')) return { value: number * emBase, length: true };
    if (token.endsWith('%')) return { value: (number / 100) * emBase, length: true };
    return { value: number, length: token.endsWith('px') };
  }

  return sum();
}

function parseColor(value: string): Rgba | null {
  const text = value.toLowerCase();
  const hex = /#([0-9a-f]{3,8})\b/.exec(text)?.[1];
  if (hex) {
    const full = hex.length < 6 ? [...hex].map((char) => char + char).join('') : hex;
    const channel = (start: number) => parseInt(full.slice(start, start + 2), 16);
    return [channel(0), channel(2), channel(4), full.length === 8 ? channel(6) / 255 : 1];
  }
  const rgb = /rgba?\(([^)]*)\)/.exec(text)?.[1];
  if (rgb) {
    const [r, g, b, a = 1] = rgb.split(/[\s,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  }
  if (/\bwhite\b/.test(text)) return [255, 255, 255, 1];
  if (/\bblack\b/.test(text)) return [0, 0, 0, 1];
  if (/\b(transparent|none|initial|unset)\b/.test(text)) return [0, 0, 0, 0];
  return null;
}

export function luminance([r, g, b]: Rgba): number {
  const [x, y, z] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

export function contrast(first: Rgba, second: Rgba): number {
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

export const rgb = ([r, g, b]: Rgba) => `rgb(${r}, ${g}, ${b})`;

// DOM'un o anki hali için hesaplayıcı döner; DOM değişince yeniden çağrılmalıdır.
export function computedStyles(width = 1024, medium: Medium = 'screen') {
  const css = [
    readFileSync('public/styles.css', 'utf8'),
    ...Array.from(document.querySelectorAll('style'), (style) => style.textContent ?? ''),
  ].join('\n');
  const rules = parseRules(css, width, medium);
  const cache = new Map<Element, Map<string, string>>();

  function cascaded(element: Element): Map<string, string> {
    const cached = cache.get(element);
    if (cached) return cached;
    const winners = new Map<string, { value: string; rank: number[] }>();
    const offer = (property: string, declaration: Declaration, score: number, order: number) => {
      const rank = [declaration.important ? 1 : 0, score, order];
      const current = winners.get(property);
      const difference = current ? rank.map((n, i) => n - current.rank[i]).find((n) => n !== 0) : 1;
      if (difference === undefined || difference > 0) {
        winners.set(property, { value: declaration.value, rank });
      }
    };
    rules.forEach((rule, order) => {
      if (/::|:(before|after)\b/.test(rule.selector)) return;
      let matches = false;
      try {
        matches = element.matches(rule.selector);
      } catch {
        return;
      }
      if (!matches) return;
      const score = specificity(rule.selector);
      for (const [property, declaration] of rule.declarations) {
        offer(property, declaration, score, order);
      }
    });
    const inline = new Map<string, Declaration>();
    for (const text of split(element.getAttribute('style') ?? '', ';')) addDeclaration(inline, text);
    for (const [property, declaration] of inline) offer(property, declaration, 1e9, 0);
    const result = new Map(Array.from(winners, ([property, winner]) => [property, winner.value]));
    cache.set(element, result);
    return result;
  }

  function substitute(element: Element, value: string): string {
    const start = value.indexOf('var(');
    if (start < 0) return value;
    let depth = 1;
    let end = start + 4;
    while (end < value.length && depth > 0) {
      if (value[end] === '(') depth++;
      if (value[end] === ')') depth--;
      end++;
    }
    const inside = value.slice(start + 4, end - 1);
    const comma = inside.indexOf(',');
    const name = (comma < 0 ? inside : inside.slice(0, comma)).trim();
    let found: string | undefined;
    for (let node: Element | null = element; node; node = node.parentElement) {
      const own = cascaded(node).get(name);
      if (own !== undefined) {
        found = substitute(node, own);
        break;
      }
    }
    const replacement = found ?? (comma < 0 ? '' : inside.slice(comma + 1).trim());
    return substitute(element, value.slice(0, start) + replacement + value.slice(end));
  }

  // Bildirilmemiş ya da `inherit` olan değer için undefined döner.
  function own(element: Element, property: string): string | undefined {
    const value = cascaded(element).get(property);
    if (value === undefined) return undefined;
    const resolved = substitute(element, value).trim();
    return /^(|inherit|unset)$/i.test(resolved) ? undefined : resolved;
  }

  const rootSize = (): number => {
    const value = own(document.documentElement, 'font-size');
    return value ? evaluate(value, 16, 16).value : 16;
  };

  function fontFamily(element: Element): string {
    const value = own(element, 'font-family');
    if (value) return value;
    if (element.matches('code, pre, kbd, samp')) return 'monospace';
    return element.parentElement ? fontFamily(element.parentElement) : 'serif';
  }

  function fontSize(element: Element): number {
    if (element === document.documentElement) return rootSize();
    const parent = element.parentElement ? fontSize(element.parentElement) : rootSize();
    const value = own(element, 'font-size');
    if (value) {
      return Math.round(evaluate(value, parent, rootSize()).value * 1000) / 1000;
    }
    // Tarayıcılar tek aralıklı yazıyı varsayılan olarak 13/16 oranında gösterir.
    const becomesMonospace =
      element.matches('code, pre, kbd, samp') &&
      fontFamily(element).trim() === 'monospace' &&
      element.parentElement !== null &&
      fontFamily(element.parentElement).trim() !== 'monospace';
    return becomesMonospace ? (parent * 13) / 16 : parent;
  }

  function inheritedLineHeight(element: Element): LineHeight {
    const value = own(element, 'line-height');
    if (!value) {
      return element.parentElement ? inheritedLineHeight(element.parentElement) : { factor: 1.2 };
    }
    if (value === 'normal') return { factor: 1.2 };
    const result = evaluate(value, fontSize(element), rootSize());
    return result.length ? { px: result.value } : { factor: result.value };
  }

  function lineHeight(element: Element): number {
    const value = inheritedLineHeight(element);
    const pixels = 'px' in value ? value.px : value.factor * fontSize(element);
    return Math.round(pixels * 1000) / 1000;
  }

  function background(element: Element): Rgba {
    const value = own(element, 'background-color');
    return (value && parseColor(value)) || [0, 0, 0, 0];
  }

  // Öğenin arkasında görünen zemin: saydam olmayan ilk zemin, yoksa beyaz tuval.
  function visibleBackground(element: Element): Rgba {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const color = background(node);
      if (color[3] > 0) return color;
    }
    return [255, 255, 255, 1];
  }

  function color(element: Element): Rgba {
    const value = own(element, 'color');
    const parsed = value ? parseColor(value) : null;
    if (parsed) return parsed;
    return element.parentElement ? color(element.parentElement) : [0, 0, 0, 1];
  }

  // Kenar çizgisinin rengi; bildirilmemişse ya da `currentcolor` ise yazı rengidir.
  function borderColor(element: Element, side: Side): Rgba {
    const value = own(element, `border-${side}-color`);
    return (value && parseColor(value)) || color(element);
  }

  // Yerleşim olmadan bilinebilen sabit genişlik; yüzdeler ve `auto` 0 sayılır.
  function fixedWidth(element: Element, property: 'width' | 'min-width'): number {
    const value = own(element, property);
    if (!value || /%|auto|content|vw/i.test(value)) return 0;
    return evaluate(value, fontSize(element), rootSize()).value;
  }

  // Bildirilen uzunluğun px değeri; bildirilmemiş ya da `auto` olan 0 sayılır.
  function length(element: Element, property: string): number {
    const value = own(element, property);
    if (!value) return 0;
    const result = evaluate(value, fontSize(element), rootSize()).value;
    return Number.isFinite(result) ? result : 0;
  }

  function displayed(element: Element): boolean {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (node.hasAttribute('hidden') || own(node, 'display') === 'none') return false;
      if (own(node, 'visibility') === 'hidden') return false;
    }
    return true;
  }

  return {
    fontFamily,
    fontSize,
    lineHeight,
    background,
    visibleBackground,
    color,
    borderColor,
    fixedWidth,
    length,
    displayed,
    // Öğeye bildirilen ham değer (var() çözülmüş); bildirilmemişse undefined.
    value: own,
    // Cascade'i kazanan bildirim olduğu gibi (`inherit` dahil); hiç bildirim yoksa undefined.
    declared: (element: Element, property: string) => cascaded(element).get(property),
  };
}
