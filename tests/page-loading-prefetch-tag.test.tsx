import { waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  articleList,
  deferred,
  openApp,
  resetApp,
  sleep,
  stubApi,
  trackModules,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.3] the tag page also fetches the article page after its list', async () => {
  const loaded = trackModules();
  const list = deferred<Response>();
  stubApi(list.promise);

  await openApp('/tag/dragons');
  await sleep(100);
  expect(loaded).toEqual([]);

  list.resolve(articleList());

  await waitFor(() => expect(loaded).toEqual(['ArticlePage']), { timeout: 3000 });
});
