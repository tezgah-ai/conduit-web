import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { fetchNotifications, type Notification, type NotificationList } from './api';
import { avatarSrc } from './avatar';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { READING_SUMMARY_PATH } from './paths';
import { storedToken } from './session';
import { NOTIFICATIONS_PATH } from './useUnreadCount';

type ItemProps = {
  notification: Notification;
  // Oturum sahibinin username'i; soru bildirimi kendi profiline gider.
  username: string;
};

function NotificationItem({ notification, username }: ItemProps) {
  const { type, actor, article, read } = notification;
  // Hedef bildirimi okuyucunun kendisindendir: username yazılmaz, okuma özetine gider.
  const goal = type === 'goal';
  const to = goal
    ? READING_SUMMARY_PATH
    : article
      ? `/article/${encodeURIComponent(article.slug)}`
      : `/profile/${encodeURIComponent(type === 'question' ? username : actor.username)}`;
  // Cümlenin kalın yazılan username'den sonraki kısmı; hedef bildiriminde cümlenin tamamı.
  const rest = {
    follow: ' sizi takip etmeye başladı',
    comment: `, ${article?.title} makalesine yorum yaptı`,
    favorite: `, ${article?.title} makalesini favorilerine ekledi`,
    mention: `, ${article?.title} makalesindeki bir yorumda sizden bahsetti`,
    reply: `, ${article?.title} makalesinde yorumunuza cevap verdi`,
    article: `, ${article?.title} makalesini yayımladı`,
    search: `, ${article?.title} makalesi kayıtlı aramanıza uyuyor`,
    suggestion: `, ${article?.title} makalesi için yazım önerisi gönderdi`,
    suggestion_fixed: `, ${article?.title} makalesindeki "${notification.suggestion?.original}" öneriniz için "Düzelttim" dedi`,
    suggestion_declined: `, ${article?.title} makalesindeki "${notification.suggestion?.original}" öneriniz için "Gerek yok" dedi`,
    announcement:
      notification.type === 'announcement'
        ? ` bir duyuru yayımladı: ${notification.announcement.body}`
        : undefined,
    recommendation: `, ${article?.title} makalesini size önerdi`,
    pick: `, ${article?.title} makalesinde yorumunuzu öne çıkardı`,
    goal: 'Haftalık okuma hedefinize ulaştınız',
    question: ' size bir soru sordu',
    answer: ' sorunuzu cevapladı',
  }[type];

  return (
    <div className="article-preview notification-item">
      <Link to={to}>
        <img src={avatarSrc(actor)} alt="" />
        <span className="notification-text">
          {!goal && <strong>{actor.username}</strong>}
          {rest}
          {notification.type === 'recommendation' && notification.recommendation.note && (
            <span className="recommendation-note">{notification.recommendation.note}</span>
          )}
        </span>
        {!read && <span className="unread-mark" role="img" aria-label="Okunmadı" />}
      </Link>
    </div>
  );
}

type Props = {
  username: string;
  // Liste isteği sonuçlanınca (başarısız olsa ve sayfadan ayrılınsa da) çağrılır.
  onListSettled: (storedAtStart: string | null) => void;
};

// `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function NotificationFeed({ page, username, onListSettled }: Props & { page: number }) {
  // Aynı sayfaya yeniden gidilmesi de yeni bir açılıştır: liste yenilenir, okunmuş yapılır.
  const { key } = useLocation();
  const [list, setList] = useState<NotificationList | { status: 'loading' }>({
    status: 'loading',
  });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    const storedAtStart = storedToken();
    // Okunmuş yapma listeden sonra istenir; önce gitseydi okunmamışlar işaretlenemezdi.
    fetchNotifications(range, storedAtStart ?? '').then((result) => {
      if (active) setList(result);
      onListSettled(storedAtStart);
    });
    return () => {
      active = false;
    };
  }, [page, key, onListSettled]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  return (
    <>
      {list.notifications.length === 0 && (
        <div className="empty-notifications-message">Henüz bildirim yok.</div>
      )}
      {list.notifications.map((notification) => (
        <NotificationItem
          notification={notification}
          username={username}
          key={notification.id}
        />
      ))}
      <Pagination path={NOTIFICATIONS_PATH} page={page} count={list.notificationsCount} />
    </>
  );
}

export function NotificationsPage({ username, onListSettled }: Props) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="notifications-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 notification-column">
            <h1>Bildirimler</h1>
            <NotificationFeed
              key={page}
              page={page}
              username={username}
              onListSettled={onListSettled}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
