import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import {
  deleteArticle,
  fetchArticle,
  fetchNextArticle,
  type ArticlePreview,
  fetchReadCount,
  reportRead,
  setCommentsClosed,
  setPinned,
  type Article,
  type ArticleLookup,
  type User,
} from './api';
import { avatarSrc } from './avatar';
import { Comments } from './Comments';
import { CopyLinkButton } from './CopyLinkButton';
import { FavoriteButton } from './FavoriteButton';
import { FollowButton } from './FollowButton';
import { formatDate, formatSchedule, readingMinutes } from './format';
import { Markdown } from './Markdown';
import { ReadLaterButton } from './ReadLaterButton';
import { ReadingLine } from './ReadingLine';
import { ReadingSettings } from './ReadingSettings';
import { readerId } from './readerId';
import { storedToken } from './session';
import { useReportProgress, useResume } from './useReadingProgress';

type Props = {
  slug: string;
  user: User | null;
  signedOut: boolean;
};

export function ArticlePage({ slug, user, signedOut }: Props) {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  // Sıradaki yazı bağlantısıyla gelindiyse ayrılınan makale; geçmiş kaydında saklanır.
  const { state } = useLocation();
  const previous: string | null = typeof state?.previous === 'string' ? state.previous : null;
  const [lookup, setLookup] = useState<ArticleLookup | { status: 'loading' }>({
    status: 'loading',
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [locking, setLocking] = useState(false);
  const [pinning, setPinning] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetchArticle(slug, storedToken()).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  // Okuması bildirilecek makale: yayımlanmış ve güncel adresiyle açılmış olan.
  const published =
    lookup.status === 'ok' && !lookup.article.draft && lookup.article.slug === slug
      ? lookup.article
      : null;
  const readSlug = published?.slug ?? null;

  useEffect(() => {
    if (readSlug !== null) reportRead(readSlug, storedToken(), readerId());
  }, [readSlug]);

<<<<<<< HEAD
  const savedProgress = published?.readingProgress ?? 0;
  useReportProgress(contentRef, user ? readSlug : null, savedProgress);
  const resume = useResume(contentRef, readSlug, savedProgress);
=======
  const [next, setNext] = useState<ArticlePreview | null>(null);

  useEffect(() => {
    if (readSlug === null) return;
    let active = true;
    fetchNextArticle(readSlug, previous, storedToken()).then((article) => {
      if (active) setNext(article);
    });
    return () => {
      active = false;
    };
  }, [readSlug, previous]);

  // Sıradaki yazı en üstten açılır. Geri dönüşte kaydırmaya karışılmaz.
  useLayoutEffect(() => {
    if (navigationType === 'PUSH' && previous !== null) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);
>>>>>>> origin/main

  // Okuyucu sayısı yalnızca yazar için istenir.
  const isAuthor = published !== null && user?.username === published.author.username;
  const [readCount, setReadCount] = useState<number | null>(null);

  useEffect(() => {
    const token = storedToken();
    if (!isAuthor || !token) return;
    let active = true;
    fetchReadCount(slug, token).then((count) => {
      if (active) setReadCount(count);
    });
    return () => {
      active = false;
    };
  }, [slug, isAuthor]);

  if (lookup.status === 'loading') return null;
  if (lookup.status !== 'ok') {
    return (
      <div className="article-page">
        <div className="container page">
          <p>{lookup.status === 'not-found' ? 'Makale bulunamadı' : lookup.message}</p>
        </div>
      </div>
    );
  }

  const { article } = lookup;
  // Eski `slug` ile açılan adres, geçmişe kayıt eklemeden güncel adresle değiştirilir.
  if (article.slug !== slug) {
    return (
      <Navigate to={`/article/${encodeURIComponent(article.slug)}`} state={state} replace />
    );
  }
  const { author } = article;
  const profilePath = `/profile/${encodeURIComponent(author.username)}`;

  // Takip ve favori istekleri aynı anda sürebilir: her biri güncel makaleyi değiştirir.
  function patchArticle(change: (current: Article) => Article) {
    setLookup((current) =>
      current.status === 'ok' ? { status: 'ok', article: change(current.article) } : current,
    );
  }

  async function remove(token: string) {
    setErrors([]);
    setDeleting(true);
    const result = await deleteArticle(token, slug);
    if (result.ok) {
      navigate('/');
    } else {
      setErrors(result.errors);
      setDeleting(false);
    }
  }

  async function lockComments(token: string, closed: boolean) {
    setErrors([]);
    setLocking(true);
    const result = await setCommentsClosed(token, slug, closed);
    if (result.ok) {
      const { commentsClosed } = result.article;
      patchArticle((current) => ({ ...current, commentsClosed }));
    } else {
      setErrors(result.errors);
    }
    setLocking(false);
  }

  async function pin(token: string, pinned: boolean) {
    setErrors([]);
    setPinning(true);
    const result = await setPinned(token, slug, pinned);
    if (result.ok) {
      patchArticle((current) => ({ ...current, pinned: result.article.pinned }));
    } else {
      setErrors(result.errors);
    }
    setPinning(false);
  }

  return (
    <div className="article-page">
      <ReadingLine contentRef={contentRef} />
      <div className="banner" style={{ position: 'relative' }}>
        <div className="container">
          {/* Akışın dışındadır: kaldırılınca okunan metin yerinden oynamaz. */}
          {resume && (
            <button
              className="btn btn-sm btn-primary"
              type="button"
              style={{ position: 'absolute', top: '0.1rem' }}
              onClick={resume}
            >
              Kaldığın yerden devam et
            </button>
          )}
          <h1>{article.title}</h1>
          {article.draft && <span className="tag-default tag-pill">Taslak</span>}
          {article.publishAt && <p>{formatSchedule(article.publishAt)}</p>}
          <div className="article-meta">
            <Link to={profilePath}>
              <img src={avatarSrc(author)} alt="" />
            </Link>
            <div className="info">
              <Link to={profilePath} className="author">
                {author.username}
              </Link>
              {/* Tema tarihi kendi satırına koyar; okuma süresi yanında dursun diye inline. */}
              <span className="date" style={{ display: 'inline' }}>
                {formatDate(article.createdAt)}
              </span>
              <span className="reading-time" style={{ marginLeft: '0.5rem', fontSize: '0.8rem' }}>
                {readingMinutes(article.body)} dk okuma
              </span>
              {isAuthor && readCount !== null && (
                <span className="read-count" style={{ marginLeft: '0.5rem', fontSize: '0.8rem' }}>
                  {readCount} okuyucu
                </span>
              )}
            </div>
            {(signedOut || (user && user.username !== author.username)) && (
              <>
                <FollowButton
                  author={author}
                  className=""
                  onChange={({ following }) =>
                    patchArticle((current) => ({
                      ...current,
                      author: { ...current.author, following },
                    }))
                  }
                  onErrors={setErrors}
                />{' '}
                {!article.draft && (
                  <>
                    <FavoriteButton
                      article={article}
                      className=""
                      withLabel
                      onChange={({ favorited, favoritesCount }) =>
                        patchArticle((current) => ({ ...current, favorited, favoritesCount }))
                      }
                      onErrors={setErrors}
                    />{' '}
                    <ReadLaterButton
                      article={article}
                      onChange={({ readLater }) =>
                        patchArticle((current) => ({ ...current, readLater }))
                      }
                      onErrors={setErrors}
                    />
                  </>
                )}
              </>
            )}
            {user?.username === author.username && (
              <>
                <Link
                  className="btn btn-sm btn-outline-secondary"
                  to={`/editor/${encodeURIComponent(article.slug)}`}
                >
                  Makaleyi Düzenle
                </Link>{' '}
                {!article.draft && (
                  <>
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      type="button"
                      disabled={pinning}
                      onClick={() => pin(storedToken() ?? user.token, !article.pinned)}
                    >
                      {article.pinned ? 'Sabitlemeyi Kaldır' : 'Makaleyi Sabitle'}
                    </button>{' '}
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      type="button"
                      disabled={locking}
                      onClick={() =>
                        lockComments(storedToken() ?? user.token, !article.commentsClosed)
                      }
                    >
                      {article.commentsClosed ? 'Yorumları Aç' : 'Yorumları Kapat'}
                    </button>{' '}
                  </>
                )}
                <button
                  className="btn btn-sm btn-outline-danger"
                  type="button"
                  disabled={deleting}
                  onClick={() => remove(storedToken() ?? user.token)}
                >
                  Makaleyi Sil
                </button>
              </>
            )}
            {!article.draft && (
              <>
                {' '}
                <CopyLinkButton key={article.slug} slug={article.slug} />
              </>
            )}
          </div>
        </div>
      </div>
      <div className="container page">
        {errors.length > 0 && (
          <ul className="error-messages">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        <ReadingSettings />
        <div className="row article-content" ref={contentRef}>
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
        {!article.draft && next && (
          <div className="next-article" style={{ overflowWrap: 'anywhere' }}>
            <hr />
            <h5>Sıradaki yazı</h5>
            <h3>
              <Link
                to={`/article/${encodeURIComponent(next.slug)}`}
                state={{ previous: article.slug }}
              >
                {next.title}
              </Link>
            </h3>
            <p>{next.description}</p>
            <Link to={`/profile/${encodeURIComponent(next.author.username)}`}>
              {next.author.username}
            </Link>
          </div>
        )}
        {!article.draft && (
          <>
            <hr />
            <Comments
              slug={slug}
              articleAuthor={author.username}
              closed={article.commentsClosed}
              user={user}
              signedOut={signedOut}
            />
          </>
        )}
      </div>
    </div>
  );
}
