import { useState } from 'react';
import { setBlocking, type Profile } from './api';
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

export function BlockButton({ profile, fallbackToken, className, onChange, onErrors }: Props) {
  const [pending, setPending] = useState(false);

  async function toggle() {
    onErrors([]);
    setPending(true);
    const token = storedToken() ?? fallbackToken;
    const result = await setBlocking(token, profile.username, !profile.blocking);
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
      <i className={profile.blocking ? 'ion-checkmark-round' : 'ion-close-round'} />{' '}
      {profile.blocking ? 'Engeli kaldır' : 'Engelle'}: {profile.username}
    </button>
  );
}
