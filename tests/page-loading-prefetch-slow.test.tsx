import { screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { dragon, openApp, resetApp, sleep, stubApi } from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.3] the list does not wait for the article page download', async () => {
  let requested = false;
  // Bu indirme hiç bitmez.
  vi.doMock('../src/ArticlePage', () => {
    requested = true;
    return new Promise<Record<string, unknown>>(() => {});
  });
  stubApi();

  // Bugün `App` bu modülü statik import ettiği için açılış hiç bitmez; beklemeden devam edilir.
  void openApp('/');

  expect(await screen.findByText(dragon.title, {}, { timeout: 3000 })).toBeTruthy();
  await waitFor(() => expect(requested).toBe(true));
  await sleep(50);
  expect(screen.queryByText(dragon.title)).not.toBeNull();
  expect(screen.queryByText('Yükleniyor…')).toBeNull();
});
