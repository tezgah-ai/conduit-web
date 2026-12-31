import type { ArticleSource } from './api';
import { isExternalLink } from './externalLink';
import { ExternalLinkMark } from './Icons';

type Props = {
  sources?: ArticleSource[];
  // Önizlemede sitenin linki de yeni sekmede açılır: yazılanlar kaybolmaz.
  newTab?: boolean;
};

// Metnin altındaki kaynak listesi; kaynak yoksa hiçbir şey göstermez.
export function SourceList({ sources = [], newTab = false }: Props) {
  if (sources.length === 0) return null;
  return (
    <section className="article-sources">
      <h4>Kaynaklar</h4>
      <ol>
        {sources.map((source, index) => {
          const url = source.url.trim();
          // Önizlemedeki adres henüz doğrulanmamıştır: yalnızca web adresi link olur.
          const href = /^https?:\/\//i.test(url) ? url : undefined;
          const external = href !== undefined && isExternalLink(href, window.location.href);
          return (
            <li key={index}>
              {source.name.trim()}
              <a
                href={href}
                target={newTab || external ? '_blank' : undefined}
                rel="noopener noreferrer nofollow"
              >
                {url}
                {external && <ExternalLinkMark />}
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
