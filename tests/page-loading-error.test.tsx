import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  breakPage,
  dragon,
  openApp,
  reloadedPaths,
  resetApp,
  stubApi,
  watchReload,
} from './page-loading-app';

// Mock'lanan modül testler arasında saklandığı için spy bir kez kurulur.
const reload = watchReload();

beforeEach(() => {
  vi.resetModules();
  breakPage('AuthPage');
  reload.mockClear();
  stubApi();
});

afterEach(resetApp);

async function failToOpenLogin() {
  await openApp('/');
  await screen.findByText(dragon.title);
  fireEvent.click(screen.getByRole('link', { name: 'Giriş Yap' }));
  await screen.findByText('Sayfa yüklenemedi');
}

test('[speed-up-first-load#1.6] a page whose code cannot be fetched shows the error, the retry button and the menu', async () => {
  await failToOpenLogin();

  const retry = screen.getByRole('button', { name: 'Yeniden dene' });
  expect(retry.classList.contains('btn')).toBe(true);
  expect(screen.getByRole('link', { name: 'conduit' })).toBeTruthy();
});

test('[speed-up-first-load#1.6] "Yeniden dene" loads the current page from the server', async () => {
  await failToOpenLogin();

  fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));

  expect(reloadedPaths(reload)).toEqual(['/login']);
});

test('[speed-up-first-load#1.6] changing the address clears the error', async () => {
  await failToOpenLogin();

  fireEvent.click(screen.getByRole('link', { name: 'Ana Sayfa' }));

  expect(await screen.findByText(dragon.title)).toBeTruthy();
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
