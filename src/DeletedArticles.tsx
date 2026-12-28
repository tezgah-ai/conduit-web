// Ayarlar sayfasındaki `Silinen yazılar` listesi ve kalıcı silme onay penceresi.
import { useEffect, useRef, useState } from 'react';
import {
  fetchDeletedArticles,
  purgeArticle,
  restoreArticle,
  type DeletedArticleList,
  type DeleteResult,
} from './api';
import { formatDate } from './format';
import { storedToken } from './session';

export function DeletedArticles({ token }: { token: string }) {
  const [list, setList] = useState<DeletedArticleList | { status: 'loading' }>({
    status: 'loading',
  });
  const [errors, setErrors] = useState<string[]>([]);
  // İsteği süren makaleler.
  const [busy, setBusy] = useState<string[]>([]);
  // Kalıcı silme onayı beklenen makale.
  const [confirming, setConfirming] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchDeletedArticles(storedToken() ?? token).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, []);

  function closeDialog() {
    setConfirming(null);
    opener.current?.focus({ preventScroll: true });
  }

  // Başarılıysa makale listeden çıkar.
  async function run(
    slug: string,
    request: (token: string, slug: string) => Promise<DeleteResult>,
  ) {
    setErrors([]);
    setBusy((current) => [...current, slug]);
    const result = await request(storedToken() ?? token, slug);
    if (result.ok) {
      setList((current) =>
        current.status === 'ok'
          ? { status: 'ok', articles: current.articles.filter((item) => item.slug !== slug) }
          : current,
      );
    } else {
      setErrors(result.errors);
    }
    setBusy((current) => current.filter((item) => item !== slug));
  }

  if (list.status === 'loading') return null;
  const messages = list.status === 'error' ? [list.message] : errors;

  return (
    <>
      {messages.length > 0 && (
        <ul className="error-messages">
          {messages.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {list.status === 'ok' && list.articles.length === 0 && <p>Silinen yazı yok</p>}
      {list.status === 'ok' &&
        list.articles.map((article) => (
          <div className="deleted-article" key={article.slug}>
            <h3>{article.title}</h3>
            <p>Kalıcı silinme tarihi: {formatDate(article.purgeAt)}</p>
            <div className="deleted-article-actions">
              <button
                className="btn btn-outline-secondary"
                type="button"
                disabled={busy.includes(article.slug)}
                onClick={() => run(article.slug, restoreArticle)}
              >
                Geri Getir
              </button>
              <button
                className="btn btn-outline-danger"
                type="button"
                disabled={busy.includes(article.slug)}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setConfirming(article.slug);
                }}
              >
                Kalıcı Sil
              </button>
            </div>
          </div>
        ))}
      {confirming !== null && (
        <PurgeDialog
          purging={busy.includes(confirming)}
          onConfirm={async () => {
            await run(confirming, purgeArticle);
            closeDialog();
          }}
          onCancel={closeDialog}
        />
      )}
    </>
  );
}

type DialogProps = {
  purging: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function PurgeDialog({ purging, onConfirm, onCancel }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    // Enter'a yanlışlıkla basmak makaleyi silmesin.
    cancel.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="article-dialog"
      aria-labelledby="purge-dialog-title"
      // `Escape`: pencereyi durum kapatır; silme sürerken vazgeçilemez.
      onCancel={(event) => {
        event.preventDefault();
        if (!purging) onCancel();
      }}
      onClose={onCancel}
    >
      <h2 id="purge-dialog-title">Yazı kalıcı olarak silinsin mi?</h2>
      <p>Yazı ve yorumları geri getirilemez.</p>
      <div className="article-dialog-actions">
        <button
          className="btn btn-outline-danger"
          type="button"
          disabled={purging}
          onClick={onConfirm}
        >
          Kalıcı Sil
        </button>
        <button
          ref={cancel}
          className="btn btn-outline-secondary"
          type="button"
          disabled={purging}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </dialog>
  );
}
