import { Fragment, useEffect, useState, type CSSProperties } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { AnnouncementSection } from './AnnouncementSection';
import { fetchProfile, type Profile, type ProfileLookup, type User } from './api';
import { avatarSrc } from './avatar';
import { BlockButton } from './BlockButton';
import { paletteOf } from './channelArt';
import { ChannelCover } from './ChannelCover';
import { FollowButton } from './FollowButton';
import { GroupPicker } from './GroupPicker';
import { Feed, readPage } from './HomePage';
import { MuteButton } from './MuteButton';
import { AskQuestion, ProfileQuestions } from './ProfileQuestions';
import { STATS_PATH } from './paths';
import { storedToken } from './session';
import { TopArticles } from './TopArticles';
import { readYear, YearFilter } from './YearFilter';

export type ProfileTab = 'authored' | 'favorites' | 'drafts';

type Props = {
  username: string;
  user: User | null;
  // Oturum henüz yüklenirken ya da alınamadığında ne takip düğmesi ne de ayar linki gösterilir.
  signedOut: boolean;
  // Listelenen makaleler: kullanıcının yazdıkları, favorileri ya da taslakları.
  tab: ProfileTab;
};

export function ProfilePage({ username, user, signedOut, tab }: Props) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  // Yıl seçimi yalnızca `Makaleler` sekmesindedir.
  const year = tab === 'authored' ? readYear(searchParams.get('year')) : undefined;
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
          <p>{lookup.status === 'not-found' ? 'Profil bulunamadı' : lookup.message}</p>
        </div>
      </div>
    );
  }

  const { profile } = lookup;
  const path = `/profile/${encodeURIComponent(username)}`;
  const favoritesPath = `${path}/favorites`;
  const draftsPath = `${path}/drafts`;
  const own = user?.username === profile.username;
  const authoredPath = year === undefined ? path : `${path}?year=${year}`;
  const listPath = { authored: authoredPath, favorites: favoritesPath, drafts: draftsPath }[tab];
  const linkClass = (name: ProfileTab) => (tab === name ? 'nav-link active' : 'nav-link');

  const updateProfile = (next: Profile) => {
    const { following, followersCount, blocking, muted, commonFollowers } = next;
    setLookup({
      status: 'ok',
      profile: { ...profile, following, followersCount, blocking, muted, commonFollowers },
    });
  };
  const common = user && !own ? profile.commonFollowers : undefined;

  const [background, channel, highlight, text] = paletteOf(profile.username);
  const colors = {
    '--cb': background,
    '--cp': channel,
    '--ch': highlight,
    '--ct': text,
  } as CSSProperties;

  // Taslaklar yalnızca sahibine açıktır.
  if (tab === 'drafts' && (signedOut || (user && !own))) {
    return <Navigate to={path} replace />;
  }

  return (
    <div className="profile-page">
      <div className="user-info" style={colors}>
        <div className="profile-band">
          <div className="profile-info">
            <img src={avatarSrc(profile)} className="user-img" alt="" />
            <h4>{profile.username}</h4>
            <p>{profile.bio}</p>
            {profile.links && profile.links.length > 0 && (
              <ul className="profile-links">
                {profile.links.map((link, index) => (
                  <li key={index}>
                    <a href={link.url} rel="noopener noreferrer nofollow">
                      {link.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <p className="followers-count">Takipçi: {profile.followersCount}</p>
            {common && common.count > 0 && (
              <p className="common-followers">
                Takip ettiklerinizden {common.count} kişi takip ediyor:{' '}
                {common.usernames.map((name, index) => (
                  <Fragment key={name}>
                    {index > 0 && ', '}
                    <Link to={`/profile/${encodeURIComponent(name)}`}>{name}</Link>
                  </Fragment>
                ))}
              </p>
            )}
            {errors.length > 0 && (
              <ul className="error-messages">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            <div className="profile-actions">
              {own ? (
                <>
                  <Link className="btn btn-sm btn-outline-secondary action-btn" to="/settings">
                    <i className="ion-gear-a" /> Profil Ayarlarını Düzenle
                  </Link>
                  <Link className="btn btn-sm btn-outline-secondary action-btn" to={STATS_PATH}>
                    İstatistikler
                  </Link>
                </>
              ) : (
                <>
                  {(user || signedOut) && !profile.blocking && (
                    <FollowButton
                      author={profile}
                      className="action-btn"
                      onChange={updateProfile}
                      onErrors={setErrors}
                    />
                  )}
                  {user && profile.following && !profile.blocking && (
                    <GroupPicker username={profile.username} />
                  )}
                  {user && (
                    <MuteButton
                      profile={profile}
                      fallbackToken={user.token}
                      className="action-btn"
                      onChange={updateProfile}
                      onErrors={setErrors}
                    />
                  )}
                  {user && (
                    <BlockButton
                      profile={profile}
                      fallbackToken={user.token}
                      className="action-btn"
                      onChange={updateProfile}
                      onErrors={setErrors}
                    />
                  )}
                </>
              )}
            </div>
          </div>
          <ChannelCover seed={profile.username} />
        </div>
      </div>
      <div className="container">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <div className="articles-toggle">
              <ul className="nav nav-pills outline-active">
                <li className="nav-item">
                  <Link className={linkClass('authored')} to={path}>
                    Makaleler
                  </Link>
                </li>
                <li className="nav-item">
                  <Link className={linkClass('favorites')} to={favoritesPath}>
                    Favori Makaleler
                  </Link>
                </li>
                {own && (
                  <li className="nav-item">
                    <Link className={linkClass('drafts')} to={draftsPath}>
                      Taslaklar
                    </Link>
                  </li>
                )}
              </ul>
            </div>
            {user && !own && !profile.blocking && profile.acceptsQuestions && (
              <AskQuestion key={`ask-${username}`} author={profile.username} token={user.token} />
            )}
            {/* Sekmelerin altındadır: form, sekmeleri telefonda ilk ekrandan itmez. */}
            <AnnouncementSection
              username={profile.username}
              viewer={user?.username}
              ownToken={own ? user?.token : undefined}
            />
            <ProfileQuestions
              key={`questions-${username}`}
              author={profile.username}
              ownToken={own ? user?.token : undefined}
              showAnswered={tab === 'authored'}
            />
            {tab === 'authored' && (
              <YearFilter key={username} username={username} path={path} selected={year} />
            )}
            {tab === 'authored' && year === undefined && page === 1 && (
              <TopArticles key={`top-${username}`} username={username} />
            )}
            {/* Taslaklar, profilin oturum sahibine ait olduğu belli olmadan istenmez. */}
            {(tab !== 'drafts' || own) && (
              <Feed
                key={JSON.stringify([tab, page, year])}
                author={tab === 'authored' ? username : undefined}
                favorited={tab === 'favorites' ? username : undefined}
                drafts={tab === 'drafts'}
                year={year}
                pinnedFirst={tab === 'authored' ? true : undefined}
                path={listPath}
                page={page}
                authorBelow
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
