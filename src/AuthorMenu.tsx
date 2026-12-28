// Yazarın `Diğer işlemler` menüsü ve silme onay penceresi.
import { useEffect, useRef, useState } from 'react';
import { MoreIcon } from './Icons';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: boolean;
  pinned: boolean;
  commentsClosed: boolean;
  pinning: boolean;
  locking: boolean;
  deleting: boolean;
  onPin: () => void;
  onLockComments: () => void;
  onVersions: () => void;
  // Başarılıysa sayfa değişir; başarısızsa pencere kapanır.
  onDelete: () => Promise<void>;
};

export function AuthorMenu(props: Props) {
  const { open, onOpenChange: setOpen } = props;
  const [confirming, setConfirming] = useState(false);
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

  function choose(action: () => void) {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
    action();
  }

  function closeDialog() {
    setConfirming(false);
    toggle.current?.focus({ preventScroll: true });
  }

  async function confirmDelete() {
    await props.onDelete();
    closeDialog();
  }

  return (
    <div className="article-menu" ref={root}>
      <button
        ref={toggle}
        className="btn btn-sm btn-outline-secondary"
        type="button"
        aria-label="Diğer işlemler"
        title="Diğer işlemler"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreIcon />
      </button>
      {open && (
        <div className="article-menu-panel">
          {!props.draft && (
            <>
              <button type="button" disabled={props.pinning} onClick={() => choose(props.onPin)}>
                {props.pinned ? 'Sabitlemeyi Kaldır' : 'Makaleyi Sabitle'}
              </button>
              <button
                type="button"
                disabled={props.locking}
                onClick={() => choose(props.onLockComments)}
              >
                {props.commentsClosed ? 'Yorumları Aç' : 'Yorumları Kapat'}
              </button>
            </>
          )}
          <button type="button" onClick={() => choose(props.onVersions)}>
            Eski Sürümler
          </button>
          <button
            className="article-menu-danger"
            type="button"
            onClick={() => choose(() => setConfirming(true))}
          >
            Makaleyi Sil
          </button>
        </div>
      )}
      {confirming && (
        <DeleteDialog deleting={props.deleting} onConfirm={confirmDelete} onCancel={closeDialog} />
      )}
    </div>
  );
}

type DialogProps = {
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function DeleteDialog({ deleting, onConfirm, onCancel }: DialogProps) {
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
      aria-labelledby="delete-dialog-title"
      // `Escape`: pencereyi durum kapatır; silme sürerken vazgeçilemez.
      onCancel={(event) => {
        event.preventDefault();
        if (!deleting) onCancel();
      }}
      onClose={onCancel}
    >
      <h2 id="delete-dialog-title">Makale silinsin mi?</h2>
      <p>Yazı 30 gün saklanır, bu sürede geri alabilirsiniz.</p>
      <div className="article-dialog-actions">
        <button
          className="btn btn-outline-danger"
          type="button"
          disabled={deleting}
          onClick={onConfirm}
        >
          Makaleyi Sil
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
