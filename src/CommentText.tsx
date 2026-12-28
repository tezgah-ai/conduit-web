// Yorum metni yalnızca link, kalın ve eğik yazımı tanır; kalan her şey yazıldığı gibi görünür.
// `zero` preset'inde bütün biçim kuralları kapalıdır, yalnızca gerekenler açılır. conduit-api küfür
// filtresi aynı kuralları uyguladığı için kural listesi değişirse orası da değişmelidir.
import MarkdownIt from 'markdown-it';
import { useMemo } from 'react';
import { isSafeUrl } from './Markdown';

const markdown = new MarkdownIt('zero', { html: false, linkify: true }).enable([
  'escape',
  'link',
  'emphasis',
  'linkify',
]);

// Yalnızca `http://` ve `https://` ile başlayan çıplak adresler link olur.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });
for (const schema of ['ftp:', '//', 'mailto:']) markdown.linkify.add(schema, null);

// Link metni adresin yazıldığı halidir; percent-encoding ve punycode çözülmez.
markdown.normalizeLinkText = (url) => url;

// Satır sonları korunmaz: ters eğik çizgiyle biten satır da `<br>` üretmez.
markdown.renderer.rules.hardbreak = () => '\n';

// Güvensiz adresli yazımda yalnızca link metni kalsın diye her adres ayrıştırılır, sonra ayıklanır.
markdown.validateLink = () => true;

markdown.core.ruler.push('safe_urls', (state) => {
  for (const block of state.tokens) {
    if (!block.children) continue;
    // Linkler iç içe olamaz: kapanış, son açılışın kararını izler.
    let safe = true;
    block.children = block.children.filter((token) => {
      if (token.type === 'link_open') safe = isSafeUrl(String(token.attrGet('href')));
      else if (token.type !== 'link_close') return true;
      return safe;
    });
  }
});

export function CommentText({ source }: { source: string }) {
  const html = useMemo(() => markdown.renderInline(source), [source]);
  return <p className="card-text" dangerouslySetInnerHTML={{ __html: html }} />;
}
