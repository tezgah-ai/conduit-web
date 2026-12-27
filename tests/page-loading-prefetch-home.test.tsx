import { screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  articleList,
  deferred,
  dragon,
  openApp,
  resetApp,
  sleep,
  stubApi,
  trackModules,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.3] the home page fetches the article page only after the list request settles', async () => {
  const loaded = trackModules();
  const list = deferred<Response>();
  stubApi(list.promise);

  await openApp('/');
  await sleep(100);
  expect(loaded).toEqual([]);

  list.resolve(articleList());

  expect(await screen.findByText(dragon.title)).toBeTruthy();
  await waitFor(() => expect(loaded).toContain('ArticlePage'), { timeout: 3000 });
  await sleep(100);
  expect(loaded).toEqual(['ArticlePage']);
});
