import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchMySentences, type MySentenceList } from './api';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { SENTENCES_PATH } from './paths';
import { SEARCH_MAX_LENGTH, useSearchDraft } from './SearchBox';
import { storedToken } from './session';

// Arama metni değişince ilk sayfaya dönülür.
function applySentenceSearch(params: URLSearchParams, text: string) {
  params.delete('page');
  if (text) params.set('q', text);
  else params.delete('q');
}

// `key` aramaya ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function SentenceFeed({ q, page }: { q: string; page: number }) {
  const [list, setList] = useState<MySentenceList | { status: 'loading' }>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchMySentences({ ...range, q: q || undefined }, storedToken() ?? '').then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [q, page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  const path = q ? `${SENTENCES_PATH}?${new URLSearchParams({ q })}` : SENTENCES_PATH;

  return (
    <>
      {list.sentencesCount === 0 && (
        <div className="empty-feed-message">
          {q ? 'Aramanızla eşleşen cümle yok.' : 'Henüz saklı cümleniz yok.'}
        </div>
      )}
      <ul className="my-sentences">
        {list.sentences.map(({ text, article }, index) => {
          const articlePath = `/article/${encodeURIComponent(article.slug)}`;
          return (
            // Aynı yazıdan aynı metin iki kez saklanmış olabilir; liste yerinde değişmez.
            <li key={index}>
              <Link className="my-sentence-text" to={articlePath}>
                {text}
              </Link>
              <div className="my-sentence-source">
                <Link to={articlePath}>{article.title}</Link> · {article.author.username}
              </div>
            </li>
          );
        })}
      </ul>
      <Pagination path={path} page={page} count={list.sentencesCount} />
    </>
  );
}

export function SentencesPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const query = (searchParams.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH);
  const q = query.trim();
  const { text, change } = useSearchDraft(query, applySentenceSearch);

  return (
    <div className="sentences-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Cümlelerim</h1>
            <form role="search" onSubmit={(event) => event.preventDefault()}>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  type="text"
                  name="q"
                  placeholder="Cümlelerde ara"
                  aria-label="Cümlelerde ara"
                  maxLength={SEARCH_MAX_LENGTH}
                  value={text}
                  onChange={(event) => change(event.target.value)}
                />
              </fieldset>
            </form>
            <SentenceFeed key={JSON.stringify([q, page])} q={q} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
