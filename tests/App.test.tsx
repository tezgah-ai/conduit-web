import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';

const okResponse = (version: string) =>
  new Response(JSON.stringify({ version }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => okResponse('0.1.0')));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

test('navbar links to the home page', async () => {
  renderAt('/');
  expect(screen.getByRole('link', { name: 'conduit' }).getAttribute('href')).toBe('/');
  await screen.findByText('API 0.1.0');
});

test('[add-app-version#2.1] footer shows the API version on success', async () => {
  renderAt('/');
  expect(await screen.findByText('API 0.1.0')).toBeTruthy();
});

test('[add-app-version#2.1] footer shows an error message when the API returns an error status', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })));
  renderAt('/');
  expect(await screen.findByText('API sürümü alınamadı')).toBeTruthy();
  expect(screen.queryByText(/^API \d/)).toBeNull();
});

test('[add-app-version#2.1] footer shows an error message on network failure', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
  renderAt('/');
  expect(await screen.findByText('API sürümü alınamadı')).toBeTruthy();
});

test('[add-app-version#2.2] footer is rendered on the /login address', async () => {
  renderAt('/login');
  expect(await screen.findByText('API 0.1.0')).toBeTruthy();
});

test('[add-app-version#2.2] a failed request does not break the rest of the page', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
  renderAt('/login');
  await screen.findByText('API sürümü alınamadı');
  expect(screen.getByRole('link', { name: 'conduit' }).getAttribute('href')).toBe('/');
});

test('[add-app-version#2.3] requests /api/version', async () => {
  renderAt('/');
  await screen.findByText('API 0.1.0');
  const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  expect(String(calls[0][0])).toBe('/api/version');
});
