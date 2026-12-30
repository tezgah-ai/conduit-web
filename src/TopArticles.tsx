// Profildeki `En Sevilen Yazıları` alanı: yazarın en çok favorilenen üç yazısı.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchArticles, type ArticlePreview } from './api';
import { ContentWarningLabel } from './ContentWarning';
import { storedToken } from './session';

const COUNT = 3;

// `key` yazara bağlıdır: başka profile geçince eski yazarın yazıları gösterilmez.
export function TopArticles({ username }: { username: string }) {
  const [articles, setArticles] = useState<ArticlePreview[]>([]);

  useEffect(() => {
    let active = true;
    fetchArticles(
      { author: username, sort: 'favorites', limit: COUNT, offset: 0 },
      storedToken(),
    ).then((result) => {
      // Üçten az yazısı olan yazarda ve istek alınamadığında alan çizilmez.
      if (active && result.status === 'ok' && result.articlesCount >= COUNT) {
        setArticles(result.articles);
      }
    });
    return () => {
      active = false;
    };
  }, [username]);

  if (articles.length === 0) return null;

  return (
    <section className="top-articles">
      <h2>En Sevilen Yazıları</h2>
      <ol>
        {articles.map(({ slug, title, favoritesCount, contentWarning }) => (
          <li key={slug}>
            <Link to={`/article/${encodeURIComponent(slug)}`}>{title}</Link>
            <span className="top-articles-count">{favoritesCount} favori</span>
            <ContentWarningLabel warning={contentWarning} />
          </li>
        ))}
      </ol>
    </section>
  );
}
