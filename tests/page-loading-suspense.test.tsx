import { fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { deferred, openApp, resetApp, sleep, stubApi } from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.5] client side navigation shows "Yükleniyor…" with the menu and footer in place', async () => {
  const gate = deferred<void>();
  vi.doMock('../src/AuthPage', async (importOriginal) => {
    // Süre sınırı: modülü statik import eden bir `App` sonsuza kadar beklemesin.
    await Promise.race([gate.promise, sleep(3000)]);
    return await importOriginal<Record<string, unknown>>();
  });
  stubApi();
  await openApp('/');
  await screen.findByText('API 0.1.0');

  fireEvent.click(screen.getByRole('link', { name: 'Giriş Yap' }));

  expect(await screen.findByText('Yükleniyor…')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'conduit' })).toBeTruthy();
  expect(screen.getByText('API 0.1.0')).toBeTruthy();

  gate.resolve();

  expect(await screen.findByRole('button', { name: 'Giriş Yap' })).toBeTruthy();
  expect(screen.queryByText('Yükleniyor…')).toBeNull();
}, 10000);
