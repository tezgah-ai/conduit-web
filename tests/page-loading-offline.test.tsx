import { screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import './page-ready';
import {
  clickCard,
  dragon,
  flakyArticlePage,
  openApp,
  resetApp,
  sleep,
  stubApi,
  stubArticleAddress,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.1] an unreachable article address shows the error screen instead of reloading', async () => {
  const code = flakyArticlePage();
  const reload = watchReload();
  stubApi();
  const address = stubArticleAddress(async () => {
    throw new TypeError('Failed to fetch');
  });
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(code.attempts).toBeGreaterThan(0));
  await sleep(100);

  clickCard();

  expect(await screen.findByText('Sayfa yüklenemedi')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ana Sayfa' })).toBeTruthy();
  expect(address).toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});
