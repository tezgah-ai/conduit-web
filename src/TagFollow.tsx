import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchFollowedTags, fetchMutedTags, setTagFollow, setTagMute } from './api';
import { storedToken } from './session';

type Props = {
  tag: string;
  signedOut: boolean;
};

// Etiket sayfasının takip ve susturma butonları: durumu alınamayan buton çizilmez.
export function TagFollow({ tag, signedOut }: Props) {
  const navigate = useNavigate();
  // Ziyaretçinin takibi ve susturması yoktur; durum yalnızca oturum sahibi için istenir.
  const [following, setFollowing] = useState<boolean | null>(signedOut ? false : null);
  const [muted, setMuted] = useState<boolean | null>(signedOut ? false : null);
  // Bir istek sürerken iki buton da kapalıdır: biri ötekinin durumunu değiştirir.
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (signedOut) return;
    const token = storedToken();
    // Token yoksa istek gönderilmez: butonlar giriş sayfasına götürür.
    if (!token) {
      setFollowing(false);
      setMuted(false);
      return;
    }
    let active = true;
    // Geç gelen liste, bu arada bir işlemle belli olan durumu ezmez.
    fetchFollowedTags(token).then((result) => {
      if (active && result.ok) setFollowing((current) => current ?? result.tags.includes(tag));
    });
    fetchMutedTags(token).then((result) => {
      if (active && result.ok) setMuted((current) => current ?? result.tags.includes(tag));
    });
    return () => {
      active = false;
    };
  }, [tag, signedOut]);

  if (following === null && muted === null) return null;

  async function run(request: (token: string) => Promise<void>) {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    setErrors([]);
    setPending(true);
    await request(token);
    setPending(false);
  }

  // Takip etmek susturmayı kaldırır.
  const toggleFollow = () =>
    run(async (token) => {
      const result = await setTagFollow(token, tag, !following);
      if (!result.ok) return setErrors(result.errors);
      setFollowing(result.following);
      if (result.following) setMuted(false);
    });

  // Susturmak takibi bırakır.
  const toggleMute = () =>
    run(async (token) => {
      const result = await setTagMute(token, tag, !muted);
      if (!result.ok) return setErrors(result.errors);
      setMuted(result.muted);
      if (result.muted) setFollowing(false);
    });

  return (
    <div className="tag-follow">
      {following !== null && (
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={pending}
          onClick={toggleFollow}
        >
          {following ? `Takibi bırak: ${tag}` : `Takip et: ${tag}`}
        </button>
      )}
      {muted !== null && (
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={pending}
          onClick={toggleMute}
        >
          {muted ? `Susturmayı kaldır: ${tag}` : `Sustur: ${tag}`}
        </button>
      )}
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
