<<<<<<< HEAD
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useMatch, useParams } from 'react-router';
import { ArticlePage } from './ArticlePage';
import { AuthPage } from './AuthPage';
import { hasBottomBar } from './bottomBar';
import { EditorPage } from './EditorPage';
=======
import { lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useMatch, useParams } from 'react-router';
import { LoadableArticlePage } from './articlePageLoader';
>>>>>>> origin/main
import { HomePage } from './HomePage';
import { Navbar } from './Navbar';
import { PageErrorBoundary, PageLoading } from './PageBoundary';
import { READING_LIST_PATH } from './paths';
import type { ProfileTab } from './ProfilePage';
import { useReadingAttributes } from './readingPreferences';
import { useSession, type Session } from './session';
import { useUnreadCount } from './useUnreadCount';

// `HomePage` dışındaki sayfaların kodu o sayfa açılırken indirilir.
const AuthPage = lazy(async () => ({ default: (await import('./AuthPage')).AuthPage }));
const EditorPage = lazy(async () => ({ default: (await import('./EditorPage')).EditorPage }));
const NotificationsPage = lazy(async () => ({
  default: (await import('./NotificationsPage')).NotificationsPage,
}));
const ForgotPasswordPage = lazy(async () => ({
  default: (await import('./PasswordPages')).ForgotPasswordPage,
}));
const ResetPasswordPage = lazy(async () => ({
  default: (await import('./PasswordPages')).ResetPasswordPage,
}));
const ProfilePage = lazy(async () => ({ default: (await import('./ProfilePage')).ProfilePage }));
const ReadingListPage = lazy(async () => ({
  default: (await import('./ReadingListPage')).ReadingListPage,
}));
const SettingsPage = lazy(async () => ({ default: (await import('./SettingsPage')).SettingsPage }));

type VersionState =
  | { status: 'loading' }
  | { status: 'ok'; version: string }
  | { status: 'error' };

// `key` slug'a bağlıdır: adres değişince sayfanın formu ve verisi sıfırlanır.
function EditorRoute({ session }: { session: Session }) {
  const { slug } = useParams();
  if (session.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (session.status !== 'authenticated') return null;
  return (
    <PageLoading key="editor">
      <EditorPage key={slug ?? ''} slug={slug} user={session.user} />
    </PageLoading>
  );
}

function ArticleRoute({ session }: { session: Session }) {
  const slug = useParams().slug!;
  const user = session.status === 'authenticated' ? session.user : null;
  const signedOut = session.status === 'unauthenticated';
  return (
    <PageLoading key="article">
      <LoadableArticlePage key={slug} slug={slug} user={user} signedOut={signedOut} />
    </PageLoading>
  );
}

function ProfileRoute({ session, tab }: { session: Session; tab: ProfileTab }) {
  const username = useParams().username!;
  const user = session.status === 'authenticated' ? session.user : null;
  const signedOut = session.status === 'unauthenticated';
  return (
    <PageLoading key="profile">
      <ProfilePage
        key={username}
        username={username}
        user={user}
        signedOut={signedOut}
        tab={tab}
      />
    </PageLoading>
  );
}

export function App() {
  const [state, setState] = useState<VersionState>({ status: 'loading' });
  const { session, signIn, updateUser, signOut } = useSession();
  const { unreadCount, markAllRead } = useUnreadCount(session);
<<<<<<< HEAD
  const { pathname } = useLocation();
=======
  const location = useLocation();
>>>>>>> origin/main
  useReadingAttributes(useMatch('/article/:slug') !== null);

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
<<<<<<< HEAD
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
              <NotificationsPage onListSettled={markAllRead} />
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
=======
      <PageErrorBoundary resetKey={location.key}>
        <Routes>
          <Route path="/" element={<HomePage session={session} />} />
          <Route path="/tag/:tag" element={<HomePage session={session} />} />
          <Route
            path="/login"
            element={
              <PageLoading key="auth">
                <AuthPage key="login" mode="login" onSignIn={signIn} />
              </PageLoading>
            }
          />
          <Route
            path="/register"
            element={
              <PageLoading key="auth">
                <AuthPage key="register" mode="register" onSignIn={signIn} />
              </PageLoading>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <PageLoading key="forgot-password">
                <ForgotPasswordPage />
              </PageLoading>
            }
          />
          <Route
            path="/reset-password"
            element={
              <PageLoading key="reset-password">
                <ResetPasswordPage />
              </PageLoading>
            }
          />
          <Route
            path="/settings"
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="settings">
                  <SettingsPage user={session.user} onUpdate={updateUser} onSignOut={signOut} />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : null
            }
          />
          <Route
            path="/notifications"
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="notifications">
                  <NotificationsPage onListSettled={markAllRead} />
                </PageLoading>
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
                <PageLoading key="reading-list">
                  <ReadingListPage />
                </PageLoading>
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
      </PageErrorBoundary>
      <footer>
>>>>>>> origin/main
        <div className="container">
          {state.status === 'ok' && <span>{`API ${state.version}`}</span>}
          {state.status === 'error' && <span>API sürümü alınamadı</span>}
        </div>
      </footer>
    </>
  );
}
