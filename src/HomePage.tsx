import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  fetchArticles,
  fetchDrafts,
  fetchFeed,
  fetchTags,
  type ArticleList,
  type ArticlePreview,
} from './api';
import { FavoriteButton } from './FavoriteButton';
import { formatDate, formatSchedule } from './format';
import { SEARCH_MAX_LENGTH, SearchBox } from './SearchBox';
import { storedToken, type Session } from './session';

export const PAGE_SIZE = 20;
const HOME_PAGE_SIZE = 10;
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
};

function ArticleCard({ article, onFavorite }: CardProps) {
  const [errors, setErrors] = useState<string[]>([]);
  const { author } = article;
  const profilePath = `/profile/${encodeURIComponent(author.username)}`;

  return (
    <div className="article-preview">
      <div className="article-meta">
        <Link to={profilePath}>
          <img src={author.image || '/default-avatar.svg'} alt="" />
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
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      <Link to={`/article/${encodeURIComponent(article.slug)}`} className="preview-link">
        <h1>{article.title}</h1>
        <p>{article.description}</p>
        <span>Read more...</span>
        <ul className="tag-list">
          {article.tagList.map((tag) => (
            <li className="tag-default tag-pill tag-outline" key={tag}>
              {tag}
            </li>
          ))}
        </ul>
      </Link>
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
        // Stylesheet'teki `display: inline`, float'lu `.page-link` yüzünden öğeyi boyutsuz bırakır.
        <li
          className={number === page ? 'page-item active' : 'page-item'}
          style={{ display: 'inline-block' }}
          key={number}
        >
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
};

// `key` süzgece ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
<<<<<<< HEAD
export function Feed({ path, page, tag, author, favorited, q, following, drafts }: FeedProps) {
=======
export function Feed({
  path,
  page,
  pageSize = PAGE_SIZE,
  sort,
  tag,
  author,
  favorited,
  following,
  drafts,
}: FeedProps) {
>>>>>>> origin/main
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
<<<<<<< HEAD
        : fetchArticles({ ...range, tag, author, favorited, q }, storedToken());
=======
        : fetchArticles({ ...range, sort, tag, author, favorited }, storedToken());
>>>>>>> origin/main
    request.then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
<<<<<<< HEAD
  }, [tag, author, favorited, q, following, drafts, page]);
=======
  }, [sort, tag, author, favorited, following, drafts, page, pageSize]);
>>>>>>> origin/main

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  return (
    <>
      {list.articles.length === 0 && (
        <div className="empty-feed-message">No articles are here... yet.</div>
      )}
      {list.articles.map((article) => (
        <ArticleCard article={article} onFavorite={applyFavorite} key={article.slug} />
      ))}
      <Pagination path={path} page={page} pageSize={pageSize} count={list.articlesCount} />
    </>
  );
}

export function HomePage({ session }: { session: Session }) {
  const { tag } = useParams();
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const [tags, setTags] = useState<string[]>([]);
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
<<<<<<< HEAD
  const homePath = q === undefined ? '/' : `/?${new URLSearchParams({ q })}`;
  const path = following ? FOLLOWING_PATH : tag === undefined ? homePath : tagPath(tag);
=======
  const popular = tag === undefined && searchParams.get('feed') === 'popular';
  const path = following
    ? FOLLOWING_PATH
    : popular
      ? POPULAR_PATH
      : tag === undefined
        ? '/'
        : tagPath(tag);
>>>>>>> origin/main

  // Kişisel akış istenmişse oturum belli olmadan hiçbir liste gösterilmez.
  function renderList() {
    if (following && session.status === 'loading') return null;
    if (following && session.status === 'unavailable') return <p>İstek tamamlanamadı</p>;
    return (
      <Feed
<<<<<<< HEAD
        key={JSON.stringify([following, tag, q, page])}
=======
        key={JSON.stringify([following, popular, tag, page])}
>>>>>>> origin/main
        path={path}
        pageSize={HOME_PAGE_SIZE}
        sort={popular ? 'favorites' : undefined}
        tag={tag}
        q={q}
        following={following}
        page={page}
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
      <div className="banner">
        <div className="container">
          <h1 className="logo-font">conduit</h1>
          <p>A place to share your knowledge.</p>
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
                      Your Feed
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
                    Global Feed
                  </Link>
                </li>
                <li className="nav-item">
                  <Link className={popular ? 'nav-link active' : 'nav-link'} to={POPULAR_PATH}>
                    Most Favorited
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
              <p>Popular Tags</p>
              <div className="tag-list">
                {tags.map((name) => (
                  <Link className="tag-pill tag-default" to={tagPath(name)} key={name}>
                    {name}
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
