// Ana sayfada oturumlu kullanıcının aramayı kaydetmesi ve kayıtlı aramalarını açıp yönetmesi.
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  createSavedSearch,
  deleteSavedSearch,
  fetchSavedSearches,
  renameSavedSearch,
  setSavedSearchNotify,
  type SavedSearch,
  type SavedSearchInput,
  type SavedSearchListResult,
} from './api';
import { ErrorMessages } from './ErrorMessages';
import { storedToken } from './session';

const NAME_MAX_LENGTH = 50;

type NameFormProps = {
  initialName?: string;
  // Hataları döner; boş liste başarıdır ve formu çağıran kapatır.
  onSave: (name: string) => Promise<string[]>;
  onCancel: () => void;
};

function NameForm({ initialName = '', onSave, onCancel }: NameFormProps) {
  const id = useId();
  const [name, setName] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrors([]);
    setErrors(await onSave(name));
    setPending(false);
  }

  return (
    <form onSubmit={submit}>
      <ErrorMessages errors={errors} />
      <div className="form-group">
        <label htmlFor={id}>Arama adı</label>
        <input
          id={id}
          className="form-control"
          type="text"
          maxLength={NAME_MAX_LENGTH}
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <button className="btn btn-sm btn-primary" type="submit" disabled={pending}>
        Kaydet
      </button>{' '}
      <button className="btn btn-sm btn-outline-secondary" type="button" onClick={onCancel}>
        Vazgeç
      </button>
    </form>
  );
}

function searchPath({ q, period, sort }: SavedSearch) {
  const params = new URLSearchParams({ q });
  if (period) params.set('period', period);
  if (sort) params.set('sort', sort);
  return `/?${params}`;
}

// `q`, `period` ve `sort` ekranda görünen aramadır; arama yoksa `q` tanımsızdır.
type Props = Partial<Pick<SavedSearchInput, 'q' | 'period' | 'sort'>>;

export function SavedSearches({ q, period, sort }: Props) {
  const [list, setList] = useState<SavedSearchListResult | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  // Kaydı süren bildirim kutularının seçilen değeri, arama id'sine göre.
  const [notifying, setNotifying] = useState<Record<number, boolean>>({});

  useEffect(() => {
    let active = true;
    fetchSavedSearches(storedToken() ?? '').then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [reload]);

  // Liste henüz alınmadıysa ya da alınamadıysa değişiklik uygulanmaz, liste yeniden istenir.
  function change(update: (items: SavedSearch[]) => SavedSearch[]) {
    if (!list?.ok) setReload((count) => count + 1);
    else {
      setList((current) =>
        current?.ok ? { ok: true, savedSearches: update(current.savedSearches) } : current,
      );
    }
  }

  async function save(name: string) {
    if (q === undefined) return [];
    const result = await createSavedSearch(storedToken() ?? '', { name, q, period, sort });
    if (!result.ok) return result.errors;
    change((items) => [...items, result.savedSearch]);
    setSaving(false);
    return [];
  }

  async function rename(id: number, name: string) {
    const result = await renameSavedSearch(storedToken() ?? '', id, name);
    if (!result.ok) return result.errors;
    // Yalnızca ad alınır: aynı anda kaydedilen bildirim ayarı eski cevapla ezilmez.
    const { name: saved } = result.savedSearch;
    change((items) => items.map((item) => (item.id === id ? { ...item, name: saved } : item)));
    setRenaming((current) => (current === id ? null : current));
    return [];
  }

  async function remove(id: number) {
    setErrors([]);
    setDeleting((ids) => [...ids, id]);
    const result = await deleteSavedSearch(storedToken() ?? '', id);
    setDeleting((ids) => ids.filter((other) => other !== id));
    if (!result.ok) return setErrors(result.errors);
    // Son arama silinince bölüm kalkar; sonraki kayıtta düzenleme kapalı başlar.
    if (list?.ok && list.savedSearches.every((item) => item.id === id)) setEditing(false);
    change((items) => items.filter((item) => item.id !== id));
  }

  async function setNotify(id: number, notify: boolean) {
    setErrors([]);
    setNotifying((current) => ({ ...current, [id]: notify }));
    const result = await setSavedSearchNotify(storedToken() ?? '', id, notify);
    if (result.ok) {
      const { notify: saved } = result.savedSearch;
      change((items) => items.map((item) => (item.id === id ? { ...item, notify: saved } : item)));
    } else setErrors(['İstek tamamlanamadı']);
    setNotifying((current) => {
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  }

  function toggleEditing() {
    setEditing(!editing);
    setRenaming(null);
    setErrors([]);
  }

  return (
    <>
      {q !== undefined && (
        <div className="save-search">
          {saving ? (
            <NameForm onSave={save} onCancel={() => setSaving(false)} />
          ) : (
            <button
              className="btn btn-sm btn-outline-primary"
              type="button"
              onClick={() => setSaving(true)}
            >
              Aramayı Kaydet
            </button>
          )}
        </div>
      )}
      {list && !list.ok && (
        <div className="saved-searches">
          <p>{list.errors[0]}</p>
        </div>
      )}
      {list?.ok && list.savedSearches.length > 0 && (
        <div className="saved-searches">
          <ErrorMessages errors={errors} />
          <ul>
            {list.savedSearches.map((item) => (
              <li key={item.id}>
                <Link to={searchPath(item)}>{item.name}</Link>
                {editing && (
                  <>
                    <label className="settings-check">
                      <input
                        type="checkbox"
                        checked={notifying[item.id] ?? item.notify}
                        disabled={item.id in notifying}
                        onChange={(event) => setNotify(item.id, event.target.checked)}
                      />
                      <span>Yeni yazı bildirimi</span>
                    </label>
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      type="button"
                      onClick={() => setRenaming(item.id)}
                    >
                      Adını Değiştir
                    </button>
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      type="button"
                      disabled={deleting.includes(item.id)}
                      onClick={() => remove(item.id)}
                    >
                      Sil
                    </button>
                  </>
                )}
                {renaming === item.id && (
                  <NameForm
                    initialName={item.name}
                    onSave={(name) => rename(item.id, name)}
                    onCancel={() => setRenaming(null)}
                  />
                )}
              </li>
            ))}
          </ul>
          <button className="btn btn-sm btn-outline-secondary" type="button" onClick={toggleEditing}>
            {editing ? 'Bitti' : 'Düzenle'}
          </button>
        </div>
      )}
    </>
  );
}
