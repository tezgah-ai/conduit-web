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

// Tam sayfa yüklemeden sonraki durum: makale adresi açılır ve kod yine alınamaz.
test('[speed-up-first-load#1.4] an article address whose code cannot be fetched does not reload in a loop', async () => {
  breakPage('ArticlePage');
  const reload = watchReload();
  stubApi();

  await openApp(`/article/${dragon.slug}`);

  expect(await screen.findByText('Sayfa yüklenemedi')).toBeTruthy();
  await sleep(100);
  expect(reload).not.toHaveBeenCalled();
});
