// Markdown'ı markdown-it ile HTML'e çevirir. `html: false` olduğu için gövdedeki ham HTML hiçbir zaman
// yorumlanmaz, düz metin olarak görünür; link ve resim adreslerinde yalnızca güvenli scheme'ler kabul edilir.
import MarkdownIt from 'markdown-it';
import { useMemo } from 'react';

const SAFE_SCHEMES = ['http', 'https', 'mailto'];

export function isSafeUrl(url: string): boolean {
  // Tarayıcı adresteki boşluk ve kontrol karakterlerini yok sayabilir; scheme onlarsız okunur.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f-\u009f]/g, ''));
  return !scheme || SAFE_SCHEMES.includes(scheme[1].toLowerCase());
}

const markdown = new MarkdownIt({ html: false, linkify: false });

// markdown-it güvensiz adresli yazımı olduğu gibi metin bırakır. Yalnızca etiketin ya da alt metninin
// görünmesi için her adres ayrıştırılır, güvensiz olanlar aşağıdaki kuralda ayıklanır.
markdown.validateLink = () => true;

// Gövdedeki bütün tablolarda toplam hücre sınırı. markdown-it'in kendi sınırı tablo başınadır;
// çok büyük tablo yazımı tarayıcıyı kilitleyebilir. Sınırı aşan yazım düz metin olarak gösterilir.
const MAX_TABLE_CELLS = 20_000;

// Sınır dolduktan sonra tablo token'ı hiç üretilmez; yoksa bellek ve süre tablo sayısıyla büyür.
// `zero` preset'inde tablo açılınca ilk block kuralı markdown-it'in tablo kuralıdır.
const [tableRule] = new MarkdownIt('zero').enable('table').block.ruler.getRules('');

markdown.block.ruler.at(
  'table',
  (state, startLine, endLine, silent) => {
    const used: number = state.env.tableCells ?? 0;
    if (used >= MAX_TABLE_CELLS) return false;
    const first = state.tokens.length;
    const matched = tableRule(state, startLine, endLine, silent);
    if (matched && !silent) {
      const cells = state.tokens.slice(first).filter((token) => token.type === 'inline');
      state.env.tableCells = used + cells.length;
    }
    return matched;
  },
  { alt: ['paragraph', 'reference'] },
);

// Sınırı aşan tek tablonun fazla satırları gösterilmez, düz metne çevrilir.
markdown.core.ruler.before('inline', 'limit_table_cells', (state) => {
  let shown = 0;
  let tableStart = 0;
  let hidden: string[] = [];
  const tokens: typeof state.tokens = [];
  for (let index = 0; index < state.tokens.length; index++) {
    const token = state.tokens[index];
    if (token.type === 'table_open') tableStart = tokens.length;
    if (token.type === 'tr_open') {
      let end = index;
      while (state.tokens[end].type !== 'tr_close') end++;
      const row = state.tokens.slice(index, end + 1);
      const cells = row.filter((item) => item.type === 'inline').map((item) => item.content);
      index = end;
      if (hidden.length === 0 && shown + cells.length <= MAX_TABLE_CELLS) {
        shown += cells.length;
        tokens.push(...row);
      } else {
        while (cells.length > 0 && !cells[cells.length - 1]) cells.pop();
        hidden.push(`| ${cells.join(' | ')} |`);
      }
      continue;
    }
    tokens.push(token);
    if (token.type === 'table_close' && hidden.length > 0) {
      // Başlık satırı bile sığmadıysa boş tablo bırakılmaz.
      if (!tokens.slice(tableStart).some((item) => item.type === 'tr_open')) {
        tokens.length = tableStart;
      }
      const rest = new state.Token('code_block', 'code', 0);
      rest.content = `${hidden.join('\n')}\n`;
      rest.block = true;
      tokens.push(rest);
      hidden = [];
    }
  }
  state.tokens = tokens;
});

markdown.core.ruler.push('safe_urls', (state) => {
  for (const block of state.tokens) {
    if (!block.children) continue;
    // Açık linklerin güvenli olup olmadığı; kapanış etiketi açılışıyla birlikte atılır.
    const links: boolean[] = [];
    block.children = block.children.flatMap((token) => {
      if (token.type === 'link_open') {
        const safe = isSafeUrl(String(token.attrGet('href')));
        links.push(safe);
        return safe ? [token] : [];
      }
      if (token.type === 'link_close') return links.pop() ? [token] : [];
      if (token.type === 'image' && !isSafeUrl(String(token.attrGet('src')))) {
        const alt = new state.Token('text', '', 0);
        alt.content = state.md.renderer.renderInlineAsText(
          token.children ?? [],
          state.md.options,
          state.env,
        );
        return [alt];
      }
      return [token];
    });
  }
});

// Geniş tablo sayfayı değil, kendi alanını yana kaydırır.
markdown.renderer.rules.table_open = () => '<div class="table-scroll">\n<table>\n';
markdown.renderer.rules.table_close = () => '</table>\n</div>\n';

markdown.renderer.rules.s_open =() => '<del>';
markdown.renderer.rules.s_close = () => '</del>';

export function Markdown({ source }: { source: string }) {
  const html = useMemo(() => markdown.render(source), [source]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
