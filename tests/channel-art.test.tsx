// redesign-profile-and-lists: username'den renk hesabı. `src/channelArt.ts` modülünün
// `hash(seed)` ve `paletteOf(seed)` fonksiyonlarını kullanır. `paletteOf`, `PAL` listesinin
// [zemin, kanal, öne çıkan kanal, yazı] dörtlüsünü döndürür.
import { expect, test } from 'vitest';
import { hash, paletteOf } from '../src/channelArt';
import { PAL, referenceHash } from './channel-art-reference';

const names = ['', 'a', 'jake', 'Jake', 'elif.demir', 'ayşe_öz', 'İlker', '🦊tilki', 'x'.repeat(100)];

test('[redesign-profile-and-lists#1.1] hash follows the design rule for any username', () => {
  expect(names.map((name) => hash(name))).toEqual(names.map((name) => referenceHash(name)));
});

test('[redesign-profile-and-lists#1.9] the colors of a username are PAL[hash(username) % 6]', () => {
  // Altı rengin her biri en az bir username ile denenir.
  const byIndex = new Map<number, string>();
  for (let number = 0; byIndex.size < PAL.length; number++) {
    byIndex.set(referenceHash(`user${number}`) % PAL.length, `user${number}`);
  }

  for (const [index, name] of byIndex) {
    expect([...paletteOf(name)], name).toEqual(PAL[index]);
  }
  for (const name of names) {
    expect([...paletteOf(name)], name).toEqual(PAL[referenceHash(name) % PAL.length]);
  }
});
