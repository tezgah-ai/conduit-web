import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { deleteReminder, fetchReminders, type ReminderList } from './api';
import { ErrorMessages } from './ErrorMessages';
import { formatDate } from './format';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { REMINDERS_PATH } from './paths';
import { storedToken } from './session';

const fetchPage = (page: number) =>
  fetchReminders({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, storedToken() ?? '');

// `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function ReminderFeed({ page }: { page: number }) {
  const [list, setList] = useState<ReminderList | { status: 'loading' }>({ status: 'loading' });
  const [errors, setErrors] = useState<string[]>([]);
  // Bir istek sürerken yenisi başlatılmaz.
  const [busy, setBusy] = useState(false);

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
  if (list.reminders.length === 0 && page > 1) {
    const previous = page === 2 ? REMINDERS_PATH : `${REMINDERS_PATH}?page=${page - 1}`;
    return <Navigate to={previous} replace />;
  }

  async function remove(slug: string) {
    setBusy(true);
    setErrors([]);
    const result = await deleteReminder(storedToken() ?? '', slug);
    if (result.ok) {
      // Sonraki sayfadaki kayıt bu sayfaya kaydığı için liste yeniden alınır.
      const next = await fetchPage(page);
      if (next.status === 'ok') {
        setList(next);
      } else {
        setList((current) =>
          current.status === 'ok'
            ? {
                status: 'ok',
                reminders: current.reminders.filter((item) => item.article.slug !== slug),
                remindersCount: current.remindersCount - 1,
              }
            : current,
        );
        setErrors([next.message]);
      }
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  return (
    <>
      <ErrorMessages errors={errors} />
      {list.remindersCount === 0 && (
        <div className="empty-feed-message">Bekleyen hatırlatmanız yok.</div>
      )}
      <ul className="reminder-entries">
        {list.reminders.map(({ article, remindAt }) => (
          <li className="reminder-item" key={article.slug}>
            <h2>
              <Link to={`/article/${encodeURIComponent(article.slug)}`}>{article.title}</Link>
            </h2>
            <div className="reminder-meta">
              <time dateTime={remindAt}>{formatDate(remindAt)}</time>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              disabled={busy}
              onClick={() => remove(article.slug)}
            >
              Sil
            </button>
          </li>
        ))}
      </ul>
      <Pagination path={REMINDERS_PATH} page={page} count={list.remindersCount} />
    </>
  );
}

export function RemindersPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="reminders-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Hatırlatmalarım</h1>
            <ReminderFeed key={page} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
