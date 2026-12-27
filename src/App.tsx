import { useEffect, useState } from 'react';
<<<<<<< HEAD
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router';
=======
import { Navigate, Route, Routes, useMatch, useParams } from 'react-router';
>>>>>>> origin/main
import { ArticlePage } from './ArticlePage';
import { AuthPage } from './AuthPage';
import { hasBottomBar } from './bottomBar';
import { EditorPage } from './EditorPage';
import { HomePage } from './HomePage';
import { Navbar } from './Navbar';
import { NotificationsPage } from './NotificationsPage';
import { ForgotPasswordPage, ResetPasswordPage } from './PasswordPages';
import { ProfilePage, type ProfileTab } from './ProfilePage';
import { READING_LIST_PATH, ReadingListPage } from './ReadingListPage';
import { useReadingAttributes } from './readingPreferences';
import { useSession, type Session } from './session';
import { SettingsPage } from './SettingsPage';
import { useUnreadCount } from './useUnreadCount';

type VersionState =
  | { status: 'loading' }
  | { status: 'ok'; version: string }
  | { status: 'error' };

// `key` slug'a bağlıdır: adres değişince sayfanın formu ve verisi sıfırlanır.
function EditorRoute({ session }: { session: Session }) {
  const { slug } = useParams();
  if (session.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (session.status !== 'authenticated') return null;
  return <EditorPage key={slug ?? ''} slug={slug} user={session.user} />;
}

function ArticleRoute({ session }: { session: Session }) {
  const slug = useParams().slug!;
  const user = session.status === 'authenticated' ? session.user : null;
  const signedOut = session.status === 'unauthenticated';
  return <ArticlePage key={slug} slug={slug} user={user} signedOut={signedOut} />;
}

function ProfileRoute({ session, tab }: { session: Session; tab: ProfileTab }) {
  const username = useParams().username!;
  const user = session.status === 'authenticated' ? session.user : null;
  const signedOut = session.status === 'unauthenticated';
  return (
    <ProfilePage
      key={username}
      username={username}
      user={user}
      signedOut={signedOut}
      tab={tab}
    />
  );
}

export function App() {
  const [state, setState] = useState<VersionState>({ status: 'loading' });
  const { session, signIn, updateUser, signOut } = useSession();
  const unreadCount = useUnreadCount(session);
<<<<<<< HEAD
  const { pathname } = useLocation();
=======
  useReadingAttributes(useMatch('/article/:slug') !== null);
>>>>>>> origin/main

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/version');
        if (!response.ok) throw new Error(`status ${response.status}`);
        const data = await response.json();
        if (typeof data?.version !== 'string') throw new Error('invalid body');
        if (active) setState({ status: 'ok', version: data.version });
      } catch {
        if (active) setState({ status: 'error' });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <Navbar session={session} unreadCount={unreadCount} />
      <Routes>
        <Route path="/" element={<HomePage session={session} />} />
        <Route path="/tag/:tag" element={<HomePage session={session} />} />
        <Route path="/login" element={<AuthPage key="login" mode="login" onSignIn={signIn} />} />
        <Route
          path="/register"
          element={<AuthPage key="register" mode="register" onSignIn={signIn} />}
        />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/settings"
          element={
            session.status === 'authenticated' ? (
              <SettingsPage user={session.user} onUpdate={updateUser} onSignOut={signOut} />
            ) : session.status === 'unauthenticated' ? (
              <Navigate to="/login" replace />
            ) : null
          }
        />
        <Route
          path="/notifications"
          element={
            session.status === 'authenticated' ? (
              <NotificationsPage />
            ) : session.status === 'unauthenticated' ? (
              <Navigate to="/login" replace />
            ) : session.status === 'unavailable' ? (
              <p>İstek tamamlanamadı</p>
            ) : null
          }
        />
        <Route
          path={READING_LIST_PATH}
          element={
            session.status === 'authenticated' ? (
              <ReadingListPage />
            ) : session.status === 'unauthenticated' ? (
              <Navigate to="/login" replace />
            ) : session.status === 'unavailable' ? (
              <p>İstek tamamlanamadı</p>
            ) : null
          }
        />
        <Route path="/editor" element={<EditorRoute session={session} />} />
        <Route path="/editor/:slug" element={<EditorRoute session={session} />} />
        <Route path="/article/:slug" element={<ArticleRoute session={session} />} />
        <Route
          path="/profile/:username"
          element={<ProfileRoute session={session} tab="authored" />}
        />
        <Route
          path="/profile/:username/favorites"
          element={<ProfileRoute session={session} tab="favorites" />}
        />
        <Route
          path="/profile/:username/drafts"
          element={<ProfileRoute session={session} tab="drafts" />}
        />
        <Route path="*" element={null} />
      </Routes>
      <footer className={hasBottomBar(pathname) ? 'with-bottom-bar' : undefined}>
        <div className="container">
          {state.status === 'ok' && <span>{`API ${state.version}`}</span>}
          {state.status === 'error' && <span>API sürümü alınamadı</span>}
        </div>
      </footer>
    </>
  );
}
