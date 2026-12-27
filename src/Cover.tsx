import { useMemo, type CSSProperties } from 'react';
import { PAL, art, hash } from './kanal';

type Props = {
  title: string;
  // Rengi belirleyen etiket; yoksa paletin ilk girdisi kullanılır.
  tag?: string;
};

// Süs amaçlı kapak: deseni başlık, rengi etiket belirler.
export function Cover({ title, tag }: Props) {
  const [cb, cp, ch, ct] = PAL[tag === undefined ? 0 : hash(tag) % PAL.length];
  // `art` başlığı çıktıya yazmaz; HTML olarak eklemek güvenlidir.
  const html = useMemo(() => ({ __html: art(title, 18, 5) }), [title]);
  return (
    <div
      className="cover"
      aria-hidden="true"
      style={{ '--cb': cb, '--cp': cp, '--ch': ch, '--ct': ct } as CSSProperties}
      dangerouslySetInnerHTML={html}
    />
  );
}
