import { Link, useSearchParams } from 'react-router';
import { Feed, readPage } from './HomePage';
import {
  COMMENTS_PATH,
  HISTORY_PATH,
  LISTS_PATH,
  NOTES_PATH,
  READING_LIST_PATH,
  REMINDERS_PATH,
  SENTENCES_PATH,
} from './paths';

export function ReadingListPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="reading-list-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Okuma Listesi</h1>
            <p className="reading-list-links">
              <Link to={LISTS_PATH}>Listelerim</Link>
              <Link to={NOTES_PATH}>Notlarım</Link>
              <Link to={SENTENCES_PATH}>Cümlelerim</Link>
              <Link to={COMMENTS_PATH}>Yorumlarım</Link>
              <Link to={HISTORY_PATH}>Okuma Geçmişi</Link>
              <Link to={REMINDERS_PATH}>Hatırlatmalarım</Link>
            </p>
            {/* `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez. */}
            <Feed
              key={page}
              path={READING_LIST_PATH}
              page={page}
              readLater
              authorBelow
              emptyMessage="Okuma listeniz boş."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
