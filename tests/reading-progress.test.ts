// add-reading-line: ilerleme hesabının unit test'leri.
// readingProgress(scrollY, contentBottom, viewportHeight): number | null
//   scrollY        kaydırılan mesafe (px)
//   contentBottom  gövdenin (.article-content) alt kenarının sayfadaki konumu (px)
//   viewportHeight ekran yüksekliği (px)
//   dönüş          0-100 tam sayı; çizgi yoksa null
import { expect, test } from 'vitest';
import { readingProgress } from '../src/readingProgress';

test('[add-reading-line#1.1] progress is 0 at the top, 50 halfway and 100 at the end of the body', () => {
  expect(readingProgress(0, 2000, 800)).toBe(0);
  expect(readingProgress(300, 2000, 800)).toBe(25);
  expect(readingProgress(600, 2000, 800)).toBe(50);
  expect(readingProgress(1200, 2000, 800)).toBe(100);
});

test('[add-reading-line#1.1] progress stays between 0 and 100', () => {
  expect(readingProgress(3000, 2000, 800)).toBe(100);
  expect(readingProgress(-50, 2000, 800)).toBe(0);
});

test('[add-reading-line#1.1] progress is an integer', () => {
  const value = readingProgress(100, 1100, 800)!;

  expect(Number.isInteger(value)).toBe(true);
  expect(value).toBeGreaterThanOrEqual(33);
  expect(value).toBeLessThanOrEqual(34);
});

test('[add-reading-line#1.1] a body that fits on the screen has no line', () => {
  expect(readingProgress(0, 500, 800)).toBeNull();
  expect(readingProgress(0, 800, 800)).toBeNull();
  // Altındaki yorumlar yüzünden sayfa kaydırılsa da çizgi yoktur.
  expect(readingProgress(400, 500, 800)).toBeNull();
});
