import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import {
  deleteReadingHistory,
  fetchReadingHistory,
  setReadingHistoryEnabled,
  type ReadingHistory,
  type ReadingHistoryResult,
} from './api';
import { ContentWarningLabel } from './ContentWarning';
import { ErrorMessages } from './ErrorMessages';
import { formatDate } from './format';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { HISTORY_PATH, READING_SUMMARY_PATH } from './paths';
import { storedToken } from './session';

const fetchPage = (page: number) =>
  fetchReadingHistory({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, storedToken() ?? '');

// `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function HistoryFeed({ page }: { page: number }) {
  const [list, setList] = useState<ReadingHistoryResult | { status: 'loading' }>({
    status: 'loading',
  });
  const [errors, setErrors] = useState<string[]>([]);
  // Bir istek sürerken yenisi başlatılmaz.
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPage(page).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;

  // Son kaydı silinen sayfadan bir öncekine dönülür.
  if (list.history.length === 0 && page > 1) {
    const previous = page === 2 ? HISTORY_PATH : `${HISTORY_PATH}?page=${page - 1}`;
    return <Navigate to={previous} replace />;
  }

  const show = (history: ReadingHistory) => setList({ status: 'ok', ...history });

  async function toggle(current: ReadingHistory, enabled: boolean) {
    setBusy(true);
    setErrors([]);
    const result = await setReadingHistoryEnabled(storedToken() ?? '', enabled);
    if (result.ok) show({ ...current, enabled: result.enabled });
    else setErrors(result.errors);
    setBusy(false);
  }

  async function remove(current: ReadingHistory, slug: string) {
    setBusy(true);
    setErrors([]);
    const result = await deleteReadingHistory(storedToken() ?? '', slug);
    if (result.ok) {
      // Sonraki sayfadaki kayıt bu sayfaya kaydığı için liste yeniden alınır.
      const next = await fetchPage(page);
      if (next.status === 'ok') {
        show(next);
      } else {
        show({
          ...current,
          history: current.history.filter((entry) => entry.article.slug !== slug),
          historyCount: current.historyCount - 1,
        });
        setErrors([next.message]);
      }
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  async function removeAll(current: ReadingHistory) {
    setConfirming(false);
    setBusy(true);
    setErrors([]);
    const result = await deleteReadingHistory(storedToken() ?? '');
    if (result.ok) show({ ...current, history: [], historyCount: 0 });
    else setErrors(result.errors);
    setBusy(false);
  }

  return (
    <>
      <p>
        <label>
          <input
            type="checkbox"
            checked={list.enabled}
            disabled={busy}
            onChange={(event) => toggle(list, event.target.checked)}
          />{' '}
          Okuma geçmişimi tut
        </label>
      </p>
      <ErrorMessages errors={errors} />
      {list.historyCount === 0 ? (
        <div className="empty-feed-message">Okuma geçmişiniz boş.</div>
      ) : (
        <div className="history-clear">
          {confirming ? (
            <>
              <span>Bütün okuma geçmişi silinsin mi?</span>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                disabled={busy}
                onClick={() => removeAll(list)}
              >
                Evet, Sil
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setConfirming(false)}
              >
                Vazgeç
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              Tümünü Sil
            </button>
          )}
        </div>
      )}
      <ul className="history-entries">
        {list.history.map(({ article, readAt }) => (
          <li key={article.slug}>
            <h2>
              <Link to={`/article/${encodeURIComponent(article.slug)}`}>{article.title}</Link>
            </h2>
            <ContentWarningLabel warning={article.contentWarning} />
            <div className="history-meta">
              <span>{article.author.username}</span>
              <time dateTime={readAt}>{formatDate(readAt)}</time>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              disabled={busy}
              onClick={() => remove(list, article.slug)}
            >
              Sil
            </button>
          </li>
        ))}
      </ul>
      <Pagination path={HISTORY_PATH} page={page} count={list.historyCount} />
    </>
  );
}

export function HistoryPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="history-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Okuma Geçmişi</h1>
            <p>
              <Link to={READING_SUMMARY_PATH}>Okuma Özeti</Link>
            </p>
            <HistoryFeed key={page} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
