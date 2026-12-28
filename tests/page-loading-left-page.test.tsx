import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import './page-ready';
import {
  clickCard,
  dragon,
  openApp,
  resetApp,
  sleep,
  stubApi,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.2] a download failing after the visitor left does not reload the open page', async () => {
  let fail!: (error: Error) => void;
  const download = new Promise<Record<string, unknown>>((_, reject) => {
    fail = reject;
  });
  let requested = false;
  vi.doMock('../src/ArticlePage', () => {
    requested = true;
    return download;
  });
  const reload = watchReload();
  stubApi();
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(requested).toBe(true));

  clickCard();
  await screen.findByText('Yükleniyor…');
  fireEvent.click(screen.getByRole('link', { name: 'Giriş Yap' }));
  const email = (await screen.findByPlaceholderText('E-posta')) as HTMLInputElement;
  fireEvent.change(email, { target: { value: 'jake@jake.jake' } });
  fail(new TypeError('Failed to fetch dynamically imported module'));
  await sleep(300);

  expect(reload).not.toHaveBeenCalled();
  expect((screen.getByPlaceholderText('E-posta') as HTMLInputElement).value).toBe('jake@jake.jake');
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
