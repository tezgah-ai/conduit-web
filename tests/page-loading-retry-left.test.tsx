import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import './page-ready';
import {
  articleShown,
  clickCard,
  dragon,
  openApp,
  reloadedPaths,
  resetApp,
  sleep,
  stubApi,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.3] after a download failed on a left page, the article can be opened again', async () => {
  let fail!: (error: Error) => void;
  const download = new Promise<Record<string, unknown>>((_, reject) => {
    fail = reject;
  });
  let broken = true;
  let requested = false;
  vi.doMock('../src/ArticlePage', async (importOriginal) => {
    requested = true;
    if (broken) return download;
    return await importOriginal<Record<string, unknown>>();
  });
  const reload = watchReload();
  stubApi();
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(requested).toBe(true));

  clickCard();
  await screen.findByText('Yükleniyor…');
  fireEvent.click(screen.getByRole('link', { name: 'Giriş Yap' }));
  await screen.findByPlaceholderText('E-posta');
  broken = false;
  fail(new TypeError('Failed to fetch dynamically imported module'));
  await sleep(300);

  fireEvent.click(screen.getByRole('link', { name: 'Ana Sayfa' }));
  await screen.findByText(dragon.title);
  clickCard();

  // Ya kod yeniden alınıp makale görünür ya da makale adresi sunucudan baştan yüklenir.
  await waitFor(() =>
    expect(articleShown() || reloadedPaths(reload).includes(`/article/${dragon.slug}`)).toBe(true),
  );
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
