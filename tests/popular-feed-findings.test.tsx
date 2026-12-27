// fix-popular-feed-findings unit test'leri. Ortak `Pagination` bileşenini `public/styles.css`
// yüklü bir belgede render eder ve tarayıcıda uygulanacak stili getComputedStyle ile okur.
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { Pagination } from '../src/HomePage';

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
});

function loadStylesheet() {
  const style = document.createElement('style');
  style.textContent = readFileSync('public/styles.css', 'utf8');
  document.head.append(style);
}

// 120 kayıt, sayfa başına 50: üç sayfa, ikincisi etkin.
function renderPagination() {
  render(
    <MemoryRouter>
      <Pagination path="/?feed=popular" page={2} pageSize={50} count={120} />
    </MemoryRouter>,
  );
  return Array.from(document.querySelectorAll<HTMLElement>('.pagination .page-item'));
}

test('[fix-popular-feed-findings#1.1] the stylesheet alone makes .page-item inline-block', () => {
  loadStylesheet();
  document.body.insertAdjacentHTML(
    'beforeend',
    '<ul class="pagination" id="bare"><li class="page-item"></li><li class="page-item active"></li></ul>',
  );
  const list = document.getElementById('bare')!;

  const displays = Array.from(list.children, (item) => getComputedStyle(item).display);
  list.remove();

  expect(displays).toEqual(['inline-block', 'inline-block']);
});

test('[fix-popular-feed-findings#1.2] Pagination puts no inline style on .page-item', () => {
  const items = renderPagination();

  expect(items).toHaveLength(3);
  expect(items.map((item) => item.getAttribute('style'))).toEqual([null, null, null]);
});

test('[fix-popular-feed-findings#1.3] with the stylesheet the pagination looks and links as before', () => {
  loadStylesheet();

  const items = renderPagination();

  expect(items.map((item) => item.textContent)).toEqual(['1', '2', '3']);
  expect(items.map((item) => item.classList.contains('active'))).toEqual([false, true, false]);
  expect(items.map((item) => item.querySelector('a.page-link')?.getAttribute('href'))).toEqual([
    '/?feed=popular',
    '/?feed=popular&page=2',
    '/?feed=popular&page=3',
  ]);
  expect(items.map((item) => getComputedStyle(item).display)).toEqual([
    'inline-block',
    'inline-block',
    'inline-block',
  ]);
});
