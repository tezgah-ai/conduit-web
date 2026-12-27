import { useSearchParams } from 'react-router';
import { Feed, readPage } from './HomePage';

export const READING_LIST_PATH = '/reading-list';

export function ReadingListPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="reading-list-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Okuma Listesi</h1>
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
