import { useState } from 'react';
import { useNavigate } from 'react-router';
import { setFollowing, type Author, type Profile } from './api';
import { storedToken } from './session';

type Props = {
  author: Author;
  className: string;
  // Sunucunun döndürdüğü profil; yalnızca istek başarılıysa çağrılır.
  onChange: (profile: Profile) => void;
  onErrors: (errors: string[]) => void;
};

export function FollowButton({ author, className, onChange, onErrors }: Props) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function toggle() {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    onErrors([]);
    setPending(true);
    const result = await setFollowing(token, author.username, !author.following);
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
      <i className={author.following ? 'ion-minus-round' : 'ion-plus-round'} />{' '}
      {author.following ? 'Takibi bırak' : 'Takip et'}: {author.username}
    </button>
  );
}
