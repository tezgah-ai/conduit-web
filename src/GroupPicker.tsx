// Profil sayfasındaki `Gruba Ekle` düğmesi ve paneli.
import { useEffect, useRef, useState } from 'react';
import { createGroup, fetchGroups, setGroupAuthor, type FollowGroup } from './api';
import { ErrorMessages } from './ErrorMessages';
import { NewListForm } from './NewListForm';
import { storedToken } from './session';

export function GroupPicker({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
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
  }, [open]);

  return (
    <div className="group-picker" ref={root}>
      <button
        ref={toggle}
        className="btn btn-sm btn-outline-secondary action-btn"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Gruba Ekle: {username}
      </button>
      {open && <GroupPanel username={username} />}
    </div>
  );
}

// Panel her açılışta grupları yeniden alır.
function GroupPanel({ username }: { username: string }) {
  const [groups, setGroups] = useState<FollowGroup[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // İsteği süren gruplar.
  const [busy, setBusy] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchGroups(storedToken() ?? '').then((result) => {
      if (!active) return;
      if (result.ok) setGroups(result.groups);
      else setErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, []);

  function mark(id: number, included: boolean) {
    setGroups(
      (current) =>
        current?.map((group) => {
          if (group.id !== id) return group;
          const others = group.authors.filter((author) => author !== username);
          return { ...group, authors: included ? [...others, username] : others };
        }) ?? null,
    );
  }

  // Kutu hemen değişir; istek başarısızsa eski hâline döner.
  async function setIncluded(id: number, included: boolean) {
    setErrors([]);
    setBusy((current) => [...current, id]);
    mark(id, included);
    const result = await setGroupAuthor(storedToken() ?? '', id, username, included);
    if (!result.ok) {
      mark(id, !included);
      setErrors(result.errors);
    }
    setBusy((current) => current.filter((item) => item !== id));
  }

  // Yeni gruba profildeki yazar da eklenir.
  async function create(name: string) {
    setErrors([]);
    const result = await createGroup(storedToken() ?? '', name);
    if (!result.ok) {
      setErrors(result.errors);
      return false;
    }
    setGroups((current) => [...(current ?? []), result.group]);
    void setIncluded(result.group.id, true);
    return true;
  }

  return (
    <div className="group-picker-panel">
      {groups && (
        <div className="list-picker-options">
          {groups.map((group) => (
            <label key={group.id}>
              <input
                type="checkbox"
                checked={group.authors.includes(username)}
                disabled={busy.includes(group.id)}
                onChange={(event) => setIncluded(group.id, event.target.checked)}
              />
              <span>{group.name}</span>
            </label>
          ))}
        </div>
      )}
      <ErrorMessages errors={errors} />
      {groups && <NewListForm label="Yeni grup adı" onCreate={create} />}
    </div>
  );
}
