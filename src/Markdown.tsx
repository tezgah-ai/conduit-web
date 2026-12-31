// Markdown'ı markdown-it ile HTML'e çevirir. `html: false` olduğu için gövdedeki ham HTML hiçbir zaman
// yorumlanmaz, düz metin olarak görünür; link ve resim adreslerinde yalnızca güvenli scheme'ler kabul edilir.
import MarkdownIt from 'markdown-it';
import { useMemo, type KeyboardEvent, type SyntheticEvent } from 'react';
import { EXTERNAL_PATH, isExternalLink, NEW_TAB_LABEL } from './externalLink';
import { LINK_PATH } from './Icons';
import { sectionNames } from './sectionNames';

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

// Büyütülebilen resim: link içinde olmayan her resim klavyeyle de açılan bir düğmeye sarılır; resim
// erişilebilirlik ağacında resim olarak kalır. Güvensiz linkler yukarıda ayıklandığı için içlerindeki
// resimler de düğme olur.
markdown.core.ruler.push('zoomable_images', (state) => {
  if (!state.env.zoomable) return;
  for (const block of state.tokens) {
    let links = 0;
    for (const token of block.children ?? []) {
      if (token.type === 'link_open') links++;
      if (token.type === 'link_close') links--;
      if (token.type !== 'image' || links > 0) continue;
      const alt = state.md.renderer.renderInlineAsText(
        token.children ?? [],
        state.md.options,
        state.env,
      );
      token.meta = { zoomLabel: alt ? `Resmi büyüt: ${alt}` : 'Resmi büyüt' };
    }
  }
});

// `##` başlıklarına bölüm linki düğmesi eklenir. Düğme başlığın dışındadır: başlığın metni ve adı
// değişmez.
markdown.core.ruler.push('section_links', (state) => {
  if (!state.env.sections) return;
  const headings = state.tokens.flatMap((token, index) => {
    if (token.type !== 'heading_open' || token.tag !== 'h2') return [];
    // Ekrandaki `textContent` ile aynı metin: resimlerin yazısı yoktur.
    const title = (state.tokens[index + 1].children ?? [])
      .map((child) => {
        if (child.type === 'softbreak' || child.type === 'hardbreak') return '\n';
        return child.type === 'image' ? '' : child.content;
      })
      .join('');
    return [{ open: token, close: state.tokens[index + 2], title }];
  });
  const names = sectionNames(headings.map((heading) => heading.title));
  headings.forEach(({ open, close, title }, index) => {
    open.meta = { section: true };
    close.meta = { name: names[index], label: `${title} bölümünün linkini kopyala` };
  });
});

const LINK_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${LINK_PATH}"/></svg>`;

markdown.renderer.rules.heading_open = (tokens, index, options, _env, self) => {
  const heading = self.renderToken(tokens, index, options);
  return tokens[index].meta?.section ? `<div class="section-heading">${heading}` : heading;
};

markdown.renderer.rules.heading_close = (tokens, index, options, _env, self) => {
  const heading = self.renderToken(tokens, index, options);
  const section: { name: string; label: string } | null = tokens[index].meta;
  if (!section) return heading;
  const label = markdown.utils.escapeHtml(section.label);
  return `${heading}<button type="button" class="section-link" data-section="${section.name}" aria-label="${label}" title="Bölümün linkini kopyala">${LINK_ICON}</button></div>\n`;
};

// Dış link işareti yazı içermez: linkin ve başlığın `textContent` değeri değişmez.
const EXTERNAL_MARK = `<span class="external-link-mark" role="img" aria-label="${NEW_TAB_LABEL}"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${EXTERNAL_PATH}"/></svg></span>`;

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const external = isExternalLink(String(tokens[index].attrGet('href')), window.location.href);
  // Kapanış kuralı açılışın kararını buradan okur.
  (env.externalLinks ??= []).push(external);
  if (env.newTab || external) {
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener');
  }
  return self.renderToken(tokens, index, options);
};

