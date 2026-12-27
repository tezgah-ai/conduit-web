import { screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { dragon, jake, openApp, resetApp, stubApi } from './page-loading-app';

afterEach(resetApp);

const button = (name: string) => () => screen.getByRole('button', { name });
const heading = (name: string) => () => screen.getByRole('heading', { name });
const element = (selector: string) => () => {
  const found = document.querySelector(selector);
  expect(found, selector).not.toBeNull();
  return found;
};

test.each([
  { path: '/login', signedIn: false, shows: button('Giriş Yap') },
  { path: '/register', signedIn: false, shows: button('Kayıt Ol') },
  { path: '/forgot-password', signedIn: false, shows: button('Yenileme bağlantısı gönder') },
  { path: '/reset-password?token=abc', signedIn: false, shows: button('Şifreyi yenile') },
  { path: '/profile/anna', signedIn: false, shows: heading('anna') },
  { path: `/article/${dragon.slug}`, signedIn: false, shows: heading(dragon.title) },
  { path: '/editor', signedIn: true, shows: element('input[name="title"]') },
  { path: '/settings', signedIn: true, shows: button('Ayarları Kaydet') },
  { path: '/notifications', signedIn: true, shows: element('.empty-notifications-message') },
  { path: '/reading-list', signedIn: true, shows: heading('Okuma Listesi') },
])(
  '[speed-up-first-load#1.7] the lazy page at $path opens from its address',
  async ({ path, signedIn, shows }) => {
    vi.resetModules();
    if (signedIn) localStorage.setItem('jwtToken', jake.token);
    stubApi();

    await openApp(path);

    await waitFor(() => expect(shows()).toBeTruthy(), { timeout: 3000 });
    expect(screen.queryByText('Yükleniyor…')).toBeNull();
    expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
  },
);
