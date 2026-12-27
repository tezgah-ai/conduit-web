import { Link, NavLink, useLocation } from 'react-router';
import { avatarSrc } from './avatar';
<<<<<<< HEAD
import { hasBottomBar, useBottomBarHidden, useNarrowScreen } from './bottomBar';
import { READING_LIST_PATH } from './ReadingListPage';
=======
import { READING_LIST_PATH } from './paths';
>>>>>>> origin/main
import type { Session } from './session';
import { useTheme } from './theme';

type Props = { session: Session; unreadCount: number };

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  login: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
  register: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6',
  readingList: 'M6 3h12v18l-6-4-6 4z',
  editor: 'M4 20h4L20 8l-4-4L4 16zM14 6l4 4',
  notifications: 'M6 17V10a6 6 0 0112 0v7M4 17h16M10 21h4',
  settings:
    'M4 7h9M19 7h1M4 17h1M11 17h9M16 4a3 3 0 100 6 3 3 0 000-6zM8 14a3 3 0 100 6 3 3 0 000-6z',
  theme: 'M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z',
};

// Simgeler süstür: link ve butonların adı yanlarındaki yazıdır.
function Icon({ path }: { path: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}

export function Navbar({ session, unreadCount }: Props) {
  const { theme, toggleTheme } = useTheme();
  const { pathname, key } = useLocation();
  const narrow = useNarrowScreen();
  const { hidden, show } = useBottomBarHidden(key, narrow && hasBottomBar(pathname));
  const tabsClass = [
    'nav navbar-nav navbar-tabs',
    !hasBottomBar(pathname) && 'no-bar',
    hidden && 'away',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <nav className="navbar navbar-light">
      <div className="container">
        <Link className="navbar-brand" to="/">
          {/* docs/design/kanal.html'deki kanal işareti; linkin adı yazıdan gelir. */}
          <svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true">
            <path d="M37 9H22A11 11 0 0022 31H37" />
            <path d="M37 20H24" stroke="#e8502f" />
          </svg>
          conduit
        </Link>
        {/* Sayfa linkleri: geniş ekranda üstte, dar ekranda alttaki sabit çubukta. */}
        <ul className={tabsClass} onFocus={show}>
          <li className="nav-item">
            <NavLink className="nav-link" to="/" end>
              <Icon path={ICONS.home} />
              Ana Sayfa
            </NavLink>
          </li>
          {session.status === 'unauthenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to="/login">
                  <Icon path={ICONS.login} />
                  Giriş Yap
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/register">
                  <Icon path={ICONS.register} />
                  Kayıt Ol
                </NavLink>
              </li>
            </>
          )}
          {session.status === 'authenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to={READING_LIST_PATH}>
                  <Icon path={ICONS.readingList} />
                  Okuma Listesi
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/editor">
                  <Icon path={ICONS.editor} />
                  Yeni Makale
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/notifications">
                  <Icon path={ICONS.notifications} />
                  Bildirimler
                  {unreadCount > 0 && (
                    <>
                      {' '}
                      <span className="notification-count tag-pill tag-default">{unreadCount}</span>
                    </>
                  )}
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink
                  className="nav-link"
                  to={`/profile/${encodeURIComponent(session.user.username)}`}
                >
                  <img src={avatarSrc(session.user)} className="user-pic" alt="" />
                  {/* Hangisinin görüneceğini stil dosyası seçer; gizli olan ada da girmez. */}
                  <span className="nav-username">{session.user.username}</span>
                  <span className="nav-profile-label">Profil</span>
                </NavLink>
              </li>
            </>
          )}
        </ul>
        <ul className="nav navbar-nav navbar-tools">
          {session.status === 'authenticated' && (
            <li className="nav-item">
              <NavLink className="nav-link nav-tool" to="/settings" title="Ayarlar">
                <Icon path={ICONS.settings} />
                <span className="visually-hidden">Ayarlar</span>
              </NavLink>
            </li>
          )}
          <li className="nav-item">
            <button
              className="btn btn-sm btn-outline-secondary theme-toggle"
              type="button"
              title="Koyu tema"
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              <Icon path={ICONS.theme} />
              <span className="visually-hidden">Koyu tema</span>
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
