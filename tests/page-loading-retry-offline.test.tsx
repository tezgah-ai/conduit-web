import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import './page-ready';
import {
  articleShown,
  clickCard,
  dragon,
  flakyArticlePage,
  openApp,
  reloadedPaths,
  resetApp,
  sleep,
  stubApi,
  stubArticleAddress,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.3] the error screen does not retry by itself and the next visit tries again', async () => {
  const code = flakyArticlePage();
  const reload = watchReload();
  stubApi();
  let offline = true;
  const address = stubArticleAddress(async () => {
    if (offline) throw new TypeError('Failed to fetch');
    return new Response('<!doctype html>', { status: 200 });
  });
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(code.attempts).toBeGreaterThan(0));
  await sleep(100);

  clickCard();
  await screen.findByText('Sayfa yüklenemedi');
  const checks = address.mock.calls.length;
  const attempts = code.attempts;
  await sleep(300);
  expect(address.mock.calls.length).toBe(checks);
  expect(code.attempts).toBe(attempts);
  expect(reload).not.toHaveBeenCalled();

  offline = false;
  code.broken = false;
  fireEvent.click(screen.getByRole('link', { name: 'Ana Sayfa' }));
  await screen.findByText(dragon.title);
  clickCard();

  // Ya kod yeniden alınıp makale görünür ya da makale adresi sunucudan baştan yüklenir.
  await waitFor(() =>
    expect(articleShown() || reloadedPaths(reload).includes(`/article/${dragon.slug}`)).toBe(true),
  );
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
