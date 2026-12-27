import { Link, NavLink } from 'react-router';
import { avatarSrc } from './avatar';
import { READING_LIST_PATH } from './ReadingListPage';
import type { Session } from './session';
import { useTheme } from './theme';

type Props = { session: Session; unreadCount: number };

export function Navbar({ session, unreadCount }: Props) {
  const { theme, toggleTheme } = useTheme();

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
        <ul className="nav navbar-nav pull-xs-right">
          <li className="nav-item">
            <NavLink className="nav-link" to="/" end>
              Ana Sayfa
            </NavLink>
          </li>
          {session.status === 'unauthenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to="/login">
                  Giriş Yap
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/register">
                  Kayıt Ol
                </NavLink>
              </li>
            </>
          )}
          {session.status === 'authenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to="/editor">
                  Yeni Makale
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to={READING_LIST_PATH}>
                  Okuma Listesi
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/notifications">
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
                <NavLink className="nav-link" to="/settings">
                  Ayarlar
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink
                  className="nav-link"
                  to={`/profile/${encodeURIComponent(session.user.username)}`}
                >
                  <img
                    src={avatarSrc(session.user)}
                    className="user-pic"
                    alt=""
                  />
                  {session.user.username}
                </NavLink>
              </li>
            </>
          )}
          <li className="nav-item">
            <button
              className="btn btn-sm btn-outline-secondary theme-toggle"
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              Koyu tema
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
