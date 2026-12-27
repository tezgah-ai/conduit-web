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

test.each([
  ['ﬃ (U+FB03)', '\uFB03-jake', 'F'],
  ['ŉ (U+0149)', '\u0149-jake', '\u02BC'],
])(
  '[fix-avatar-initial-single-character#1.1] only the first code point of the uppercased %s is shown',
  (_name, username, letter) => {
    expect(avatarLetter(avatarSrc({ username, image: null }))).toBe(letter);
  },
);

test('[fix-avatar-initial-single-character#1.1] a letter outside the BMP is uppercased and kept whole', () => {
  // U+10428 → U+10400: tek code point, iki UTF-16 code unit.
  expect(avatarLetter(avatarSrc({ username: '\u{10428}-jake', image: null }))).toBe('\u{10400}');
});

test.each([
  ['ß', 'ß-jake', 'S'],
  ['ﬁ (U+FB01)', '\uFB01-jake', 'F'],
])(
  '[fix-avatar-initial-single-character#1.2] the letter for %s is a single character',
  (_name, username, letter) => {
    expect(avatarLetter(avatarSrc({ username, image: null }))).toBe(letter);
  },
);
