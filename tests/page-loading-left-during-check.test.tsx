import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import './page-ready';
import {
  clickCard,
  deferred,
  dragon,
  flakyArticlePage,
  openApp,
  resetApp,
  sleep,
  stubApi,
  stubArticleAddress,
  watchReload,
} from './page-loading-app';

afterEach(resetApp);

test('[fix-page-loading-findings#1.2] leaving while the article address is being checked does not reload', async () => {
  const code = flakyArticlePage();
  const reload = watchReload();
  stubApi();
  const answer = deferred<Response>();
  const address = stubArticleAddress(() => answer.promise);
  await openApp('/');
  await screen.findByText(dragon.title);
  await waitFor(() => expect(code.attempts).toBeGreaterThan(0));
  await sleep(100);

  clickCard();
  await waitFor(() => expect(address).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('link', { name: 'Giriş Yap' }));
  await screen.findByPlaceholderText('E-posta');
  answer.resolve(new Response('<!doctype html>', { status: 200 }));
  await sleep(300);

  expect(reload).not.toHaveBeenCalled();
  expect(screen.queryByPlaceholderText('E-posta')).not.toBeNull();
  expect(screen.queryByText('Sayfa yüklenemedi')).toBeNull();
});
