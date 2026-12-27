import { screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  deferred,
  jake,
  openApp,
  resetApp,
  sleep,
  stubApi,
  trackModules,
} from './page-loading-app';

afterEach(resetApp);

test('[speed-up-first-load#1.2] the signed in menu links to the reading list without loading any page', async () => {
  const loaded = trackModules();
  localStorage.setItem('jwtToken', jake.token);
  stubApi(deferred<Response>().promise);

  await openApp('/');

  const link = await screen.findByRole('link', { name: 'Okuma Listesi' });
  expect(link.getAttribute('href')).toBe('/reading-list');
  await sleep(100);
  expect(loaded).toEqual([]);
});
