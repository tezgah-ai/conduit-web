import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  fetchArticles,
  fetchDrafts,
  fetchFeed,
  fetchReadLater,
  fetchTags,
  type ArticleList,
  type ArticlePreview,
  type PopularTag,
} from './api';
import { prefetchArticlePage } from './articlePageLoader';
import { avatarSrc } from './avatar';
import { FavoriteButton } from './FavoriteButton';
import { formatDate, formatSchedule } from './format';
import { SEARCH_MAX_LENGTH, SearchBox } from './SearchBox';
import { storedToken, type Session } from './session';
import { UndoDelete } from './UndoDelete';

export const PAGE_SIZE = 20;
const HOME_PAGE_SIZE = 50;
const FOLLOWING_PATH = '/?feed=following';
const POPULAR_PATH = '/?feed=popular';

// Pozitif tam sayı olmayan her değer ilk sayfadır.
export function readPage(value: string | null): number {
  const page = value !== null && /^\d+$/.test(value) ? Number(value) : 1;
  return page > 0 ? page : 1;
}

const tagPath = (tag: string) => `/tag/${encodeURIComponent(tag)}`;

type CardProps = {
  article: ArticlePreview;
  onFavorite: (article: ArticlePreview) => void;
  // Yalnızca sabit makalenin öne alındığı listede true.
  showPinned?: boolean;
  // Yalnızca okuma listesinde true.
  showProgress?: boolean;
  // true ise yazar satırı başlık ve açıklamanın altındadır.
  authorBelow?: boolean;
};

function ArticleCard({ article, onFavorite, showPinned, showProgress, authorBelow }: CardProps) {
  const [errors, setErrors] = useState<string[]>([]);
  const { author } = article;
  const profilePath = `/profile/${encodeURIComponent(author.username)}`;

  const meta = (
    <div className="article-meta">
      <Link to={profilePath}>
        <img src={avatarSrc(author)} alt="" />
      </Link>
      <div className="info">
        <Link to={profilePath} className="author">
          {author.username}
        </Link>
        <span className="date">{formatDate(article.createdAt)}</span>
        {article.publishAt && <span className="date">{formatSchedule(article.publishAt)}</span>}
      </div>
      {!article.draft && (
        <FavoriteButton
          article={article}
          className="pull-xs-right"
          onChange={onFavorite}
          onErrors={setErrors}
        />
      )}
    </div>
  );

  return (
    <div className="article-preview">
      {!authorBelow && meta}
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {showPinned && article.pinned && <span className="tag-default tag-pill">Sabitlendi</span>}
      <Link to={`/article/${encodeURIComponent(article.slug)}`} className="preview-link">
        <h1>{article.title}</h1>
        <p>{article.description}</p>
        <span>Devamını oku...</span>
        <ul className="tag-list">
          {article.tagList.map((tag) => (
            <li className="tag-default tag-pill tag-outline" key={tag}>
              {tag}
            </li>
          ))}
        </ul>
      </Link>
      {authorBelow && meta}
      {showProgress && article.readingProgress > 0 && (
        <span className="reading-progress">
          {article.readingProgress >= 100 ? 'Okundu' : `%${article.readingProgress} okundu`}
        </span>
      )}
    </div>
  );
}

type PaginationProps = { path: string; page: number; count: number; pageSize?: number };

export function Pagination({ path, page, count, pageSize = PAGE_SIZE }: PaginationProps) {
  const pages = Math.ceil(count / pageSize);
  if (pages <= 1) return null;
  const separator = path.includes('?') ? '&' : '?';

  return (
    <ul className="pagination">
      {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
        <li className={number === page ? 'page-item active' : 'page-item'} key={number}>
          <Link className="page-link" to={number === 1 ? path : `${path}${separator}page=${number}`}>
            {number}
          </Link>
        </li>
      ))}
    </ul>
  );
}

type FeedProps = {
  path: string;
  page: number;
  pageSize?: number;
  sort?: 'favorites';
  tag?: string;
  author?: string;
  favorited?: string;
  q?: string;
  // true ise süzgeçler yerine oturumlu kullanıcının kişisel akışı alınır.
  following?: boolean;
  // true ise oturumlu kullanıcının taslakları alınır.
  drafts?: boolean;
  // true ise oturumlu kullanıcının okuma listesi alınır.
  readLater?: boolean;
  emptyMessage?: string;
  // true ise `author` listesinde sabit makale üstte gelir ve işaretlenir.
  pinnedFirst?: boolean;
  // Liste isteği sonuçlanıp ekrana yansıdıktan sonra çağrılır.
  onSettled?: () => void;
  // true ise kartlarda yazar satırı başlığın altındadır.
  authorBelow?: boolean;
};

