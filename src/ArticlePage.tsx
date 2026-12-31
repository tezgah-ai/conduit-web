import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import {
  deleteArticle,
  articleShareLinkPath,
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
import { articleMarkdown } from './articleMarkdown';
import { AuthorMenu } from './AuthorMenu';
import { avatarSrc } from './avatar';
import { BackToTop } from './BackToTop';
import { useToolbarLayout } from './toolbarLayout';
import { Comments } from './Comments';
import {
  ContentWarningGate,
  ContentWarningLabel,
  ContentWarningNote,
  useContentWarning,
} from './ContentWarning';
import { CopyLinkButton } from './CopyLinkButton';
import { Cover } from './Cover';
import { CoversHidden } from './coversHidden';
import { coverStyle } from './coverStyle';
import { FavoriteButton } from './FavoriteButton';
import { FollowButton } from './FollowButton';
import { formatDate, formatSchedule, readingMinutes } from './format';
import { ImageZoom } from './ImageZoom';
import { Markdown } from './Markdown';
import { NotFound } from './NotFound';
import { PollSection } from './PollSection';
import { ReactionSection } from './ReactionSection';
import { articleUrl, draftUrl } from './paths';
import { AddToList } from './AddToList';
import { ArticleHighlights } from './ArticleHighlights';
import { ArticleNote } from './ArticleNote';
import { ArticleSeriesSection } from './ArticleSeriesSection';
import { ReadLaterButton } from './ReadLaterButton';
import { ReadingLine } from './ReadingLine';
import { ReadingSettings } from './ReadingSettings';
import { saveFile } from './saveFile';
import { RecommendArticle } from './RecommendArticle';
import { RemindArticle } from './RemindArticle';
import { ShareLinkSection } from './ShareLinkSection';
import { SourceList } from './SourceList';
import { SpeechControls } from './SpeechControls';
import { readerId } from './readerId';
import { storedToken } from './session';
import { TableOfContents } from './TableOfContents';
import { TypoSuggestionForm, TypoSuggestions } from './TypoSuggestions';
import { useReportProgress, useResume } from './useReadingProgress';
import { useCodeCopy } from './useCodeCopy';
import { useSectionLink } from './useSectionLink';
import { useSectionTarget } from './useSectionTarget';

type Props = {
  slug: string;
  user: User | null;
  signedOut: boolean;
  // Oturum henüz bilinmiyorsa true: yazar olup olmadığı belli değildir.
  sessionLoading: boolean;
};

type Popup = 'settings' | 'menu' | 'lists' | 'recommend' | 'remind';

export function ArticlePage({ slug, user, signedOut, sessionLoading }: Props) {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const hideCovers = useContext(CoversHidden);
  // Sıradaki yazı bağlantısıyla gelindiyse ayrılınan makale; geçmiş kaydında saklanır.
  const { state, hash } = useLocation();
  const previous: string | null = typeof state?.previous === 'string' ? state.previous : null;
  const [lookup, setLookup] = useState<ArticleLookup | { status: 'loading' }>({
    status: 'loading',
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [locking, setLocking] = useState(false);
  const [pinning, setPinning] = useState(false);
  // Okuma ayarları, liste, öneri ve hatırlatma panelleri ile yazar menüsünden en çok biri açıktır.
  const [popup, setPopup] = useState<Popup | null>(null);
  // Büyütülen gövde resmi.
  const [zoomed, setZoomed] = useState<HTMLImageElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  useToolbarLayout(toolbar);
  const errorList = useRef<HTMLUListElement>(null);
  // Menü, favori ya da okuma listesi işlemi başarısız olduysa hata listesi görünüm alanına getirilir.
  const revealErrors = useRef(false);

  useEffect(() => {
    if (!revealErrors.current || errors.length === 0) return;
    revealErrors.current = false;
    errorList.current?.scrollIntoView?.({ block: 'center' });
  }, [errors]);

  useEffect(() => {
    let active = true;
    fetchArticle(slug, storedToken()).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  const opened = lookup.status === 'ok' ? lookup.article : null;
  const warning = useContentWarning(opened);
  // Yazara sorulmaz; ötekiler onaylayana kadar yazı açılmış sayılmaz.
  const gated = warning.needsConfirmation && user?.username !== opened?.author.username;

  // Okuması bildirilecek makale: yayımlanmış, güncel adresiyle ve (uyarılıysa) onayla açılmış olan.
  const published =
    lookup.status === 'ok' && !gated && !lookup.article.draft && lookup.article.slug === slug
      ? lookup.article
      : null;
  const readSlug = published?.slug ?? null;

  useEffect(() => {
    if (readSlug !== null) reportRead(readSlug, storedToken(), readerId());
  }, [readSlug]);

  const savedProgress = published?.readingProgress ?? 0;
  useReportProgress(contentRef, user ? readSlug : null, savedProgress);
  const resume = useResume(contentRef, readSlug, savedProgress);
  useSectionTarget(contentRef, readSlug, hash);
  const sectionLink = useSectionLink(slug);
  const codeCopy = useCodeCopy();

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
  if (lookup.status === 'not-found') return <NotFound />;
  if (lookup.status === 'error') {
    return (
      <div className="article-page">
        <div className="container page load-error">
          <p>{lookup.message}</p>
        </div>
      </div>
    );
  }

  const { article } = lookup;
  // Eski `slug` ile açılan adres, geçmişe kayıt eklemeden güncel adresle değiştirilir.
  if (article.slug !== slug) {
    return (
      <Navigate
        to={{ pathname: `/article/${encodeURIComponent(article.slug)}`, hash }}
        state={state}
        replace
      />
    );
  }
  const { author } = article;
  if (gated) {
    // Oturum yüklenirken yazara uyarı ekranı bir an bile gösterilmez.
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
  const isOwner = user?.username === author.username;
  // Takip, favori ve okuma listesi ziyaretçiye ve yazar olmayan kullanıcıya gösterilir.
  const isReader = signedOut || (user !== null && !isOwner);

  // Takip ve favori istekleri aynı anda sürebilir: her biri güncel makaleyi değiştirir.
  function patchArticle(change: (current: Article) => Article) {
    setLookup((current) =>
      current.status === 'ok' ? { status: 'ok', article: change(current.article) } : current,
    );
  }

  // Kapatma isteği, o arada açılan öteki paneli kapatmaz.
  function togglePopup(name: Popup, open: boolean) {
    setPopup((current) => (open ? name : current === name ? null : current));
  }

  // Boş liste (istek başlarken temizleme) kaydırma isteği bırakmaz.
  function showActionErrors(messages: string[]) {
    revealErrors.current = messages.length > 0;
    setErrors(messages);
  }

  // Dosya yüklenmiş makaleden üretilir; yeni istek yapılmaz.
  function download() {
    const file = new Blob([articleMarkdown(article)], { type: 'text/markdown;charset=utf-8' });
    saveFile(file, `${article.slug}.md`);
  }

  async function remove(token: string) {
    setErrors([]);
    setDeleting(true);
    const result = await deleteArticle(token, slug);
    if (result.ok) {
      // Ana sayfa bu bilgiyle geri alma satırını gösterir.
      navigate('/', { state: { deletedSlug: slug } });
    } else {
      showActionErrors(result.errors);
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
      showActionErrors(result.errors);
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
      showActionErrors(result.errors);
    }
    setPinning(false);
  }

  return (
    <div className="article-page">
      <ReadingLine contentRef={contentRef} />
      <div
        className={hideCovers ? 'banner' : 'banner cover-banner'}
        style={hideCovers ? undefined : coverStyle(article.tagList[0])}
      >
        <div className="container" style={{ position: 'relative' }}>
          {/* Akışın dışındadır: kaldırılınca okunan metin yerinden oynamaz. */}
          {resume && (
            <button
              className="btn btn-sm btn-primary"
              type="button"
              style={{ position: 'absolute', top: '12px' }}
              onClick={resume}
            >
              Kaldığın yerden devam et
            </button>
          )}
          <h1 ref={titleRef}>{article.title}</h1>
          <p className="article-description">{article.description}</p>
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
            {isReader && (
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
              />
            )}
            {isOwner && (
              <Link
                className="btn btn-sm btn-outline-secondary"
                to={`/editor/${encodeURIComponent(article.slug)}`}
              >
                Makaleyi Düzenle
              </Link>
            )}
          </div>
        </div>
        {!hideCovers && <Cover title={article.title} tag={article.tagList[0]} />}
      </div>
      <div className="container page article-layout">
        <TableOfContents content={contentRef} body={article.body} />
        <div className="article-toolbar-column">
          <div ref={setToolbar} className="article-toolbar" role="toolbar" aria-label="İşlemler">
            {!article.draft && isReader && (
              <>
                <FavoriteButton
                  article={article}
                  className=""
                  withLabel
                  onChange={({ favorited, favoritesCount }) =>
                    patchArticle((current) => ({ ...current, favorited, favoritesCount }))
                  }
                  onErrors={showActionErrors}
                />
                <ReadLaterButton
                  article={article}
                  onChange={({ readLater }) =>
                    patchArticle((current) => ({ ...current, readLater }))
                  }
                  onErrors={showActionErrors}
                />
              </>
            )}
            {!article.draft && <CopyLinkButton key={article.slug} slug={article.slug} />}
            {!article.draft && (
              <AddToList
                slug={article.slug}
                open={popup === 'lists'}
                onOpenChange={(open) => togglePopup('lists', open)}
              />
            )}
            {!article.draft && user && (
              <RecommendArticle
                slug={article.slug}
                open={popup === 'recommend'}
                onOpenChange={(open) => togglePopup('recommend', open)}
              />
            )}
            {!article.draft && user && (
              <RemindArticle
                slug={article.slug}
                open={popup === 'remind'}
                onOpenChange={(open) => togglePopup('remind', open)}
              />
            )}
            <ReadingSettings
              open={popup === 'settings'}
              onOpenChange={(open) => togglePopup('settings', open)}
            />
            {user && isOwner && (
              <AuthorMenu
                open={popup === 'menu'}
                onOpenChange={(open) => togglePopup('menu', open)}
                draft={article.draft}
                pinned={article.pinned}
                commentsClosed={article.commentsClosed}
                pinning={pinning}
                locking={locking}
                deleting={deleting}
                onPin={() => pin(storedToken() ?? user.token, !article.pinned)}
                onLockComments={() =>
                  lockComments(storedToken() ?? user.token, !article.commentsClosed)
                }
                onVersions={() => navigate(`/article/${encodeURIComponent(article.slug)}/versions`)}
                onDelete={() => remove(storedToken() ?? user.token)}
              />
            )}
            {/* Dar ekranda çubuğun sağ ucundadır: son öğe kalmalıdır. */}
            <BackToTop titleRef={titleRef} />
          </div>
        </div>
        <div className="article-main">
          {errors.length > 0 && (
            <ul className="error-messages" ref={errorList}>
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
          {!article.draft && article.series && (
            <ArticleSeriesSection
              slug={article.slug}
              own={isOwner}
              reader={isReader}
              signedOut={signedOut}
              onErrors={setErrors}
            />
          )}
          {article.draft && user && isOwner && (
            <ShareLinkSection
              key={article.slug}
              path={articleShareLinkPath(article.slug)}
              linkUrl={draftUrl}
              sessionToken={user.token}
              onErrors={setErrors}
            />
          )}
          <ContentWarningNote warning={article.contentWarning} />
          <SpeechControls title={article.title} content={contentRef} />
          <div className="row article-content" ref={contentRef}>
            <div className="col-md-12">
              <Markdown
                source={article.body}
                onZoom={setZoomed}
                onSection={article.draft ? undefined : sectionLink.copy}
                onCopyCode={codeCopy.copy}
              />
            </div>
          </div>
          {sectionLink.feedback}
          {codeCopy.feedback}
          {/* Yalnızca kâğıtta görünür. */}
          <p className="article-address">{articleUrl(article.slug)}</p>
          <SourceList sources={article.sources} />
          <PollSection
            key={`poll-${article.slug}`}
            slug={article.slug}
            draft={article.draft}
            own={isOwner}
            user={user}
            signedOut={signedOut}
          />
          {!article.draft && (
            <ReactionSection
              key={`reactions-${article.slug}`}
              slug={article.slug}
              own={isOwner}
              user={user}
              signedOut={signedOut}
            />
          )}
          <ul className="tag-list">
            {article.tagList.map((tag) => (
              <li className="tag-default tag-pill tag-outline" key={tag}>
                {tag}
              </li>
            ))}
          </ul>
          {/* Sarmalayıcı butonu etiketlerin altına, ayrı satıra koyar; yazdırmada gizlenir. */}
          <div>
            <button className="btn btn-sm btn-outline-secondary" type="button" onClick={download}>
              İndir
            </button>
          </div>
          {!article.draft && user && (
            <ArticleHighlights
              key={`highlights-${user.username}`}
              content={contentRef}
              body={article.body}
              slug={article.slug}
              sessionToken={user.token}
            />
          )}
          {!article.draft &&
            user &&
            (isOwner ? (
              <TypoSuggestions key={article.slug} slug={article.slug} user={user} />
            ) : (
              <TypoSuggestionForm key={article.slug} slug={article.slug} user={user} />
            ))}
          {!article.draft && user && (
            <ArticleNote key={user.username} slug={article.slug} sessionToken={user.token} />
          )}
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
              <ContentWarningLabel warning={next.contentWarning} />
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
      {zoomed && <ImageZoom image={zoomed} onClose={() => setZoomed(null)} />}
    </div>
  );
}
