// Ayarlar sayfasındaki `Susturulan etiketler` listesi.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchMutedTags, setTagMute, type TagListResult } from './api';
import { storedToken } from './session';

export function MutedTags({ token }: { token: string }) {
  // null: liste henüz gelmedi.
  const [list, setList] = useState<TagListResult | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // İsteği süren etiketler.
  const [busy, setBusy] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchMutedTags(storedToken() ?? token).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, []);

  // Başarılıysa etiket listeden çıkar.
  async function unmute(tag: string) {
    setErrors([]);
    setBusy((current) => [...current, tag]);
    const result = await setTagMute(storedToken() ?? token, tag, false);
    if (result.ok) {
      setList((current) =>
        current?.ok ? { ok: true, tags: current.tags.filter((name) => name !== tag) } : current,
      );
    } else {
      setErrors(result.errors);
    }
    setBusy((current) => current.filter((name) => name !== tag));
  }

  if (list === null) return null;
  const messages = list.ok ? errors : list.errors;

  return (
    <>
      {messages.length > 0 && (
        <ul className="error-messages">
          {messages.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {list.ok && list.tags.length === 0 && <p>Susturduğunuz etiket yok</p>}
      {list.ok &&
        list.tags.map((tag) => (
          <div className="muted-tag" key={tag}>
            <Link to={`/tag/${encodeURIComponent(tag)}`}>{tag}</Link>
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={busy.includes(tag)}
              onClick={() => unmute(tag)}
            >
              Susturmayı kaldır: {tag}
            </button>
          </div>
        ))}
    </>
  );
}
