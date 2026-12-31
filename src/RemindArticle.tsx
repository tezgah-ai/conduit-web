// İşlem çubuğundaki `Hatırlat` düğmesi ve paneli.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteReminder, fetchReminder, saveReminder, type Reminder } from './api';
import { ErrorMessages } from './ErrorMessages';
import { ReminderIcon } from './Icons';
import { dayAfter, localDay, remindInstant } from './reminderDay';
import { storedToken } from './session';

const INVALID_DAY = 'Yarın ya da sonrası için bir gün seçin';

type Props = {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RemindArticle({ slug, open, onOpenChange: setOpen }: Props) {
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
        title="Hatırlat"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ReminderIcon />
        <span className="visually-hidden">Hatırlat</span>
      </button>
      {open && <RemindPanel key={slug} slug={slug} />}
    </div>
  );
}

// Panel her açılışta hatırlatmayı yeniden alır.
function RemindPanel({ slug }: { slug: string }) {
  const [reminder, setReminder] = useState<Reminder | null>(null);
  const [day, setDay] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  // İlk okuma sürerken de yeni istek başlatılmaz: geç gelen cevap yeni kaydı ezmez.
  const [busy, setBusy] = useState(true);
  const [saved, setSaved] = useState(false);

  const dayOf = (current: Reminder | null) =>
    current ? localDay(new Date(current.remindAt)) : '';

  function show(current: Reminder | null) {
    setReminder(current);
    setDay(dayOf(current));
  }

  useEffect(() => {
    let active = true;
    fetchReminder(slug, storedToken() ?? '').then((result) => {
      if (!active) return;
      if (result.ok) {
        setReminder(result.reminder);
        // Cevap beklenirken girilen gün silinmez.
        setDay((entered) => entered || dayOf(result.reminder));
      } else {
        setErrors(result.errors);
      }
      setBusy(false);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  async function remind(chosen: string) {
    setSaved(false);
    const remindAt = remindInstant(chosen);
    if (remindAt === null) {
      setErrors([INVALID_DAY]);
      return;
    }
    setErrors([]);
    setBusy(true);
    const result = await saveReminder(storedToken() ?? '', slug, remindAt);
    if (result.ok) {
      show(result.reminder);
      setSaved(true);
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void remind(day);
  }

  async function remove() {
    setSaved(false);
    setErrors([]);
    setBusy(true);
    const result = await deleteReminder(storedToken() ?? '', slug);
    if (result.ok) show(null);
    else setErrors(result.errors);
    setBusy(false);
  }

  return (
    <div className="list-picker-panel remind-panel">
      <div className="btn-row">
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={busy}
          onClick={() => remind(dayAfter(1))}
        >
          Yarın
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={busy}
          onClick={() => remind(dayAfter(7))}
        >
          Haftaya
        </button>
      </div>
      {/* Uyarıyı tarayıcı değil panel gösterir. */}
      <form className="remind-form" noValidate onSubmit={submit}>
        <input
          className="form-control"
          type="date"
          name="remindDate"
          aria-label="Hatırlatma günü"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
        <button className="btn btn-sm btn-primary" type="submit" disabled={busy}>
          Kur
        </button>
      </form>
      {reminder && (
        <button
          className="btn btn-sm btn-outline-danger"
          type="button"
          disabled={busy}
          onClick={remove}
        >
          Hatırlatmayı sil
        </button>
      )}
      <ErrorMessages errors={errors} />
      {/* `role="status"` kullanılmaz: çubuktaki durum bölgeleri akışın dışına alınır. */}
      <div aria-live="polite">{saved && <p>Hatırlatma kuruldu</p>}</div>
    </div>
  );
}
