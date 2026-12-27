import { useEffect, useRef, useState } from 'react';
import { useLocation, useMatch } from 'react-router';
import { fetchNotifications, markNotificationsRead } from './api';
import { storedToken, type Session } from './session';

export const NOTIFICATIONS_PATH = '/notifications';

// Navbar'daki okunmamış sayısı: sayfa yüklenince ve route değişince yenilenir.
// Bildirimler sayfasında sayı sorgulanmaz; bildirimler okunmuş yapılır.
export function useUnreadCount(session: Session): number {
  const { pathname, key } = useLocation();
  // Route ile aynı eşleşme: `/notifications/` ve `/Notifications` da bildirimler sayfasıdır.
  const onNotifications = useMatch(NOTIFICATIONS_PATH) !== null;
  const token = session.status === 'authenticated' ? session.user.token : null;
  // Sayı token ile saklanır: başka oturumun sayısı gösterilmez.
  const [unread, setUnread] = useState<{ token: string; count: number } | null>(null);
  // Başarılı okunmuş yapmaların sayacı: daha önce başlamış sayı sorgusunun cevabı eskidir.
  const markCount = useRef(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      if (onNotifications) {
        // Oturum değişimi localStorage'dan izlenir: geri yüklenen oturumda `token`
        // (GET /api/user cevabı) saklanan token'dan farklı olabilir.
        const storedAtStart = storedToken();
        const marked = await markNotificationsRead(token);
        // Sayfadan ayrılınmış olsa da uygulanır; oturum değiştiyse cevap yok sayılır.
        if (!marked || storedToken() !== storedAtStart) return;
        markCount.current += 1;
        setUnread({ token, count: 0 });
      } else {
        const marksAtStart = markCount.current;
        const result = await fetchNotifications({ limit: 0, offset: 0 }, token);
        if (!active || marksAtStart !== markCount.current) return;
        if (result.status === 'ok') setUnread({ token, count: result.unreadCount });
      }
    })();
    return () => {
      active = false;
    };
  }, [token, onNotifications, pathname, key]);

  return unread && unread.token === token ? unread.count : 0;
}
