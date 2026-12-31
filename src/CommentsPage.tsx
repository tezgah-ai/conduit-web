import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchMyComments, type MyCommentList } from './api';
import { CommentText } from './CommentText';
import { formatDate } from './format';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { COMMENTS_PATH } from './paths';
import { storedToken } from './session';

// `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function CommentFeed({ page }: { page: number }) {
  const [list, setList] = useState<MyCommentList | { status: 'loading' }>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchMyComments(range, storedToken() ?? '').then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;

  return (
    <>
      {list.comments.length === 0 && (
        <div className="empty-feed-message">Henüz yorumunuz yok.</div>
      )}
      <ul className="my-comments">
        {list.comments.map(({ id, body, createdAt, hidden, article }) => {
          const target = `/article/${encodeURIComponent(article.slug)}#yorum_${id}`;
          return (
            <li key={id}>
              <h2>
                <Link to={target}>{article.title}</Link>
              </h2>
              <div className="my-comment-meta">
                <span>{article.author.username}</span>
                <span>{formatDate(createdAt)}</span>
                {hidden && <span className="tag-default tag-pill">Gizli</span>}
              </div>
              <CommentText source={body} />
              <Link to={target}>Yoruma git</Link>
            </li>
          );
        })}
      </ul>
      <Pagination path={COMMENTS_PATH} page={page} count={list.commentsCount} />
    </>
  );
}

export function CommentsPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="my-comments-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Yorumlarım</h1>
            <CommentFeed key={page} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
