import { lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useMatch, useParams } from 'react-router';
import { LoadableArticlePage } from './articlePageLoader';
import { hasBottomBar } from './bottomBar';
import { CoversHidden, coversHidden } from './coversHidden';
import { HomePage } from './HomePage';
import { KeyboardShortcuts } from './KeyboardShortcuts';
import { Navbar } from './Navbar';
import { NotFound } from './NotFound';
import { PageErrorBoundary, PageLoading } from './PageBoundary';
import {
  COMMENTS_PATH,
  GROUPS_PATH,
  HISTORY_PATH,
  LISTS_PATH,
  NOTES_PATH,
  READING_LIST_PATH,
  READING_SUMMARY_PATH,
  SENTENCES_PATH,
  STATS_PATH,
} from './paths';
import type { ProfileTab } from './ProfilePage';
import { useReadingAttributes } from './readingPreferences';
import { useSession, type Session } from './session';
import { useUnreadCount } from './useUnreadCount';

// `HomePage` dışındaki sayfaların kodu o sayfa açılırken indirilir.
const AuthPage = lazy(async () => ({ default: (await import('./AuthPage')).AuthPage }));
const CommentsPage = lazy(async () => ({
  default: (await import('./CommentsPage')).CommentsPage,
}));
const EditorPage = lazy(async () => ({ default: (await import('./EditorPage')).EditorPage }));
const GroupPage = lazy(async () => ({ default: (await import('./GroupPage')).GroupPage }));
const GroupsPage = lazy(async () => ({ default: (await import('./GroupsPage')).GroupsPage }));
const HistoryPage = lazy(async () => ({ default: (await import('./HistoryPage')).HistoryPage }));
const ListPage = lazy(async () => ({ default: (await import('./ListPage')).ListPage }));
const ListsPage = lazy(async () => ({ default: (await import('./ListsPage')).ListsPage }));
const NotesPage = lazy(async () => ({ default: (await import('./NotesPage')).NotesPage }));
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
const ReadingSummaryPage = lazy(async () => ({
  default: (await import('./ReadingSummaryPage')).ReadingSummaryPage,
}));
const SentencesPage = lazy(async () => ({
  default: (await import('./SentencesPage')).SentencesPage,
}));
const SettingsPage = lazy(async () => ({ default: (await import('./SettingsPage')).SettingsPage }));
const SharedListPage = lazy(async () => ({
  default: (await import('./SharedListPage')).SharedListPage,
}));
const StatsPage = lazy(async () => ({ default: (await import('./StatsPage')).StatsPage }));
const TagsPage = lazy(async () => ({ default: (await import('./TagsPage')).TagsPage }));
const VersionsPage = lazy(async () => ({ default: (await import('./VersionsPage')).VersionsPage }));

type VersionState =
  | { status: 'loading' }
  | { status: 'ok'; version: string }
  | { status: 'error' };

const DraftPage = lazy(async () => ({ default: (await import('./DraftPage')).DraftPage }));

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
      <LoadableArticlePage
        key={slug}
        slug={slug}
        user={user}
        signedOut={signedOut}
        sessionLoading={session.status === 'loading'}
      />
    </PageLoading>
  );
}

function VersionsRoute({ session }: { session: Session }) {
  const slug = useParams().slug!;
  if (session.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (session.status === 'unavailable') return <p>İstek tamamlanamadı</p>;
  if (session.status !== 'authenticated') return null;
  return (
    <PageLoading key="versions">
      <VersionsPage key={slug} slug={slug} user={session.user} />
    </PageLoading>
  );
}

function ListRoute({ session }: { session: Session }) {
  const id = useParams().id!;
  if (session.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (session.status === 'unavailable') return <p>İstek tamamlanamadı</p>;
  if (session.status !== 'authenticated') return null;
  return (
    <PageLoading key="list">
      <ListPage key={id} id={id} />
    </PageLoading>
  );
}

function GroupRoute({ session }: { session: Session }) {
  const id = useParams().id!;
  if (session.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (session.status === 'unavailable') return <p>İstek tamamlanamadı</p>;
  if (session.status !== 'authenticated') return null;
  return (
    <PageLoading key="group">
      <GroupPage key={id} id={id} />
    </PageLoading>
  );
}

function DraftRoute({ session }: { session: Session }) {
  const token = useParams().token!;
  const user = session.status === 'authenticated' ? session.user : null;
  return (
    <PageLoading key="draft">
      <DraftPage
        key={token}
        token={token}
        user={user}
        sessionLoading={session.status === 'loading'}
      />
    </PageLoading>
  );
}

function SharedListRoute() {
  const token = useParams().token!;
  return (
    <PageLoading key="shared-list">
      <SharedListPage key={token} token={token} />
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
  const { session, signIn, updateUser, updatePreferences, signOut } = useSession();
  const { unreadCount, markAllRead } = useUnreadCount(session);
  const location = useLocation();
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
    <CoversHidden value={coversHidden(session)}>
      <Navbar session={session} unreadCount={unreadCount} />
      <PageErrorBoundary resetKey={location.key}>
        <Routes>
          <Route path="/" element={<HomePage session={session} />} />
          <Route path="/tag/:tag" element={<HomePage session={session} />} />
          <Route
            path="/tags"
            element={
              <PageLoading key="tags">
                <TagsPage />
              </PageLoading>
            }
          />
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
                  <SettingsPage
                    user={session.user}
                    onUpdate={updateUser}
                    onPreferencesSaved={updatePreferences}
                    onSignOut={signOut}
                  />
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
                  <NotificationsPage
                    username={session.user.username}
                    onListSettled={markAllRead}
                  />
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
          <Route
            path={NOTES_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="notes">
                  <NotesPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route
            path={COMMENTS_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="comments">
                  <CommentsPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route
            path={SENTENCES_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="sentences">
                  <SentencesPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route
            path={HISTORY_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="history">
                  <HistoryPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route
            path={READING_SUMMARY_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="reading-summary">
                  <ReadingSummaryPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route
            path={LISTS_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="lists">
                  <ListsPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route path={`${LISTS_PATH}/:id`} element={<ListRoute session={session} />} />
          <Route
            path={GROUPS_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="groups">
                  <GroupsPage />
                </PageLoading>
              ) : session.status === 'unauthenticated' ? (
                <Navigate to="/login" replace />
              ) : session.status === 'unavailable' ? (
                <p>İstek tamamlanamadı</p>
              ) : null
            }
          />
          <Route path={`${GROUPS_PATH}/:id`} element={<GroupRoute session={session} />} />
          <Route
            path={STATS_PATH}
            element={
              session.status === 'authenticated' ? (
                <PageLoading key="stats">
                  <StatsPage />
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
          <Route path="/article/:slug/versions" element={<VersionsRoute session={session} />} />
          <Route path="/draft/:token" element={<DraftRoute session={session} />} />
          <Route path="/shared-list/:token" element={<SharedListRoute />} />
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
          <Route path="*" element={<NotFound />} />
        </Routes>
      </PageErrorBoundary>
      <footer className={hasBottomBar(location.pathname) ? 'with-bottom-bar' : undefined}>
        <div className="container">
          {state.status === 'ok' && <span>{`API ${state.version}`}</span>}
          {state.status === 'error' && <span>API sürümü alınamadı</span>}
        </div>
      </footer>
      <KeyboardShortcuts />
    </CoversHidden>
  );
}
