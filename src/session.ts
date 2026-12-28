import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  fetchCurrentUser,
  type CurrentUserResult,
  type NotificationPreferences,
  type User,
} from './api';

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

export const storedToken = () => localStorage.getItem(TOKEN_KEY);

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

  const updateUser = useCallback(
    (user: User, requestToken: string) => {
      // İstek sürerken oturum kapandıysa ya da değiştiyse cevap oturumu geri açmaz.
      if (storedToken() === requestToken) signIn(user);
    },
    [signIn],
  );

  // Yalnızca kaydedilen türler işlenir: cevaptaki öteki alanlar daha eski bir ana ait olabilir
  // ve açık formların karşılaştırdığı değerleri değiştirmemelidir.
  const updatePreferences = useCallback(
    (changes: Partial<NotificationPreferences>, requestToken: string) => {
      if (storedToken() !== requestToken) return;
      setSession((current) => {
        if (current.status !== 'authenticated') return current;
        const notificationPreferences = { ...current.user.notificationPreferences, ...changes };
        return { ...current, user: { ...current.user, notificationPreferences } };
      });
    },
    [],
  );

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setSession({ status: 'unauthenticated' });
  }, []);

  return { session, signIn, updateUser, updatePreferences, signOut };
}
