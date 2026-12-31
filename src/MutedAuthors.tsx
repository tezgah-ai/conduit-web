// Ayarlar sayfasındaki `Sessize alınan yazarlar` listesi.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchMutedAuthors, setAuthorMute, type AuthorListResult } from './api';
import { storedToken } from './session';

export function MutedAuthors({ token }: { token: string }) {
  // null: liste henüz gelmedi.
  const [list, setList] = useState<AuthorListResult | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // İsteği süren yazarlar.
  const [busy, setBusy] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchMutedAuthors(storedToken() ?? token).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, []);

  // Başarılıysa yazar listeden çıkar.
  async function unmute(username: string) {
    setErrors([]);
    setBusy((current) => [...current, username]);
    const result = await setAuthorMute(storedToken() ?? token, username, false);
    if (result.ok) {
      setList((current) =>
        current?.ok
          ? { ok: true, authors: current.authors.filter((name) => name !== username) }
          : current,
      );
    } else {
      setErrors(result.errors);
    }
    setBusy((current) => current.filter((name) => name !== username));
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
      {list.ok && list.authors.length === 0 && <p>Sessize aldığınız yazar yok</p>}
      {list.ok &&
        list.authors.map((username) => (
          <div className="muted-author" key={username}>
            <Link to={`/profile/${encodeURIComponent(username)}`}>{username}</Link>
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={busy.includes(username)}
              onClick={() => unmute(username)}
            >
              Sessizden çıkar: {username}
            </button>
          </div>
        ))}
    </>
  );
}
