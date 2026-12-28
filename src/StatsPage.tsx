import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchArticleStats, type ArticleStatsResult } from './api';
import { storedToken } from './session';

export function StatsPage() {
  const [result, setResult] = useState<ArticleStatsResult | null>(null);

  useEffect(() => {
    let active = true;
    fetchArticleStats(storedToken()).then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="stats-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>İstatistikler</h1>
            {result?.status === 'error' && <p>{result.message}</p>}
            {result?.status === 'ok' &&
              (result.articles.length === 0 ? (
                <p>Henüz yayımlanmış yazın yok.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Yazı</th>
                      <th scope="col">Okunma</th>
                      <th scope="col">Beğeni</th>
                      <th scope="col">Yorum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.articles.map((article) => (
                      <tr key={article.slug}>
                        <td>
                          <Link to={`/article/${encodeURIComponent(article.slug)}`}>
                            {article.title}
                          </Link>
                          {typeof article.seriesFollowersCount === 'number' && (
                            <div className="series-followers">
                              {`Seri takipçisi: ${article.seriesFollowersCount}`}
                            </div>
                          )}
                        </td>
                        <td>{article.readCount}</td>
                        <td>{article.favoritesCount}</td>
                        <td>{article.commentsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
