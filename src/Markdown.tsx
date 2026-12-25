// Markdown'ı HTML string'i üretmeden doğrudan React öğelerine çevirir. Gövdedeki ham HTML hiçbir zaman
// yorumlanmaz, düz metin olarak görünür; link ve resim adreslerinde yalnızca güvenli scheme'ler kabul edilir.
import { Fragment, type ReactNode } from 'react';

// Çok derin iç içe yazım stack'i taşırmasın; sınırdan sonrası düz metin kalır.
const MAX_DEPTH = 12;

const SAFE_SCHEMES = ['http', 'https', 'mailto'];

function safeUrl(url: string): string | null {
  // Tarayıcı adresteki boşluk ve kontrol karakterlerini yok sayabilir; scheme onlarsız okunur.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f-\u009f]/g, ''));
  return !scheme || SAFE_SCHEMES.includes(scheme[1].toLowerCase()) ? url : null;
}

type InlineRule = [RegExp, (match: RegExpExecArray, depth: number) => ReactNode];

const URL_PART = String.raw`\(\s*((?:[^()\s]|\([^()\s]*\))*)(?:\s+"([^"]*)")?\s*\)`;

// Sıra önemlidir: aynı konumda ilk eşleşen kural uygulanır.
const inlineRules: InlineRule[] = [
  [/(?: {2,}|\\)\n/y, () => <br />],
  [/\\([!-\/:-@[-`{-~])/y,(match) => match[1]],
  [/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/y, (match) => <code>{match[2].trim()}</code>],
  [
    new RegExp(String.raw`!\[([^\[\]]*)\]` + URL_PART, 'y'),
    ([, alt, url, title]) => {
      const src = safeUrl(url);
      return src ? <img src={src} alt={alt} title={title} /> : alt;
    },
  ],
  [
    new RegExp(String.raw`\[((?:[^\[\]]|\[[^\[\]]*\])*)\]` + URL_PART, 'y'),
    ([, label, url, title], depth) => {
      const href = safeUrl(url);
      const children = renderInline(label, depth + 1);
      return href ? (
        <a href={href} title={title}>
          {children}
        </a>
      ) : (
        children
      );
    },
  ],
  [/<((?:https?:\/\/|mailto:)[^\s<>]+)>/iy, (match) => <a href={match[1]}>{match[1]}</a>],
  [
    /\*\*(?!\s)([\s\S]*?[^\s\\])\*\*(?!\*)/y,
    (match, depth) => <strong>{renderInline(match[1], depth + 1)}</strong>,
  ],
  [
    /(?<![\p{L}\p{N}])__(?!\s)([\s\S]*?[^\s\\])__(?![\p{L}\p{N}_])/uy,
    (match, depth) => <strong>{renderInline(match[1], depth + 1)}</strong>,
  ],
  [
    /\*(?![\s*])((?:\*\*[^*]+\*\*|[^*])+?)(?<![\s\\])\*(?!\*)/y,
    (match, depth) => <em>{renderInline(match[1], depth + 1)}</em>,
  ],
  [
    /(?<![\p{L}\p{N}_])_(?![\s_])([\s\S]*?[^\s\\])_(?![\p{L}\p{N}_])/uy,
    (match, depth) => <em>{renderInline(match[1], depth + 1)}</em>,
  ],
  [/~~(?!\s)([\s\S]*?\S)~~/y, (match, depth) => <del>{renderInline(match[1], depth + 1)}</del>],
];

function renderInline(text: string, depth: number): ReactNode[] {
  if (depth > MAX_DEPTH) return [text];
  const nodes: ReactNode[] = [];
  let plain = '';
  let index = 0;

  const flush = () => {
    if (plain) nodes.push(plain);
    plain = '';
  };

  scan: while (index < text.length) {
    for (const [pattern, render] of inlineRules) {
      pattern.lastIndex = index;
      const match = pattern.exec(text);
      if (!match) continue;
      // Kural iç içe çağrılarda lastIndex'i değiştirebilir; konum önce ilerletilir.
      index = pattern.lastIndex;
      flush();
      nodes.push(<Fragment key={nodes.length}>{render(match, depth)}</Fragment>);
      continue scan;
    }
    // Eşleşmeyen işaret dizisi bütün olarak metne eklenir.
    const run = /`+|\*+|_+|~+|[\s\S]/y;
    run.lastIndex = index;
    const chunk = run.exec(text)![0];
    plain += chunk;
    index += chunk.length;
  }
  flush();
  return nodes;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)(.*)$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const INDENTED = /^(?: {4}|\t)/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const ITEM = /^( {0,3})([-*+]|(\d{1,9})[.)])([ \t]+|$)(.*)$/;

const isBlank = (line: string) => line.trim() === '';
const indentOf = (line: string) => line.length - line.trimStart().length;

const startsBlock = (line: string) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

// `tight` liste maddelerinde paragraf <p> olmadan yazılır.
function renderBlocks(lines: string[], depth: number, tight = false): ReactNode[] {
  if (depth > MAX_DEPTH) return [lines.join('\n')];
  const blocks: ReactNode[] = [];
  let index = 0;
  const add = (node: ReactNode) => blocks.push(<Fragment key={blocks.length}>{node}</Fragment>);

  while (index < lines.length) {
    const line = lines[index];
    const fence = FENCE.exec(line);
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);

    if (isBlank(line)) {
      index += 1;
    } else if (fence) {
      const code: string[] = [];
      const closing = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
      index += 1;
      while (index < lines.length && !closing.test(lines[index])) code.push(lines[index++]);
      index += 1;
      add(
        <pre>
          <code>{code.join('\n')}</code>
        </pre>,
      );
    } else if (INDENTED.test(line)) {
      const code: string[] = [];
      while (index < lines.length && (INDENTED.test(lines[index]) || isBlank(lines[index]))) {
        code.push(lines[index++].replace(INDENTED, ''));
      }
      add(
        <pre>
          <code>{code.join('\n').trimEnd()}</code>
        </pre>,
      );
    } else if (heading) {
      const Tag = `h${heading[1].length}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      const text = heading[2].trim().replace(/(^|[ \t])#+$/, '');
      add(<Tag>{renderInline(text.trim(), depth)}</Tag>);
      index += 1;
    } else if (RULE.test(line)) {
      add(<hr />);
      index += 1;
    } else if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length && QUOTE.test(lines[index])) {
        quoted.push(lines[index++].replace(QUOTE, ''));
      }
      add(<blockquote>{renderBlocks(quoted, depth + 1)}</blockquote>);
    } else if (item) {
      const list = readList(lines, index);
      index = list.end;
      const children = list.items.map((content, position) => (
        <li key={position}>{renderBlocks(content, depth + 1, !list.loose)}</li>
      ));
      add(item[3] ? <ol start={Number(item[3])}>{children}</ol> : <ul>{children}</ul>);
    } else {
      const paragraph: string[] = [];
      let level = 0;
      while (index < lines.length && !isBlank(lines[index])) {
        const setext = paragraph.length > 0 && SETEXT.exec(lines[index]);
        if (setext) {
          level = setext[1][0] === '=' ? 1 : 2;
          index += 1;
          break;
        }
        if (paragraph.length > 0 && startsBlock(lines[index])) break;
        paragraph.push(lines[index++].trimStart());
      }
      const content = renderInline(paragraph.join('\n').trimEnd(), depth);
      if (level === 1) add(<h1>{content}</h1>);
      else if (level === 2) add(<h2>{content}</h2>);
      else add(tight ? content : <p>{content}</p>);
    }
  }
  return blocks;
}

function readList(lines: string[], start: number) {
  const first = ITEM.exec(lines[start])!;
  const base = first[1].length;
  const ordered = Boolean(first[3]);
  const sibling = (line: string) => {
    const match = ITEM.exec(line);
    return match && !RULE.test(line) && Boolean(match[3]) === ordered ? match : null;
  };
  const items: string[][] = [];
  let width = 0;
  let loose = false;
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    const current = items[items.length - 1];
    const match = indentOf(line) < base + 2 ? sibling(line) : null;

    if (match) {
      width = match[1].length + match[2].length + 1;
      items.push([match[5]]);
    } else if (isBlank(line)) {
      let next = index + 1;
      while (next < lines.length && isBlank(lines[next])) next += 1;
      const continues =
        next < lines.length && (indentOf(lines[next]) >= base + 2 || sibling(lines[next]));
      if (!continues) break;
      loose = true;
      current.push('');
    } else if (indentOf(line) >= base + 2) {
      current.push(line.slice(Math.min(indentOf(line), width)));
    } else if (!startsBlock(line) && !isBlank(current[current.length - 1])) {
      current.push(line);
    } else {
      break;
    }
    index += 1;
  }
  return { items, loose, end: index };
}

export function Markdown({ source }: { source: string }) {
  return <>{renderBlocks(source.split(/\r\n?|\n/), 0)}</>;
}
