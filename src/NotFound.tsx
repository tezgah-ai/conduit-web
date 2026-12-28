import { Link } from 'react-router';

export function NotFound() {
  return (
    <div className="not-found-page">
      <div className="container page" style={{ textAlign: 'center' }}>
        <h1>Sayfa bulunamadı</h1>
        <Link className="btn btn-primary" to="/">
          Ana sayfaya dön
        </Link>
      </div>
    </div>
  );
}
