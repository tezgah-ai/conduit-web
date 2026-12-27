// Username'den renk; desen ve palet kuralları `kanal.ts`'tedir.
import { PAL, hash } from './kanal';

export { hash };

// [zemin, kanal, öne çıkan kanal, yazı]
export function paletteOf(seed: string) {
  return PAL[hash(seed) % PAL.length];
}
