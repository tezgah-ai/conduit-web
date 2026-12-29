import type { ArticleSource } from './api';

type Props = {
  sources?: ArticleSource[];
  // Önizlemede link yeni sekmede açılır: yazılanlar kaybolmaz.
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
          return (
            <li key={index}>
              {source.name.trim()}
              {/* Önizlemedeki adres henüz doğrulanmamıştır: yalnızca web adresi link olur. */}
              <a
                href={/^https?:\/\//i.test(url) ? url : undefined}
                target={newTab ? '_blank' : undefined}
                rel="noopener noreferrer nofollow"
              >
                {url}
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
