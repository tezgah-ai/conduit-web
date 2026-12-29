import { useEffect, useState, type FormEvent } from 'react';
import { deleteNote, fetchNote, saveNote, type NoteLookup } from './api';
import { ErrorMessages } from './ErrorMessages';
import { storedToken } from './session';

type Props = { slug: string; sessionToken: string };

// Yazıda yalnızca oturum sahibinin gördüğü not. Yazı ya da kullanıcı değişince yeniden kurulur.
export function ArticleNote({ slug, sessionToken }: Props) {
  const [lookup, setLookup] = useState<NoteLookup | { status: 'loading' }>({ status: 'loading' });
  // Düzenleme alanındaki metin; alan kapalıyken `null`.
  const [draft, setDraft] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchNote(slug, storedToken() ?? sessionToken).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  if (lookup.status === 'loading' || lookup.status === 'not-found') return null;

  async function save(event: FormEvent, text: string) {
    event.preventDefault();
    setErrors([]);
    setBusy(true);
    const result = await saveNote(storedToken() ?? sessionToken, slug, text);
    if (result.ok) {
      setLookup({ status: 'ok', body: result.body });
      setDraft(null);
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  async function remove() {
    setErrors([]);
    setBusy(true);
    const result = await deleteNote(storedToken() ?? sessionToken, slug);
    if (result.ok) {
      setLookup({ status: 'ok', body: null });
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  function edit(text: string) {
    setErrors([]);
    setDraft(text);
  }

  function cancel() {
    setErrors([]);
    setDraft(null);
  }

  function content(body: string | null) {
    if (draft !== null) {
      return (
        <form onSubmit={(event) => save(event, draft)}>
          <textarea
            className="form-control"
            aria-label="Notunuz"
            rows={4}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className="btn btn-sm btn-primary" type="submit" disabled={busy}>
            Notu Kaydet
          </button>
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            disabled={busy}
            onClick={cancel}
          >
            Vazgeç
          </button>
        </form>
      );
    }
    if (body === null) {
      return (
        <button className="btn btn-sm btn-outline-primary" type="button" onClick={() => edit('')}>
          Not Ekle
        </button>
      );
    }
    return (
      <>
        <p className="article-note-text">{body}</p>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={busy}
          onClick={() => edit(body)}
        >
          Notu Düzenle
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={busy}
          onClick={remove}
        >
          Notu Sil
        </button>
      </>
    );
  }

  return (
    <section className="article-note">
      <hr />
      <h5>Notum</h5>
      <p>Bu notu yalnızca siz görürsünüz</p>
      {/* Yüklenemeyen notun üzerine yazılmasın diye hata durumunda buton sunulmaz. */}
      {lookup.status === 'error' ? (
        <ErrorMessages errors={[lookup.message]} />
      ) : (
        <>
          <ErrorMessages errors={errors} />
          {content(lookup.body)}
        </>
      )}
    </section>
  );
}
