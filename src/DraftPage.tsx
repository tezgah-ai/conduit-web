import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { fetchSharedArticle, type SharedArticleLookup } from './api';
import { avatarSrc } from './avatar';
import { formatDate, readingMinutes } from './format';
import { Markdown } from './Markdown';
import { NotFound } from './NotFound';

// Sayfa açıkken arama motorları için robots etiketi durur.
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

// Paylaşım linkiyle açılan salt okunur taslak. Görünümü makale sayfasının stillerindendir.
export function DraftPage({ token }: { token: string }) {
  const [lookup, setLookup] = useState<SharedArticleLookup | { status: 'loading' }>({
    status: 'loading',
  });
  useNoIndex();

  useEffect(() => {
    let active = true;
    fetchSharedArticle(token).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [token]);

  if (lookup.status === 'loading') return null;
  if (lookup.status === 'not-found') return <NotFound />;
  if (lookup.status === 'error') {
    return (
      <div className="container page">
        <p>{lookup.message}</p>
      </div>
    );
  }

  const { article } = lookup;
  // Yayımlanmış makalede link, geçmişe kayıt eklemeden yazının sayfasına götürür.
  if (!article.draft) {
    return <Navigate to={`/article/${encodeURIComponent(article.slug)}`} replace />;
  }
  const { author } = article;
  const profilePath = `/profile/${encodeURIComponent(author.username)}`;

  return (
    <div className="article-page">
      <div className="banner">
        <div className="container">
          <h1>{article.title}</h1>
          <p className="article-description">{article.description}</p>
          <span className="tag-default tag-pill">Taslak</span>
          <div className="article-meta">
            <Link to={profilePath}>
              <img src={avatarSrc(author)} alt="" />
            </Link>
            <div className="info">
              <Link to={profilePath} className="author">
                {author.username}
              </Link>
              <span className="date" style={{ display: 'inline' }}>
                {formatDate(article.createdAt)}
              </span>
              <span className="reading-time" style={{ marginLeft: '0.5rem', fontSize: '0.8rem' }}>
                {readingMinutes(article.body)} dk okuma
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="container page article-layout">
        <div className="article-main">
          <div className="row article-content">
            <div className="col-md-12">
              <Markdown source={article.body} />
            </div>
          </div>
          <ul className="tag-list">
            {article.tagList.map((tag) => (
              <li className="tag-default tag-pill tag-outline" key={tag}>
                {tag}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
