import { useState } from 'react';
import { setAuthorMute, type Profile } from './api';
import { storedToken } from './session';

type Props = {
  profile: Profile;
  // Sekmede token kalmadıysa oturumun token'ı kullanılır.
  fallbackToken: string;
  className: string;
  // Sunucunun döndürdüğü profil; yalnızca istek başarılıysa çağrılır.
  onChange: (profile: Profile) => void;
  onErrors: (errors: string[]) => void;
};

export function MuteButton({ profile, fallbackToken, className, onChange, onErrors }: Props) {
  const [pending, setPending] = useState(false);

  async function toggle() {
    onErrors([]);
    setPending(true);
    const token = storedToken() ?? fallbackToken;
    const result = await setAuthorMute(token, profile.username, !profile.muted);
    if (result.ok) {
      onChange(result.profile);
    } else {
      onErrors(result.errors);
    }
    setPending(false);
  }

  return (
    <button
      className={`btn btn-sm btn-outline-secondary ${className}`}
      type="button"
      disabled={pending}
      onClick={toggle}
    >
      {profile.muted ? 'Sessizden çıkar' : 'Sessize al'}: {profile.username}
    </button>
  );
}
