// İşlem çubuğundaki `Listeye Ekle` düğmesi ve paneli.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { createList, fetchLists, setListArticle, type ReadingList } from './api';
import { ErrorMessages } from './ErrorMessages';
import { AddToListIcon } from './Icons';
import { NewListForm } from './NewListForm';
import { storedToken } from './session';

type Props = {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function AddToList({ slug, open, onOpenChange: setOpen }: Props) {
  const navigate = useNavigate();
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

  function press() {
    if (!storedToken()) {
      navigate('/login');
      return;
    }
    setOpen(!open);
  }

  return (
    <div className="list-picker" ref={root}>
      <button
        ref={toggle}
        className="btn btn-sm btn-outline-secondary"
        type="button"
        title="Listeye Ekle"
        aria-expanded={open}
        onClick={press}
      >
        <AddToListIcon />
        <span className="visually-hidden">Listeye Ekle</span>
      </button>
      {open && <ListPanel slug={slug} />}
    </div>
  );
}

// Panel her açılışta listeleri yeniden alır.
function ListPanel({ slug }: { slug: string }) {
  const [lists, setLists] = useState<ReadingList[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // İsteği süren listeler.
  const [busy, setBusy] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchLists(storedToken() ?? '', slug).then((result) => {
      if (!active) return;
      if (result.ok) setLists(result.lists);
      else setErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  function mark(id: number, hasArticle: boolean) {
    setLists(
      (current) =>
        current?.map((list) => (list.id === id ? { ...list, hasArticle } : list)) ?? null,
    );
  }

  // Kutu hemen değişir; istek başarısızsa eski hâline döner.
  async function setIncluded(id: number, included: boolean) {
    setErrors([]);
    setBusy((current) => [...current, id]);
    mark(id, included);
    const result = await setListArticle(storedToken() ?? '', id, slug, included);
    if (!result.ok) {
      mark(id, !included);
      setErrors(result.errors);
    }
    setBusy((current) => current.filter((item) => item !== id));
  }

  // Yeni listeye açık olan yazı da eklenir.
  async function create(name: string) {
    setErrors([]);
    const result = await createList(storedToken() ?? '', name);
    if (!result.ok) {
      setErrors(result.errors);
      return false;
    }
    setLists((current) => [...(current ?? []), { ...result.list, hasArticle: false }]);
    void setIncluded(result.list.id, true);
    return true;
  }

  return (
    <div className="list-picker-panel">
      {lists && (
        <div className="list-picker-options">
          {lists.map((list) => (
            <label key={list.id}>
              <input
                type="checkbox"
                checked={list.hasArticle ?? false}
                disabled={busy.includes(list.id)}
                onChange={(event) => setIncluded(list.id, event.target.checked)}
              />
              <span>{list.name}</span>
            </label>
          ))}
        </div>
      )}
      <ErrorMessages errors={errors} />
      {lists && <NewListForm onCreate={create} />}
    </div>
  );
}
