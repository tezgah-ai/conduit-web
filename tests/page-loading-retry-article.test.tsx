import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import {
  dragon,
  openApp,
  reloadedPaths,
  resetApp,
  sleep,
  stubApi,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.4] after a failed download, opening the article gets the code again', async () => {
  let attempts = 0;
  vi.doMock('../src/ArticlePage', async (importOriginal) => {
    attempts += 1;
    if (attempts === 1) throw new TypeError('Failed to fetch dynamically imported module');
    return await importOriginal<Record<string, unknown>>();
  });
  const reload = watchReload();
  stubApi();
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(attempts).toBeGreaterThan(0), { timeout: 3000 });
  await sleep(100);

  fireEvent.click(document.querySelector('.article-preview .preview-link')!);

  // Ya kod yeniden alınıp makale görünür ya da makale adresi sunucudan baştan yüklenir.
  await waitFor(
    () => {
      const shown = document.querySelector('.article-content')?.textContent?.includes(dragon.body);
      const reloaded = reloadedPaths(reload).includes(`/article/${dragon.slug}`);
      expect(shown || reloaded).toBe(true);
    },
    { timeout: 3000 },
  );
});
