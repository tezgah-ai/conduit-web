import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchSeriesFollow, setSeriesFollow } from './api';
import { storedToken } from './session';

type Props = {
  slug: string;
  signedOut: boolean;
  onErrors: (errors: string[]) => void;
};

// Seri takip butonu ve açıklaması: takip durumu alınamazsa ikisi de çizilmez.
export function SeriesFollow({ slug, signedOut, onErrors }: Props) {
  const navigate = useNavigate();
  // Ziyaretçinin takibi yoktur; durum yalnızca oturum sahibi için istenir.
  const [following, setFollowing] = useState<boolean | null>(signedOut ? false : null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const token = storedToken();
    if (signedOut || !token) return;
    let active = true;
    fetchSeriesFollow(slug, token).then((result) => {
      if (active && result.ok) setFollowing(result.following);
    });
    return () => {
      active = false;
    };
  }, [slug, signedOut]);

  if (following === null) return null;

  async function toggle() {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    onErrors([]);
    setPending(true);
    const result = await setSeriesFollow(token, slug, !following);
    if (result.ok) {
      setFollowing(result.following);
    } else {
      onErrors(result.errors);
    }
    setPending(false);
  }

  return (
    <div className="series-follow">
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        disabled={pending}
        onClick={toggle}
      >
        {following ? 'Seriyi takibi bırak' : 'Seriyi takip et'}
      </button>
      <span className="series-follow-hint">Yeni yazı çıkınca bildirim gelir</span>
    </div>
  );
}
