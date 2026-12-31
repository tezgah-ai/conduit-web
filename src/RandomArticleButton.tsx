import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchRandomArticle } from './api';
import { storedToken } from './session';

export function RandomArticleButton() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  // Süren istek; sayfadan ayrılınca iptal edilir ve cevabı yönlendirme yapmaz.
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function open() {
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setMessage('');
    const result = await fetchRandomArticle(storedToken(), controller.signal);
    if (controller.signal.aborted) return;
    if (result.status === 'ok' && result.article) {
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
      return;
    }
    setPending(false);
    setMessage(result.status === 'ok' ? 'Açacak yazı kalmadı.' : 'İstek tamamlanamadı');
  }

  return (
    <>
      <button
        className="btn btn-outline-primary random-article"
        type="button"
        disabled={pending}
        onClick={open}
      >
        Şansıma
      </button>
      {message && (
        <p className="random-article-message" role="alert">
          {message}
        </p>
      )}
    </>
  );
}
