import { useMemo } from 'react';
import { coverStyle } from './coverStyle';
import { art } from './kanal';

type Props = {
  title: string;
  // Rengi belirleyen etiket; yoksa paletin ilk girdisi kullanılır.
  tag?: string;
  // Desenin karo sayısı.
  columns?: number;
  rows?: number;
};

// Süs amaçlı kapak: deseni başlık, rengi etiket belirler.
export function Cover({ title, tag, columns = 10, rows = 7 }: Props) {
  // `art` başlığı çıktıya yazmaz; HTML olarak eklemek güvenlidir.
  const html = useMemo(() => ({ __html: art(title, columns, rows) }), [title, columns, rows]);
  return (
    <div
      className="cover"
      aria-hidden="true"
      style={coverStyle(tag)}
      dangerouslySetInnerHTML={html}
    />
  );
}
