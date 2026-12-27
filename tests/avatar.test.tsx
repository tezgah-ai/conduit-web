// show-initial-avatar: avatar kaynağı fonksiyonunun unit test'leri.
import { expect, test } from 'vitest';
import { avatarSrc } from '../src/avatar';
import { avatarLetter, avatarSvg } from './avatar-svg';

test('[show-initial-avatar#1.1] a filled image is returned unchanged', () => {
  const image = 'https://example.com/anna.png?size=64&v=2#top';

  expect(avatarSrc({ username: 'anna', image })).toBe(image);
});

test('[show-initial-avatar#1.1] without an image the source is a sized gray SVG with a white letter', () => {
  const src = avatarSrc({ username: 'jake', image: null });
  const svg = avatarSvg(src);

  expect(Number.parseFloat(svg.getAttribute('width') ?? '')).toBeGreaterThan(0);
  expect(Number.parseFloat(svg.getAttribute('height') ?? '')).toBeGreaterThan(0);
  expect(svg.getAttribute('viewBox')).toBeTruthy();
  expect(svg.outerHTML).toMatch(/#999/);
  expect(svg.outerHTML).toMatch(/\bwhite\b|#fff(fff)?\b/i);
  expect(avatarLetter(src)).toBe('J');
});

test('[show-initial-avatar#1.2] the SVG is URL encoded so that "#" does not cut the data URL', () => {
  expect(avatarSrc({ username: '#jake', image: null })).not.toContain('#');
  expect(avatarLetter(avatarSrc({ username: '#jake', image: null }))).toBe('#');
});

test.each([
  ['i harfi', 'ilker', 'İ'],
  ['noktasız ı harfi', 'ışık', 'I'],
  ['ç harfi', 'çağla', 'Ç'],
  ['büyük harf', 'Anna', 'A'],
  ['rakam', '7of9', '7'],
  ['&', '&-jake', '&'],
  ['<', '<-jake', '<'],
  ['emoji', '🚀-jake', '🚀'],
])('[show-initial-avatar#1.4] the letter for %s is correct', (_name, username, letter) => {
  expect(avatarLetter(avatarSrc({ username, image: null }))).toBe(letter);
});

test.each([
  ['NUL', '\u0000jake'],
  ['control character', '\u0001jake'],
  ['noncharacter', '\uFFFEjake'],
  ['lone surrogate', '\uD800jake'],
])(
  '[show-initial-avatar#1.2] a username starting with an XML-invalid %s still gives a valid image',
  (_name, username) => {
    // Hangi karakterin gösterileceği tanımlı değil; resmin çözülebilmesi yeterlidir.
    avatarSvg(avatarSrc({ username, image: null }));
  },
);
