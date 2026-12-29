import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchMyNotes, type MyNoteList } from './api';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { NOTES_PATH } from './paths';
import { SEARCH_MAX_LENGTH, useSearchDraft } from './SearchBox';
import { storedToken } from './session';

// Arama metni değişince ilk sayfaya dönülür.
function applyNoteSearch(params: URLSearchParams, text: string) {
  params.delete('page');
  if (text) params.set('q', text);
  else params.delete('q');
}

// `key` aramaya ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function NoteFeed({ q, page }: { q: string; page: number }) {
  const [list, setList] = useState<MyNoteList | { status: 'loading' }>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchMyNotes({ ...range, q: q || undefined }, storedToken() ?? '').then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [q, page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  const path = q ? `${NOTES_PATH}?${new URLSearchParams({ q })}` : NOTES_PATH;

  return (
    <>
      {list.notes.length === 0 && (
        <div className="empty-feed-message">
          {q ? 'Aramanızla eşleşen not yok.' : 'Henüz notunuz yok.'}
        </div>
      )}
      <ul className="my-notes">
        {list.notes.map(({ body, article }) => (
          <li key={article.slug}>
            <h2>
              <Link to={`/article/${encodeURIComponent(article.slug)}`}>{article.title}</Link>
            </h2>
            <div className="my-note-author">{article.author.username}</div>
            <p className="my-note-text">{body}</p>
          </li>
        ))}
      </ul>
      <Pagination path={path} page={page} count={list.notesCount} />
    </>
  );
}

export function NotesPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const query = (searchParams.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH);
  const q = query.trim();
  const { text, change } = useSearchDraft(query, applyNoteSearch);

  return (
    <div className="notes-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Notlarım</h1>
            <form role="search" onSubmit={(event) => event.preventDefault()}>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  type="text"
                  name="q"
                  placeholder="Notlarda ara"
                  aria-label="Notlarda ara"
                  maxLength={SEARCH_MAX_LENGTH}
                  value={text}
                  onChange={(event) => change(event.target.value)}
                />
              </fieldset>
            </form>
            <NoteFeed key={JSON.stringify([q, page])} q={q} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
