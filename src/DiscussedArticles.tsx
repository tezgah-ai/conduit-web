// Ana sayfa kenar çubuğundaki `Bu Hafta Konuşulanlar` alanı: son yedi günde en çok yorum alanlar.
import { Link } from 'react-router';
import type { DiscussedArticle } from './api';
import { ContentWarningLabel } from './ContentWarning';

export function DiscussedArticles({ articles }: { articles: DiscussedArticle[] }) {
  if (articles.length === 0) return null;

  return (
    <section className="discussed-articles">
      <h2>Bu Hafta Konuşulanlar</h2>
      <ol>
        {articles.map(({ slug, title, commentsCount, contentWarning }) => (
          <li key={slug}>
            <Link to={`/article/${encodeURIComponent(slug)}`}>{title}</Link>
            <span className="discussed-articles-count">{commentsCount} yorum</span>
            <ContentWarningLabel warning={contentWarning} />
          </li>
        ))}
      </ol>
    </section>
  );
}
