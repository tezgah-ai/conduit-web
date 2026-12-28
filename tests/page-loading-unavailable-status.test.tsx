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

test('[fix-page-loading-findings#1.1] an article address answering 503 shows the error screen instead of reloading', async () => {
  const code = flakyArticlePage();
  const reload = watchReload();
  stubApi();
  stubArticleAddress(async () => new Response('', { status: 503 }));
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(code.attempts).toBeGreaterThan(0));
  await sleep(100);

  clickCard();

  expect(await screen.findByText('Sayfa yüklenemedi')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
});
