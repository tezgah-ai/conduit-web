import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { fetchSharedArticle, type SharedArticleLookup, type User } from './api';
import { avatarSrc } from './avatar';
import { ContentWarningGate, ContentWarningNote, useContentWarning } from './ContentWarning';
import { formatDate, readingMinutes } from './format';
import { Markdown } from './Markdown';
import { NotFound } from './NotFound';
import { SourceList } from './SourceList';
import { useNoIndex } from './useNoIndex';

// Paylaşım linkiyle açılan salt okunur taslak. Görünümü makale sayfasının stillerindendir.
type Props = { token: string; user: User | null; sessionLoading: boolean };

export function DraftPage({ token, user, sessionLoading }: Props) {
  const [lookup, setLookup] = useState<SharedArticleLookup | { status: 'loading' }>({
    status: 'loading',
  });
  useNoIndex();
  const warning = useContentWarning(lookup.status === 'ok' ? lookup.article : null);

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
  // Yazara sorulmaz; oturum yüklenirken yazar olup olmadığı beklenir.
  if (warning.needsConfirmation && user?.username !== author.username) {
    if (sessionLoading) return null;
    return (
      <ContentWarningGate
        title={article.title}
        author={author.username}
        warning={article.contentWarning!}
        onAccept={warning.accept}
      />
    );
  }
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
          <ContentWarningNote warning={article.contentWarning} />
          <div className="row article-content">
            <div className="col-md-12">
              <Markdown source={article.body} />
            </div>
          </div>
          <SourceList sources={article.sources} />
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
