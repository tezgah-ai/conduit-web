// add-section-links unit test'leri: başlık metinlerinden bölüm adları. `sectionNames` sayfadaki
// `h2` metinlerini sırasıyla alır ve aynı sırada bölüm adlarını döner.
import { expect, test } from 'vitest';
import { sectionNames } from '../src/sectionNames';

test.each([
  ['Kurulum', 'kurulum'],
  ['İlk Kurulum: Ağ ve Şifre!', 'ilk-kurulum-ag-ve-sifre'],
  ['IŞIK ışık', 'isik-isik'],
  ['ÇĞÖŞÜ çğöşü', 'cgosu-cgosu'],
  ['Âlem Café', 'alem-cafe'],
  ['  --Node.js 22 -- ve   npm--  ', 'node-js-22-ve-npm'],
])('[add-section-links#1.1] the section name of %j is %j', (title, name) => {
  expect(sectionNames([title])).toEqual([name]);
});

test('[add-section-links#1.1] a title without any letter or digit is named bolum', () => {
  expect(sectionNames(['!!!', '', '???'])).toEqual(['bolum', 'bolum-2', 'bolum-3']);
});

test('[add-section-links#1.1] repeated names get -2 and -3 in order', () => {
  expect(sectionNames(['Sonuç', 'Sonuç', 'SONUÇ'])).toEqual(['sonuc', 'sonuc-2', 'sonuc-3']);
});

test('[add-section-links#1.1] a suffix already used by another title is skipped', () => {
  expect(sectionNames(['Sonuç', 'Sonuç 2', 'Sonuç'])).toEqual(['sonuc', 'sonuc-2', 'sonuc-3']);
  expect(sectionNames(['Sonuç', 'Sonuç', 'Sonuç 2'])).toEqual(['sonuc', 'sonuc-2', 'sonuc-2-2']);
});
