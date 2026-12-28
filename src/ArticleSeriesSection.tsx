import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchArticleSeries, type ArticleSeries } from './api';
import { STATS_PATH } from './paths';
import { SeriesFollow } from './SeriesFollow';
import { storedToken } from './session';

type Props = {
  slug: string;
  own: boolean;
  // Takip butonu ziyaretçiye ve yazar olmayan kullanıcıya gösterilir.
  reader: boolean;
  signedOut: boolean;
  onErrors: (errors: string[]) => void;
};

// Seri bölümü sayfanın zorunlu parçası değildir: seri alınamazsa hiçbir şey çizilmez.
export function ArticleSeriesSection({ slug, own, reader, signedOut, onErrors }: Props) {
  const [loaded, setLoaded] = useState<{ slug: string; series: ArticleSeries | null } | null>(null);

  useEffect(() => {
    let active = true;
    fetchArticleSeries(slug, storedToken()).then((series) => {
      if (active) setLoaded({ slug, series });
    });
    return () => {
      active = false;
    };
  }, [slug]);

  // Önceki yazının listesi yeni yazıda gösterilmez.
  const series = loaded?.slug === slug ? loaded.series : null;
  if (!series) return null;
  const index = series.articles.findIndex((part) => part.slug === slug);
  if (index < 0) return null;

  return (
    <section className="article-series" aria-label="Seri">
      <p>
        <strong>{series.name}</strong>
      </p>
      <p>
        Serinin {index + 1}. yazısı (toplam {series.articles.length} yazı)
      </p>
      {reader && (
        <SeriesFollow key={slug} slug={slug} signedOut={signedOut} onErrors={onErrors} />
      )}
      <ol>
        {series.articles.map((part) => (
          <li key={part.slug}>
            {part.slug === slug ? (
              <span aria-current="page">{part.title}</span>
            ) : (
              <Link to={`/article/${encodeURIComponent(part.slug)}`}>{part.title}</Link>
            )}
          </li>
        ))}
      </ol>
      {own && (
        <p className="series-stats">
          <Link to={STATS_PATH}>İstatistikler</Link>
        </p>
      )}
    </section>
  );
}
