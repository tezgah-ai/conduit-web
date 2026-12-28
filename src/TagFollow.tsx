import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchFollowedTags, setTagFollow } from './api';
import { storedToken } from './session';

type Props = {
  tag: string;
  signedOut: boolean;
};

// Etiket sayfasının takip butonu: takip durumu alınamazsa çizilmez.
export function TagFollow({ tag, signedOut }: Props) {
  const navigate = useNavigate();
  // Ziyaretçinin takibi yoktur; durum yalnızca oturum sahibi için istenir.
  const [following, setFollowing] = useState<boolean | null>(signedOut ? false : null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (signedOut) return;
    const token = storedToken();
    // Token yoksa istek gönderilmez: buton giriş sayfasına götürür.
    if (!token) {
      setFollowing(false);
      return;
    }
    let active = true;
    fetchFollowedTags(token).then((result) => {
      if (active && result.ok) setFollowing(result.tags.includes(tag));
    });
    return () => {
      active = false;
    };
  }, [tag, signedOut]);

  if (following === null) return null;

  async function toggle() {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    setErrors([]);
    setPending(true);
    const result = await setTagFollow(token, tag, !following);
    if (result.ok) {
      setFollowing(result.following);
    } else {
      setErrors(result.errors);
    }
    setPending(false);
  }

  return (
    <div className="tag-follow">
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        disabled={pending}
        onClick={toggle}
      >
        {following ? `Takibi bırak: ${tag}` : `Takip et: ${tag}`}
      </button>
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
