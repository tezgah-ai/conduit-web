import { screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  breakPage,
  dragon,
  openApp,
  resetApp,
  sleep,
  stubApi,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.3] a failed article page download shows nothing on the home page', async () => {
  breakPage('ArticlePage');
  const reload = watchReload();
  stubApi();

  await openApp('/');

  expect(await screen.findByText(dragon.title)).toBeTruthy();
  await sleep(200);
  expect(screen.queryByText(dragon.title)).not.toBeNull();
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
  expect(reload).not.toHaveBeenCalled();
});
