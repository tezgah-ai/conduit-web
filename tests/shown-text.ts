// Bir öğenin verilen genişlikte gösterilen metni. jsdom public/styles.css'i uygulamadığı için
// `textContent` gizli metni de sayar; burada stille ya da `hidden` ile gizlenen metin atlanır.
import { styleOf } from './styles-cascade';

// jsdom'un varsayılan pencere genişliği.
export const DESKTOP = 1024;

function generated(element: Element, width: number, pseudo: 'before' | 'after') {
  if (styleOf(element, 'display', { width, pseudo }) === 'none') return '';
  const content = styleOf(element, 'content', { width, pseudo }) ?? '';
  // Yalnızca yazı içeren metinler; simge karakterleri sayılmaz.
  return /^(["'])([^\\]*\p{L}[^\\]*)\1$/u.exec(content)?.[2] ?? '';
}

function collect(element: Element, width: number): string {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') return '';
  if (element.tagName.toLowerCase() === 'svg') return '';
  if (styleOf(element, 'display', { width }) === 'none') return '';
  const visible = styleOf(element, 'visibility', { width }) !== 'hidden';
  const children = Array.from(element.childNodes, (node) => {
    if (node instanceof Element) return collect(node, width);
    return visible && node.nodeType === Node.TEXT_NODE ? node.textContent : '';
  }).join('');
  return generated(element, width, 'before') + children + generated(element, width, 'after');
}

export const shownText = (element: Element, width: number = DESKTOP) =>
  collect(element, width).replace(/\s+/g, ' ').trim();
