import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { fetchCurrentUser, type CurrentUserResult, type User } from './api';

const TOKEN_KEY = 'jwtToken';

export type Session = CurrentUserResult | { status: 'loading' };

declare global {
  interface Window {
    __conduit_debug__?: {
      getToken(): string | null;
      getAuthState(): Session['status'];
      getCurrentUser(): User | null;
    };
  }
}

export function useSession() {
  const [session, setSession] = useState<Session>(() =>
    localStorage.getItem(TOKEN_KEY) ? { status: 'loading' } : { status: 'unauthenticated' },
  );
  const restoring = session.status === 'loading';

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!restoring || !token) return;
    let active = true;
    fetchCurrentUser(token).then((result) => {
      // Bu arada formdan giriş yapıldıysa eski sorgunun sonucu yok sayılır.
      if (!active) return;
      if (result.status === 'unauthenticated') localStorage.removeItem(TOKEN_KEY);
      setSession(result);
    });
    return () => {
      active = false;
    };
  }, [restoring]);

  useLayoutEffect(() => {
    window.__conduit_debug__ = {
      getToken: () => localStorage.getItem(TOKEN_KEY),
      getAuthState: () => session.status,
      getCurrentUser: () => (session.status === 'authenticated' ? session.user : null),
    };
  }, [session]);

  const signIn = useCallback((user: User) => {
    localStorage.setItem(TOKEN_KEY, user.token);
    setSession({ status: 'authenticated', user });
  }, []);

  return { session, signIn };
}
