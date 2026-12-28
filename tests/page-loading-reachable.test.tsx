import { screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import './page-ready';
import {
  clickCard,
  dragon,
  flakyArticlePage,
  openApp,
  reloadedPaths,
  resetApp,
  sleep,
  stubApi,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.4] a reachable article address is still loaded from the server', async () => {
  const code = flakyArticlePage();
  const reload = watchReload();
  stubApi();
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(code.attempts).toBeGreaterThan(0));
  await sleep(100);

  clickCard();

  await waitFor(() => expect(reloadedPaths(reload)).toEqual([`/article/${dragon.slug}`]));
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
