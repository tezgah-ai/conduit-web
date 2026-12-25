import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { AuthPage } from './AuthPage';
import { Navbar } from './Navbar';
import { useSession } from './session';
import { SettingsPage } from './SettingsPage';

type VersionState =
  | { status: 'loading' }
  | { status: 'ok'; version: string }
  | { status: 'error' };

export function App() {
  const [state, setState] = useState<VersionState>({ status: 'loading' });
  const { session, signIn, updateUser, signOut } = useSession();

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
      <Navbar session={session} />
      <Routes>
        <Route path="/login" element={<AuthPage key="login" mode="login" onSignIn={signIn} />} />
        <Route
          path="/register"
          element={<AuthPage key="register" mode="register" onSignIn={signIn} />}
        />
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
        <Route path="*" element={null} />
      </Routes>
      <footer>
        <div className="container">
          {state.status === 'ok' && <span>{`API ${state.version}`}</span>}
          {state.status === 'error' && <span>API sürümü alınamadı</span>}
        </div>
      </footer>
    </>
  );
}