// `key` süzgece ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
export function Feed({
  path,
  page,
  pageSize = PAGE_SIZE,
  sort,
  tag,
  author,
  favorited,
  q,
  following,
  drafts,
  readLater,
  emptyMessage = 'Henüz makale yok.',
  pinnedFirst,
  onSettled,
  authorBelow,
}: FeedProps) {
  const [list, setList] = useState<ArticleList | { status: 'loading' }>({ status: 'loading' });

  // Cevap yalnızca favori alanları için kullanılır; kartın öteki verisi değişmez.
  function applyFavorite({ slug, favorited, favoritesCount }: ArticlePreview) {
    setList((current) =>
      current.status !== 'ok'
        ? current
        : {
            ...current,
            articles: current.articles.map((article) =>
              article.slug === slug ? { ...article, favorited, favoritesCount } : article,
            ),
          },
    );
  }

  useEffect(() => {
    let active = true;
    const range = { limit: pageSize, offset: (page - 1) * pageSize };
    const request = drafts
      ? fetchDrafts(range, storedToken() ?? '')
      : following
        ? fetchFeed(range, storedToken() ?? '')
        : readLater
          ? fetchReadLater(range, storedToken() ?? '')
          : fetchArticles(
              { ...range, sort, tag, author, favorited, q, pinnedFirst },
              storedToken(),
            );
    request.then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [sort, tag, author, favorited, q, following, drafts, readLater, pinnedFirst, page, pageSize]);

  const settled = list.status !== 'loading';

  useEffect(() => {
    if (settled) onSettled?.();
  }, [settled, onSettled]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  return (
    <>
      {list.articles.length === 0 && (
        <div className="empty-feed-message">{emptyMessage}</div>
      )}
      {list.articles.map((article) => (
        <ArticleCard
          article={article}
          onFavorite={applyFavorite}
          showPinned={pinnedFirst}
          showProgress={readLater}
          authorBelow={authorBelow}
          key={article.slug}
        />
      ))}
      <Pagination path={path} page={page} pageSize={pageSize} count={list.articlesCount} />
    </>
  );
}

export function HomePage({ session }: { session: Session }) {
  const { tag } = useParams();
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const [tags, setTags] = useState<PopularTag[]>([]);
  const signedIn = session.status === 'authenticated';
  // Arama yalnızca ana sayfadadır ve Global Feed içinde yapılır. Boş metin aramasız sayılır.
  const query = (searchParams.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH);
  const q = tag === undefined ? query.trim() || undefined : undefined;
  // Ziyaretçiye kişisel akış adresinde de Global Feed gösterilir.
  const following =
    tag === undefined &&
    q === undefined &&
    searchParams.get('feed') === 'following' &&
    session.status !== 'unauthenticated';
  const popular = tag === undefined && q === undefined && searchParams.get('feed') === 'popular';
  const homePath = q === undefined ? '/' : `/?${new URLSearchParams({ q })}`;
  const path = following
    ? FOLLOWING_PATH
    : popular
      ? POPULAR_PATH
      : tag === undefined
        ? homePath
        : tagPath(tag);

  // Kişisel akış istenmişse oturum belli olmadan hiçbir liste gösterilmez.
  function renderList() {
    if (following && session.status === 'loading') return null;
    if (following && session.status === 'unavailable') return <p>İstek tamamlanamadı</p>;
    return (
      <Feed
        key={JSON.stringify([following, popular, tag, q, page])}
        path={path}
        pageSize={HOME_PAGE_SIZE}
        sort={popular ? 'favorites' : undefined}
        tag={tag}
        q={q}
        following={following}
        page={page}
        onSettled={prefetchArticlePage}
      />
    );
  }

  useEffect(() => {
    let active = true;
    fetchTags().then((result) => {
      if (active) setTags(result);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="home-page">
      <UndoDelete />
      <div className="banner">
        <div className="container">
          <h1 className="logo-font">conduit</h1>
          <p>Bilginizi paylaşabileceğiniz bir yer.</p>
        </div>
      </div>
      <div className="container page">
        <div className="row">
          <div className="col-md-9">
            {tag === undefined && <SearchBox q={query} />}
            <div className="feed-toggle">
              <ul className="nav nav-pills outline-active">
                {signedIn && (
                  <li className="nav-item">
                    <Link
                      className={following ? 'nav-link active' : 'nav-link'}
                      to={FOLLOWING_PATH}
                    >
                      Akışım
                    </Link>
                  </li>
                )}
                <li className="nav-item">
                  <Link
                    className={
                      tag === undefined && !following && !popular ? 'nav-link active' : 'nav-link'
                    }
                    to="/"
                  >
                    Genel Akış
                  </Link>
                </li>
                <li className="nav-item">
                  <Link className={popular ? 'nav-link active' : 'nav-link'} to={POPULAR_PATH}>
                    En Beğenilenler
                  </Link>
                </li>
                {tag !== undefined && (
                  <li className="nav-item">
                    <Link className="nav-link active" to={tagPath(tag)}>
                      {tag}
                    </Link>
                  </li>
                )}
              </ul>
            </div>
            {renderList()}
          </div>
          <div className="col-md-3">
            <div className="sidebar">
              <p>Popüler Etiketler</p>
              <div className="tag-list">
                {tags.map(({ name, count }) => (
                  <Link className="tag-pill tag-default" to={tagPath(name)} key={name}>
                    {count === undefined ? name : `${name} (${count})`}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
