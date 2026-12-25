import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { fetchArticles, fetchTags, type ArticleList, type ArticlePreview } from './api';
import { formatDate } from './format';
import { storedToken } from './session';

const PAGE_SIZE = 20;

// Pozitif tam sayı olmayan her değer ilk sayfadır.
export function readPage(value: string | null): number {
  const page = value !== null && /^\d+$/.test(value) ? Number(value) : 1;
  return page > 0 ? page : 1;
}

const tagPath = (tag: string) => `/tag/${encodeURIComponent(tag)}`;

function ArticleCard({ article }: { article: ArticlePreview }) {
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
        </div>
      </div>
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

function Pagination({ path, page, count }: { path: string; page: number; count: number }) {
  const pages = Math.ceil(count / PAGE_SIZE);
  if (pages <= 1) return null;

  return (
    <ul className="pagination">
      {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
        <li className={number === page ? 'page-item active' : 'page-item'} key={number}>
          <Link className="page-link" to={number === 1 ? path : `${path}?page=${number}`}>
            {number}
          </Link>
        </li>
      ))}
    </ul>
  );
}

type FeedProps = { path: string; page: number; tag?: string; author?: string };

// `key` süzgece ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
export function Feed({ path, page, tag, author }: FeedProps) {
  const [list, setList] = useState<ArticleList | { status: 'loading' }>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const query = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, tag, author };
    fetchArticles(query, storedToken()).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [tag, author, page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  return (
    <>
      {list.articles.length === 0 && (
        <div className="empty-feed-message">No articles are here... yet.</div>
      )}
      {list.articles.map((article) => (
        <ArticleCard article={article} key={article.slug} />
      ))}
      <Pagination path={path} page={page} count={list.articlesCount} />
    </>
  );
}

export function HomePage() {
  const { tag } = useParams();
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const [tags, setTags] = useState<string[]>([]);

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
            <div className="feed-toggle">
              <ul className="nav nav-pills outline-active">
                <li className="nav-item">
                  <Link className={tag === undefined ? 'nav-link active' : 'nav-link'} to="/">
                    Global Feed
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
            <Feed
              key={JSON.stringify([tag, page])}
              path={tag === undefined ? '/' : tagPath(tag)}
              tag={tag}
              page={page}
            />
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