markdown.renderer.rules.link_close = (tokens, index, options, env, self) => {
  const mark = env.externalLinks.pop() ? EXTERNAL_MARK : '';
  return mark + self.renderToken(tokens, index, options);
};

const imageRule = markdown.renderer.rules.image!;
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  const image = imageRule(tokens, index, options, env, self);
  const label: string | undefined = tokens[index].meta?.zoomLabel;
  if (!label) return image;
  const name = markdown.utils.escapeHtml(label);
  return `<span class="zoomable-image" role="button" tabindex="0" aria-label="${name}">${image}</span>`;
};

// Geniş tablo sayfayı değil, kendi alanını yana kaydırır.
markdown.renderer.rules.table_open = () => '<div class="table-scroll">\n<table>\n';
markdown.renderer.rules.table_close = () => '</table>\n</div>\n';

// Boş olmayan kod bloğuna `Kopyala` düğmesi eklenir. Düğme `pre` dışındadır: kodla birlikte kaymaz.
// Yazısı saklanan cümlelere girmez.
for (const type of ['fence', 'code_block']) {
  const rule = markdown.renderer.rules[type]!;
  markdown.renderer.rules[type] = (tokens, index, options, env, self) => {
    const block = rule(tokens, index, options, env, self);
    if (!env.copyCode || !tokens[index].content.trim()) return block;
    return `<div class="code-block"><button type="button" class="code-copy" data-no-highlight>Kopyala</button>${block}</div>\n`;
  };
}

markdown.renderer.rules.s_open =() => '<del>';
markdown.renderer.rules.s_close = () => '</del>';

type Props = {
  source: string;
  // Verilirse link dışındaki resimler düğme olur ve seçilen resim bildirilir.
  onZoom?: (image: HTMLImageElement) => void;
  // Sitenin linkleri de yeni sekmede açılır; dış linkler her zaman yeni sekmede açılır.
  newTab?: boolean;
  // Verilirse `##` başlıklarının yanında düğme olur ve seçilen bölümün adı bildirilir.
  onSection?: (name: string) => void;
  // Verilirse kod bloklarında `Kopyala` düğmesi olur ve basılan düğme bildirilir.
  onCopyCode?: (button: HTMLElement) => void;
};

export function Markdown({ source, onZoom, newTab = false, onSection, onCopyCode }: Props) {
  const zoomable = onZoom !== undefined;
  const sections = onSection !== undefined;
  const copyCode = onCopyCode !== undefined;
  // Nesne de saklanır: her çizimde yenisi verilirse React gövdeyi baştan yazabilir ve
  // pencere kapanınca odağın döneceği resim kaybolur.
  const html = useMemo(
    () => ({ __html: markdown.render(source, { zoomable, newTab, sections, copyCode }) }),
    [source, zoomable, newTab, sections, copyCode],
  );

  function zoom(event: SyntheticEvent) {
    const image = (event.target as Element).closest('.zoomable-image')?.querySelector('img');
    if (image) onZoom?.(image);
  }

  function click(event: SyntheticEvent) {
    const button = (event.target as Element).closest<HTMLElement>('.section-link, .code-copy');
    if (!button) zoom(event);
    else if (button.matches('.code-copy')) onCopyCode?.(button);
    else onSection?.(button.dataset.section!);
  }

  // Yerel düğme gibi: `Enter` basınca, boşluk bırakınca açar; boşluk sayfayı kaydırmaz.
  function keyDown(event: KeyboardEvent) {
    if (!(event.target as Element).matches('.zoomable-image')) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.key === 'Enter' && !event.repeat) zoom(event);
  }

  function keyUp(event: KeyboardEvent) {
    if (event.key === ' ') zoom(event);
  }

  return (
    <div
      onClick={zoomable || sections || copyCode ? click : undefined}
      onKeyDown={zoomable ? keyDown : undefined}
      onKeyUp={zoomable ? keyUp : undefined}
      dangerouslySetInnerHTML={html}
    />
  );
}
