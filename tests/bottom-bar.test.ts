// adapt-mobile-layout: alt çubuğun hangi sayfada olduğu ve kaydırmaya nasıl tepki verdiği.
//
// Sözleşme (`src/bottomBar.ts`):
// - hasBottomBar(pathname): o adreste alt çubuk varsa true.
// - createScrollTracker(): yeni bir izleyici döner; izleyiciye sırayla (scrollY, maxScrollY) verilir
//   ve alt çubuk gizli olmalıysa true döner. maxScrollY, sayfanın kaydırılabileceği en büyük değerdir.
import { expect, test } from 'vitest';
import { createScrollTracker, hasBottomBar } from '../src/bottomBar';

const MAX = 2000;

function follow(positions: number[]) {
  const isHidden = createScrollTracker();
  return positions.map((y) => isHidden(y, MAX));
}

test.each(['/article/bir-makale', '/editor', '/editor/bir-makale'])(
  '[adapt-mobile-layout#1.5] %s has no bottom bar',
  (path) => {
    expect(hasBottomBar(path)).toBe(false);
  },
);

test.each([
  '/',
  '/tag/editor',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/settings',
  '/notifications',
  '/reading-list',
  '/profile/jake',
  '/profile/editor',
  '/profile/article/favorites',
])('[adapt-mobile-layout#1.5] %s has the bottom bar', (path) => {
  expect(hasBottomBar(path)).toBe(true);
});

test('[adapt-mobile-layout#1.6] scrolling down hides the bar and scrolling up brings it back', () => {
  expect(follow([0, 600, 500])).toEqual([false, true, false]);
});

test('[adapt-mobile-layout#1.6] the bar is shown when the page is back at the top', () => {
  expect(follow([0, 600, 0])).toEqual([false, true, false]);
});

test('[adapt-mobile-layout#1.6] a jitter of a few pixels does not bring a hidden bar back', () => {
  expect(follow([0, 600, 598, 600, 597])).toEqual([false, true, true, true, true]);
});

test('[adapt-mobile-layout#1.6] a jitter of a few pixels does not hide a shown bar', () => {
  expect(follow([0, 600, 500, 502, 500, 503])).toEqual([false, true, false, false, false, false]);
});

test('[adapt-mobile-layout#1.6] the rubber band at the top does not hide the bar', () => {
  expect(follow([0, -60, -20, 0])).toEqual([false, false, false, false]);
});

test('[adapt-mobile-layout#1.6] the rubber band at the bottom does not bring the bar back', () => {
  expect(follow([0, MAX, MAX + 60, MAX + 20, MAX])).toEqual([false, true, true, true, true]);
});

test('[adapt-mobile-layout#1.6] each tracker starts on its own with the bar shown', () => {
  follow([0, 600]);

  expect(createScrollTracker()(0, MAX)).toBe(false);
});
