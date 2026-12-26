import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { fetchNotifications, markNotificationsRead } from './api';
import type { Session } from './session';

export const NOTIFICATIONS_PATH = '/notifications';

// Navbar'daki okunmamış sayısı: sayfa yüklenince ve route değişince yenilenir.
// Bildirimler sayfasında sayı sorgulanmaz; bildirimler okunmuş yapılır.
export function useUnreadCount(session: Session): number {
  const { pathname, key } = useLocation();
  const token = session.status === 'authenticated' ? session.user.token : null;
  // Sayı token ile saklanır: başka oturumun sayısı gösterilmez.
  const [unread, setUnread] = useState<{ token: string; count: number } | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      if (pathname === NOTIFICATIONS_PATH) {
        const marked = await markNotificationsRead(token);
        if (active && marked) setUnread({ token, count: 0 });
      } else {
        const result = await fetchNotifications({ limit: 0, offset: 0 }, token);
        if (active && result.status === 'ok') setUnread({ token, count: result.unreadCount });
      }
    })();
    return () => {
      active = false;
    };
  }, [token, pathname, key]);

  return unread && unread.token === token ? unread.count : 0;
}
