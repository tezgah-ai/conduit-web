// İşlem çubuğundaki `Öner` düğmesi ve paneli.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { fetchRecipients, sendRecommendation, type Recipient } from './api';
import { ErrorMessages } from './ErrorMessages';
import { RecommendIcon } from './Icons';
import { storedToken } from './session';

type Props = {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RecommendArticle({ slug, open, onOpenChange: setOpen }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus({ preventScroll: true });
    }
    function onPointerDown(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
    // `setOpen` her çizimde yenilenir ama yaptığı iş değişmez.
  }, [open]);

  return (
    <div className="list-picker" ref={root}>
      <button
        ref={toggle}
        className="btn btn-sm btn-outline-secondary"
        type="button"
        title="Öner"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <RecommendIcon />
        <span className="visually-hidden">Öner</span>
      </button>
      {open && <RecommendPanel key={slug} slug={slug} />}
    </div>
  );
}

// Panel her açılışta takipçileri yeniden alır.
function RecommendPanel({ slug }: { slug: string }) {
  const [followers, setFollowers] = useState<Recipient[] | null>(null);
  const [recipient, setRecipient] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let active = true;
    fetchRecipients(storedToken() ?? '', slug).then((result) => {
      if (!active) return;
      if (result.ok) setFollowers(result.followers);
      else setErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  async function send(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setSent(false);
    setSending(true);
    const result = await sendRecommendation(storedToken() ?? '', slug, recipient, note);
    if (result.ok) {
      setFollowers(
        (current) =>
          current?.map((follower) =>
            follower.username === recipient ? { ...follower, recommended: true } : follower,
          ) ?? null,
      );
      setRecipient('');
      setNote('');
      setSent(true);
    } else {
      setErrors(result.errors);
    }
    setSending(false);
  }

  return (
    <div className="list-picker-panel recommend-panel">
      {followers?.length === 0 && <p>Önerebileceğiniz bir takipçiniz yok.</p>}
      {followers && followers.length > 0 && (
        <form className="recommend-form" onSubmit={send}>
          <select
            name="recipient"
            className="form-control"
            aria-label="Alıcı"
            value={recipient}
            disabled={sending}
            onChange={(event) => setRecipient(event.target.value)}
          >
            <option value="">Takipçi seçin</option>
            {followers.map(({ username, recommended }) => (
              <option key={username} value={username} disabled={recommended}>
                {recommended ? `${username} (önerildi)` : username}
              </option>
            ))}
          </select>
          <textarea
            name="note"
            className="form-control"
            aria-label="Not"
            placeholder="Not (isteğe bağlı)"
            rows={3}
            value={note}
            disabled={sending}
            onChange={(event) => setNote(event.target.value)}
          />
          <button className="btn btn-sm btn-primary" type="submit" disabled={!recipient || sending}>
            Gönder
          </button>
        </form>
      )}
      <ErrorMessages errors={errors} />
      {/* `role="status"` kullanılmaz: çubuktaki durum bölgeleri akışın dışına alınır. */}
      <div aria-live="polite">{sent && <p>Öneri gönderildi</p>}</div>
    </div>
  );
}
