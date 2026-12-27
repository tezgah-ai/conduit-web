import { afterEach, expect, test } from 'vitest';
import { PAGES, resetApp, trackModules } from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.1] importing App loads no page other than the home page, nor markdown-it', async () => {
  const loaded = trackModules([...PAGES, 'markdown-it']);

  await import('../src/App');

  expect(loaded).toEqual([]);
});
