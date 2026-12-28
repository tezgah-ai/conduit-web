// Makale sayfasından silmenin ardından ana sayfada çıkan `Yazı silindi · Geri al` satırı.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { restoreArticle } from './api';
import { storedToken } from './session';

const VISIBLE_MS = 10_000;

export function UndoDelete() {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const url = pathname + search;
  // Silinen makale geçmiş kaydından bir kez okunur.
  const [deleted, setDeleted] = useState<{ slug: string; url: string } | null>(() =>
    typeof state?.deletedSlug === 'string' ? { slug: state.deletedSlug, url } : null,
  );
  const [expired, setExpired] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Kayıttaki bilgi temizlenir: yenileme ve geri/ileri gezinme satırı yeniden göstermez.
  useEffect(() => {
    if (state?.deletedSlug !== undefined) navigate(url, { replace: true, state: null });
  }, [state, url]);

  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, []);

  // Ana sayfanın başka bir görünümüne geçilince satır kalkar.
  if (deleted !== null && deleted.url !== url) setDeleted(null);
  if (deleted === null) return null;

  async function undo(slug: string) {
    setErrors([]);
    setRestoring(true);
    const result = await restoreArticle(storedToken() ?? '', slug);
    // Bu arada ana sayfadan ayrılan kullanıcı geri çekilmez.
    if (!mounted.current) return;
    if (result.ok) {
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
    } else {
      setErrors(result.errors);
      setRestoring(false);
    }
  }

  return (
    <>
      {!expired && (
        <div className="undo-delete" role="status">
          <span>Yazı silindi ·</span>
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            disabled={restoring}
            onClick={() => undo(deleted.slug)}
          >
            Geri al
          </button>
        </div>
      )}
      {errors.length > 0 && (
        <div className="container">
          <ul className="error-messages">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
