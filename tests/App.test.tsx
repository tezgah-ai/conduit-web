import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { App } from '../src/App';

afterEach(cleanup);

test('navbar links to the home page', () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'conduit' }).getAttribute('href')).toBe('/');
});
