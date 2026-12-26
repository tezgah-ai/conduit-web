import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchNotifications, type Notification, type NotificationList } from './api';
import { PAGE_SIZE, Pagination, readPage } from './HomePage';
import { storedToken } from './session';
import { NOTIFICATIONS_PATH } from './useUnreadCount';

function NotificationItem({ notification }: { notification: Notification }) {
  const { type, actor, article } = notification;
  const to = article
    ? `/article/${encodeURIComponent(article.slug)}`
    : `/profile/${encodeURIComponent(actor.username)}`;
  const action = {
    follow: 'started following you',
    comment: `commented on ${article?.title}`,
    favorite: `favorited ${article?.title}`,
  }[type];

  return (
    <div className="article-preview notification-item">
      <Link to={to}>{`${actor.username} ${action}`}</Link>
    </div>
  );
}

// `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
function NotificationFeed({ page }: { page: number }) {
  const [list, setList] = useState<NotificationList | { status: 'loading' }>({
    status: 'loading',
  });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchNotifications(range, storedToken() ?? '').then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [page]);

  if (list.status === 'loading') return null;
  if (list.status === 'error') return <p>{list.message}</p>;
  return (
    <>
      {list.notifications.length === 0 && (
        <div className="empty-notifications-message">No notifications are here... yet.</div>
      )}
      {list.notifications.map((notification) => (
        <NotificationItem notification={notification} key={notification.id} />
      ))}
      <Pagination path={NOTIFICATIONS_PATH} page={page} count={list.notificationsCount} />
    </>
  );
}

export function NotificationsPage() {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));

  return (
    <div className="notifications-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1">
            <h1>Notifications</h1>
            <NotificationFeed key={page} page={page} />
          </div>
        </div>
      </div>
    </div>
  );
}
