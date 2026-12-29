import { useState, type FormEvent } from 'react';
import type { CommentReports, ReportReason } from './api';

// Seçenekler ve yazarın gördüğü sayılar bu sırayla listelenir.
const REASONS: [ReportReason, string][] = [
  ['insult', 'Hakaret'],
  ['harassment', 'Taciz'],
  ['spam', 'Spam'],
  ['other', 'Diğer'],
];

type ControlProps = {
  commentId: number;
  reported: boolean;
  // Kayıt başarılıysa üst bileşen `reported` değerini true yapar.
  onSend: (reason: ReportReason) => Promise<void>;
};

export function ReportControl({ commentId, reported, onSend }: ControlProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [sending, setSending] = useState(false);

  if (reported) return <span>Şikâyet edildi</span>;

  if (!open) {
    return (
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        onClick={() => {
          setReason(null);
          setOpen(true);
        }}
      >
        Şikâyet Et
      </button>
    );
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    setSending(true);
    await onSend(reason);
    setSending(false);
  }

  return (
    <form className="report-form" onSubmit={send}>
      <div className="report-reasons" role="radiogroup" aria-label="Şikâyet nedeni">
        {REASONS.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={`report-reason-${commentId}`}
              checked={reason === value}
              onChange={() => setReason(value)}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="btn-row">
        <button className="btn btn-sm btn-primary" type="submit" disabled={!reason || sending}>
          Gönder
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={sending}
          onClick={() => setOpen(false)}
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

type SummaryProps = {
  reasons: CommentReports['reasons'];
  onDismiss: () => Promise<void>;
};

export function ReportSummary({ reasons, onDismiss }: SummaryProps) {
  const [pending, setPending] = useState(false);

  async function dismiss() {
    setPending(true);
    await onDismiss();
    setPending(false);
  }

  const counts = REASONS.filter(([value]) => reasons[value])
    .map(([value, label]) => `${label} (${reasons[value]})`)
    .join(', ');

  return (
    <div className="report-summary">
      <span>Şikâyet: {counts}</span>
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        disabled={pending}
        onClick={dismiss}
      >
        Şikâyeti Kapat
      </button>
    </div>
  );
}
