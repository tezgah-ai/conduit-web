import { Link, NavLink } from 'react-router';
import { avatarSrc } from './avatar';
import type { Session } from './session';

type Props = { session: Session; unreadCount: number };

export function Navbar({ session, unreadCount }: Props) {
  return (
    <nav className="navbar navbar-light">
      <div className="container">
        <Link className="navbar-brand" to="/">
          conduit
        </Link>
        <ul className="nav navbar-nav pull-xs-right">
          <li className="nav-item">
            <NavLink className="nav-link" to="/" end>
              Home
            </NavLink>
          </li>
          {session.status === 'unauthenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to="/login">
                  Sign in
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/register">
                  Sign up
                </NavLink>
              </li>
            </>
          )}
          {session.status === 'authenticated' && (
            <>
              <li className="nav-item">
                <NavLink className="nav-link" to="/editor">
                  New Article
                </NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/notifications">
                  Notifications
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
                  Settings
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
        </ul>
      </div>
    </nav>
  );
}
