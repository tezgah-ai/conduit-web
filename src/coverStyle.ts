import type { CSSProperties } from 'react';
import { PAL, hash } from './kanal';

// Makale kapağının renk değişkenleri; etiket yoksa paletin ilk girdisi kullanılır.
export function coverStyle(tag?: string) {
  const [cb, cp, ch, ct] = PAL[tag === undefined ? 0 : hash(tag) % PAL.length];
  return { '--cb': cb, '--cp': cp, '--ch': ch, '--ct': ct } as CSSProperties;
}
