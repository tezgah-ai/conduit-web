import { useEffect, useState, type RefObject } from 'react';
import { readingProgress } from './readingProgress';

export function ReadingLine({ contentRef }: { contentRef: RefObject<HTMLElement | null> }) {
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const update = () => {
      const contentBottom = content.getBoundingClientRect().bottom + window.scrollY;
      setProgress(readingProgress(window.scrollY, contentBottom, window.innerHeight));
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    // Gövdenin yüksekliği (resim, okuma ayarları) ya da üstündekiler yüzünden yeri değişebilir.
    const observer = window.ResizeObserver ? new ResizeObserver(update) : null;
    observer?.observe(content);
    observer?.observe(document.body);

    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [contentRef]);

  if (progress === null) return null;
  return (
    <div
      className="reading-line"
      role="progressbar"
      aria-label="Okuma ilerlemesi"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
    >
      <div className="reading-line-fill" style={{ width: `${progress}%` }} />
    </div>
  );
}
