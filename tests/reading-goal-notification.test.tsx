// add-reading-goal-notification unit test'leri. Uygulamaya <App /> (router içinde), fetch ve
// localStorage üzerinden erişir. Tip görevini (2.1) `npm run typecheck` de doğrular: aşağıdaki
// değerler `src/api` tipleriyle yazılmıştır.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Notification, NotificationPreferences } from '../src/api';
import { pageReady } from './page-ready';

const preferences: NotificationPreferences = {
  follow: true,
  comment: true,
  reply: true,
  mention: true,
  favorite: true,
  article: true,
  announcement: true,
  recommendation: true,
  goal: true,
};

const jake = {
  username: 'jake',
  email: 'jake@jake.jake',
  bio: null,
  image: null,
  token: 'jake.payload.signature',
  hideCovers: false,
  notificationPreferences: preferences,
};

const SENTENCE = 'Haftalık okuma hedefinize ulaştınız';

// `goal` bildiriminde `actor` okuyucunun kendisi, `article` `null`'dır.
const goal: Notification = {
  id: 2,
  type: 'goal',
  actor: { username: 'jake', image: null },
  article: null,
  createdAt: '2026-12-30T10:00:00.000Z',
  read: false,
};

const follow: Notification = {
  id: 1,
  type: 'follow',
  actor: { username: 'anna', image: null },
  article: null,
  createdAt: '2026-12-29T10:00:00.000Z',
  read: true,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let notifications: Notification[];
// Uygulamanın o anki adresi.
let address: string;

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), 'http://localhost');
  const method = (init?.method ?? 'GET').toUpperCase();
  const path = url.pathname;

  if (path === '/api/version') return json(200, { version: '0.1.0' });
  if (path === '/api/tags') return json(200, { tags: [] });
  if (path === '/api/user') return json(200, { user: jake });
  if (path === '/api/notifications' && method === 'GET') {
    return json(200, {
      notifications,
      notificationsCount: notifications.length,
      unreadCount: notifications.filter((item) => !item.read).length,
    });
  }
  if (path === '/api/notifications/read') return json(200, { unreadCount: 0 });
  if (path === '/api/user/reading-summary') return json(200, { weeks: [], enabled: true });
  if (path === '/api/user/reading-goal') {
    return json(200, { goal: 2, articlesCount: 2, enabled: true });
  }
  return json(404, { errors: { resource: ['not found'] } });
}

beforeEach(() => {
  notifications = [];
  address = '';
  localStorage.clear();
  localStorage.setItem('jwtToken', jake.token);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(window, '__conduit_debug__');
  vi.unstubAllGlobals();
});

async function openNotifications() {
  vi.resetModules();
  const { MemoryRouter, useLocation } = await import('react-router');
  const { App } = await import('../src/App');
  function Address() {
    address = useLocation().pathname;
    return null;
  }
  render(
    <MemoryRouter initialEntries={['/notifications']}>
      <App />
      <Address />
    </MemoryRouter>,
  );
  await pageReady();
  await waitFor(() =>
    expect(document.querySelectorAll('.notification-item')).toHaveLength(notifications.length),
  );
}

const links = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('.notification-item a'));

const text = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

test('[add-reading-goal-notification#2.1] a goal notification of the API type is listed as unread', async () => {
  notifications = [goal];
  await openNotifications();

  expect(text(links()[0])).toBe(SENTENCE);
  expect(screen.getByRole('img', { name: 'Okunmadı' })).toBeTruthy();
});

test('[add-reading-goal-notification#2.2] the goal item shows only the sentence, without the username', async () => {
  notifications = [goal];
  await openNotifications();

  const item = document.querySelector('.notification-item')!;
  expect(text(item)).toBe(SENTENCE);
  expect(links()[0].getAttribute('href')).toBe('/reading-summary');
});

test('[add-reading-goal-notification#2.2] clicking the goal item opens the reading summary', async () => {
  notifications = [goal];
  await openNotifications();

  fireEvent.click(links()[0]);

  await waitFor(() => expect(address).toBe('/reading-summary'));
});

test('[add-reading-goal-notification#2.2] the other items keep the username and their own link', async () => {
  notifications = [goal, follow];
  await openNotifications();

  expect(links().map(text)).toEqual([SENTENCE, 'anna sizi takip etmeye başladı']);
  expect(links().map((link) => link.getAttribute('href'))).toEqual([
    '/reading-summary',
    '/profile/anna',
  ]);
});
