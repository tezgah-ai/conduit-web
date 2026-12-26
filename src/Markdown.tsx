// Markdown'ı markdown-it ile HTML'e çevirir. `html: false` olduğu için gövdedeki ham HTML hiçbir zaman
// yorumlanmaz, düz metin olarak görünür; link ve resim adreslerinde yalnızca güvenli scheme'ler kabul edilir.
import MarkdownIt from 'markdown-it';
import { useMemo } from 'react';

const SAFE_SCHEMES = ['http', 'https', 'mailto'];

function isSafeUrl(url: string): boolean {
  // Tarayıcı adresteki boşluk ve kontrol karakterlerini yok sayabilir; scheme onlarsız okunur.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f-\u009f]/g, ''));
  return !scheme || SAFE_SCHEMES.includes(scheme[1].toLowerCase());
}

const markdown = new MarkdownIt({ html: false, linkify: false }).disable('table');

// markdown-it güvensiz adresli yazımı olduğu gibi metin bırakır. Yalnızca etiketin ya da alt metninin
// görünmesi için her adres ayrıştırılır, güvensiz olanlar aşağıdaki kuralda ayıklanır.
markdown.validateLink = () => true;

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

markdown.renderer.rules.s_open = () => '<del>';
markdown.renderer.rules.s_close = () => '</del>';

export function Markdown({ source }: { source: string }) {
  const html = useMemo(() => markdown.render(source), [source]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
