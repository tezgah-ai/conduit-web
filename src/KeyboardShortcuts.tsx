// Bütün sayfalarda geçerli klavye kısayolları ve kısayolların listesini gösteren pencere.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

const SHORTCUTS = [
  { key: '/', text: 'Aramaya git' },
  { key: 'j', text: 'Sonraki yazıyı seç' },
  { key: 'k', text: 'Önceki yazıyı seç' },
  { key: 'Enter', text: 'Seçili yazıyı aç' },
  { key: '?', text: 'Bu listeyi göster' },
  { key: 'Esc', text: 'Bu listeyi kapat' },
];

const searchInput = () => document.querySelector<HTMLInputElement>('.search-form input[name="q"]');

// Yazı yazılan ya da seçim yapılan öğede tuşlar kendi işini yapar.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input, textarea, select') !== null);

// Odağın içinde olduğu karta göre sonraki (`step` 1) ya da önceki (-1) kartın linkini seçer.
function selectCard(step: 1 | -1) {
  const links = Array.from(document.querySelectorAll<HTMLElement>('.preview-link'));
  const current = links.findIndex((link) =>
    link.closest('.article-preview')?.contains(document.activeElement),
  );
  // Odak bir kartta değilse ilk kart seçilir; uçlarda seçim değişmez.
  const next = current < 0 ? 0 : Math.max(0, Math.min(current + step, links.length - 1));
  const link = links[next];
  if (!link) return;
  link.focus({ preventScroll: true });
  link.scrollIntoView?.({ block: 'nearest' });
}

export function KeyboardShortcuts() {
  const [listOpen, setListOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // `/` ana sayfayı açtırdıysa arama kutusu çizilince odaklanılır.
  const searchPending = useRef(false);

  useEffect(() => {
    if (!searchPending.current) return;
    searchPending.current = false;
    searchInput()?.focus();
  }, [location.key]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.isComposing || event.defaultPrevented || isTyping(event.target)) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : '';
      if (!['/', '?', 'j', 'k'].includes(key)) return;
      if (document.querySelector('dialog:modal')) return;

      if (key === '/') {
        event.preventDefault();
        const input = searchInput();
        if (input) input.focus();
        else {
          searchPending.current = true;
          navigate('/');
        }
      } else if (key === '?') {
        event.preventDefault();
        setListOpen(true);
      } else selectCard(key === 'j' ? 1 : -1);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  return listOpen ? <ShortcutsDialog onClose={() => setListOpen(false)} /> : null;
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Pencere açılmadan önce odakta olan öğe; ilk çizimde okunur.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    closeButton.current?.focus();
  }, []);

  function close() {
    dialog.current?.close();
    opener?.focus({ preventScroll: true });
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="article-dialog"
      aria-labelledby="shortcuts-dialog-title"
      // `Escape`
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={close}
    >
      <h2 id="shortcuts-dialog-title">Klavye kısayolları</h2>
      <dl className="shortcut-list">
        {SHORTCUTS.map(({ key, text }) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="article-dialog-actions">
        <button
          ref={closeButton}
          className="btn btn-outline-secondary"
          type="button"
          onClick={close}
        >
          Kapat
        </button>
      </div>
    </dialog>
  );
}
