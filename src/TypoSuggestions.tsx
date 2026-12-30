import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  answerTypoSuggestion,
  createTypoSuggestion,
  fetchTypoSuggestions,
  type TypoSuggestion,
  type User,
} from './api';
import { storedToken } from './session';

const ANSWERS = { fixed: 'Düzelttim', declined: 'Gerek yok' } as const;

type Props = {
  slug: string;
  user: User;
};

function ErrorList({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul className="error-messages">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

// Okuyucunun öneri butonu ve formu.
export function TypoSuggestionForm({ slug, user }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState('');
  const [correction, setCorrection] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  function show() {
    setSent(false);
    setOpen(true);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setSending(true);
    const token = storedToken() ?? user.token;
    const result = await createTypoSuggestion(token, slug, original, correction);
    if (result.ok) {
      setOpen(false);
      setOriginal('');
      setCorrection('');
      setSent(true);
    } else {
      setErrors(result.errors);
    }
    setSending(false);
  }

  return (
    <div className="typo-suggestion-form">
      <button className="btn btn-sm btn-outline-secondary" type="button" onClick={show}>
        Yazım Hatası Bildir
      </button>
      {sent && <p role="status">Öneriniz yazara gönderildi</p>}
      {open && (
        <form onSubmit={send}>
          <ErrorList errors={errors} />
          <div className="form-group">
            <label htmlFor={`${id}-original`}>Hatalı cümle</label>
            <textarea
              className="form-control"
              id={`${id}-original`}
              name="original"
              rows={2}
              value={original}
              onChange={(event) => setOriginal(event.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor={`${id}-correction`}>Doğrusu</label>
            <textarea
              className="form-control"
              id={`${id}-correction`}
              name="correction"
              rows={2}
              value={correction}
              onChange={(event) => setCorrection(event.target.value)}
            />
          </div>
          <div className="btn-row">
            <button className="btn btn-sm btn-primary" type="submit" disabled={sending}>
              Gönder
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// Makalenin yazarının gördüğü öneriler; öneri yoksa bölüm de yoktur.
export function TypoSuggestions({ slug, user }: Props) {
  const [suggestions, setSuggestions] = useState<TypoSuggestion[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  // Cevabı gönderilmekte olan önerilerin id'leri.
  const [pending, setPending] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchTypoSuggestions(slug, storedToken() ?? user.token).then((result) => {
      if (active) setSuggestions(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  async function answer(id: number, status: 'fixed' | 'declined') {
    setErrors([]);
    setPending((current) => [...current, id]);
    const result = await answerTypoSuggestion(storedToken() ?? user.token, slug, id, status);
    if (result.ok) {
      setSuggestions((current) =>
        current.map((item) => (item.id === id ? result.suggestion : item)),
      );
    } else {
      setErrors(result.errors);
    }
    setPending((current) => current.filter((item) => item !== id));
  }

  if (suggestions.length === 0) return null;
  return (
    <div className="typo-suggestions">
      <hr />
      <h5>Yazım önerileri</h5>
      <ErrorList errors={errors} />
      {suggestions.map(({ id, original, correction, status, sender }) => (
        <div className="card typo-suggestion" key={id}>
          <div className="card-block">
            <p style={{ whiteSpace: 'pre-wrap' }}>
              <strong>Hatalı cümle:</strong> {original}
            </p>
            <p style={{ whiteSpace: 'pre-wrap' }}>
              <strong>Doğrusu:</strong> {correction}
            </p>
          </div>
          <div className="card-footer">
            <Link to={`/profile/${encodeURIComponent(sender.username)}`} className="comment-author">
              {sender.username}
            </Link>{' '}
            {status === 'pending' ? (
              (['fixed', 'declined'] as const).map((value) => (
                <button
                  className="btn btn-sm btn-outline-secondary"
                  type="button"
                  key={value}
                  disabled={pending.includes(id)}
                  onClick={() => answer(id, value)}
                >
                  {ANSWERS[value]}
                </button>
              ))
            ) : (
              <span>Cevabınız: {ANSWERS[status]}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
