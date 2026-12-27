import { screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { openApp, resetApp, sleep, stubApi, trackModules } from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.3] entering from the login page does not fetch the article page', async () => {
  const loaded = trackModules();
  stubApi();

  await openApp('/login');

  expect(await screen.findByRole('button', { name: 'Giriş Yap' })).toBeTruthy();
  await sleep(100);
  expect(loaded).toEqual(['AuthPage']);
});
