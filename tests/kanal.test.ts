// restyle-editor-and-settings 1.1: kapak deseni modülü (`src/kanal.ts`: `PAL`, `hash`, `art`).
// `art` prototipteki gibi HTML metni döndürür.
import { expect, test } from 'vitest';
import { PAL, art, hash } from '../src/kanal';
import * as prototype from './kanal-prototype';

const inputs = [
  '',
  'ekip',
  'Okunabilir kod incelemesi',
  'Kuyruklar yalan söylemez',
  '  kenar boşluklu başlık  ',
  'İSTANBUL IŞIĞI: çğıöşü ÇĞÖŞÜ',
  'Roket 🚀 ve 𝔘𝔫𝔦𝔠𝔬𝔡𝔢 𠜎',
  'Uzun ömürlü servislerde sürüm yükseltme stratejileri ve geriye dönük uyumluluk',
];

test('[restyle-editor-and-settings#1.1] PAL matches the prototype palette', () => {
  expect(PAL).toEqual(prototype.PAL);
});

test.each(inputs)('[restyle-editor-and-settings#1.1] hash(%j) matches the prototype', (input) => {
  expect(hash(input)).toBe(prototype.hash(input));
});

test.each(inputs)('[restyle-editor-and-settings#1.1] art(%j) matches the prototype', (input) => {
  expect(art(input, 18, 5)).toBe(prototype.art(input, 18, 5));
  expect(art(input)).toBe(prototype.art(input));
});
