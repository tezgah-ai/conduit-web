// Silme onayı penceresi; liste ve grup sayfaları kullanır.
import { useEffect, useId, useRef } from 'react';

type Props = {
  title: string;
  text: string;
  confirmLabel: string;
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function DeleteDialog({ title, text, confirmLabel, deleting, onConfirm, onCancel }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    // Enter'a yanlışlıkla basmak silmesin.
    cancel.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="article-dialog"
      aria-labelledby={titleId}
      // `Escape`: pencereyi durum kapatır; silme sürerken vazgeçilemez.
      onCancel={(event) => {
        event.preventDefault();
        if (!deleting) onCancel();
      }}
      onClose={onCancel}
    >
      <h2 id={titleId}>{title}</h2>
      <p>{text}</p>
      <div className="article-dialog-actions">
        <button
          className="btn btn-outline-danger"
          type="button"
          disabled={deleting}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
        <button
          ref={cancel}
          className="btn btn-outline-secondary"
          type="button"
          disabled={deleting}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </dialog>
  );
}
