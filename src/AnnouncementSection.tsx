import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  createAnnouncement,
  deleteAnnouncement,
  fetchLatestAnnouncement,
  type Announcement,
} from './api';
import { formatDate } from './format';
import { storedToken } from './session';

type Props = {
  username: string;
  // Oturum sahibinin username'i; oturum değişince duyuru yeniden okunur.
  viewer: string | undefined;
  // Yalnızca kendi profilinde verilir: yazma alanı ve silme butonu onunla açılır.
  ownToken: string | undefined;
};

// Profildeki son duyuru ve sahibinin yayımlama formu.
export function AnnouncementSection({ username, viewer, ownToken }: Props) {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  // Yayımlama ya da silmeden önce başlayan okumanın cevabı artık eskidir.
  const writes = useRef(0);

  useEffect(() => {
    let active = true;
    const writesAtStart = writes.current;
    fetchLatestAnnouncement(username, storedToken()).then((result) => {
      if (active && writes.current === writesAtStart) setAnnouncement(result);
    });
    return () => {
      active = false;
    };
  }, [username, viewer]);

  async function publish(event: FormEvent, token: string) {
    event.preventDefault();
    setErrors([]);
    setPending(true);
    const result = await createAnnouncement(storedToken() ?? token, text);
    if (result.ok) {
      writes.current += 1;
      setAnnouncement(result.announcement);
      setText('');
    } else {
      setErrors(result.errors);
    }
    setPending(false);
  }

  async function remove(token: string, id: number) {
    setErrors([]);
    setPending(true);
    const result = await deleteAnnouncement(storedToken() ?? token, id);
    if (result.ok) {
      writes.current += 1;
      setAnnouncement(null);
    } else {
      setErrors(result.errors);
    }
    setPending(false);
  }

  return (
    <>
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {ownToken && (
        <form className="announcement-form" onSubmit={(event) => publish(event, ownToken)}>
          <textarea
            className="form-control"
            name="announcement"
            aria-label="Duyuru"
            rows={3}
            value={text}
            readOnly={pending}
            onChange={(event) => setText(event.target.value)}
          />
          <p>24 saatte bir duyuru yazabilirsiniz; silmek bu hakkı geri vermez.</p>
          <button className="btn btn-sm btn-primary" type="submit" disabled={pending}>
            Duyuru Yayımla
          </button>
        </form>
      )}
      {announcement && (
        <div className="announcement">
          <p className="announcement-body">{announcement.body}</p>
          <time dateTime={announcement.createdAt}>{formatDate(announcement.createdAt)}</time>
          {ownToken && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={pending}
              onClick={() => remove(ownToken, announcement.id)}
            >
              Duyuruyu Sil
            </button>
          )}
        </div>
      )}
    </>
  );
}
