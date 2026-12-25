import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchProfile, type ProfileLookup, type User } from './api';
import { FollowButton } from './FollowButton';
import { Feed, readPage } from './HomePage';
import { storedToken } from './session';

type Props = {
  username: string;
  user: User | null;
  // Oturum henüz yüklenirken ya da alınamadığında ne takip düğmesi ne de ayar linki gösterilir.
  signedOut: boolean;
  // true ise kullanıcının yazdıkları yerine favori makaleleri listelenir.
  favorites: boolean;
};

export function ProfilePage({ username, user, signedOut, favorites }: Props) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const [lookup, setLookup] = useState<ProfileLookup | { status: 'loading' }>({
    status: 'loading',
  });
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchProfile(username, storedToken()).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [username]);

  if (lookup.status === 'loading') return null;
  if (lookup.status !== 'ok') {
    return (
      <div className="profile-page">
        <div className="container page">
          <p>{lookup.status === 'not-found' ? 'Profile not found' : lookup.message}</p>
        </div>
      </div>
    );
  }

  const { profile } = lookup;
  const path = `/profile/${encodeURIComponent(username)}`;
  const favoritesPath = `${path}/favorites`;
  const own = user?.username === profile.username;

  return (
    <div className="profile-page">
      <div className="user-info">
        <div className="container">
          <div className="row">
            <div className="col-xs-12 col-md-10 offset-md-1">
              <img src={profile.image || '/default-avatar.svg'} className="user-img" alt="" />
              <h4>{profile.username}</h4>
              <p>{profile.bio}</p>
              {errors.length > 0 && (
                <ul className="error-messages">
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              {own ? (
                <Link className="btn btn-sm btn-outline-secondary action-btn" to="/settings">
                  <i className="ion-gear-a" /> Edit Profile Settings
                </Link>
              ) : (
                (user || signedOut) && (
                  <FollowButton
                    author={profile}
                    className="action-btn"
                    onChange={(following) =>
                      setLookup({ status: 'ok', profile: { ...profile, following } })
                    }
                    onErrors={setErrors}
                  />
                )
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="container">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1">
            <div className="articles-toggle">
              <ul className="nav nav-pills outline-active">
                <li className="nav-item">
                  <Link className={favorites ? 'nav-link' : 'nav-link active'} to={path}>
                    My Articles
                  </Link>
                </li>
                <li className="nav-item">
                  <Link className={favorites ? 'nav-link active' : 'nav-link'} to={favoritesPath}>
                    Favorited Articles
                  </Link>
                </li>
              </ul>
            </div>
            <Feed
              key={JSON.stringify([favorites, page])}
              author={favorites ? undefined : username}
              favorited={favorites ? username : undefined}
              path={favorites ? favoritesPath : path}
              page={page}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
