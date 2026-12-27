import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  dragon,
  openApp,
  resetApp,
  sleep,
  stubApi,
  trackModules,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.5] a prefetched article page opens without flashing "Yükleniyor…"', async () => {
  const loaded = trackModules(['ArticlePage']);
  stubApi();
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(loaded).toContain('ArticlePage'), { timeout: 3000 });
  await sleep(200);

  let flashed = false;
  const observer = new MutationObserver(() => {
    if (document.body.textContent?.includes('Yükleniyor…')) flashed = true;
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  fireEvent.click(document.querySelector('.article-preview .preview-link')!);

  await waitFor(() =>
    expect(document.querySelector('.article-content')?.textContent).toContain(dragon.body),
  );
  observer.disconnect();
  expect(flashed).toBe(false);
});
