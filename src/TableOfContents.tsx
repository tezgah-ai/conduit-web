// Gövdenin `h2` başlıklarından `İçindekiler` listesi.
import { useEffect, useState, type MouseEvent, type RefObject } from 'react';

// `public/styles.css` içindeki geniş ekran sınırıyla aynıdır.
const WIDE_QUERY = '(min-width: 1100px)';

type Props = {
  content: RefObject<HTMLElement | null>;
  // Gövde değişince liste yenilenir.
  body: string;
};

export function TableOfContents({ content, body }: Props) {
  const [titles, setTitles] = useState<string[]>([]);
  // Geniş ekranda açık, dar ekranda kapalı başlar.
  const [open, setOpen] = useState(() => window.matchMedia?.(WIDE_QUERY)?.matches ?? false);

  // `useEffect`: gövdenin ref'i bu bileşenden sonra bağlanır.
  useEffect(() => {
    const headings = content.current?.querySelectorAll('h2') ?? [];
    setTitles(Array.from(headings, (heading) => heading.textContent ?? ''));
  }, [content, body]);

  useEffect(() => {
    const query = window.matchMedia?.(WIDE_QUERY);
    if (!query) return;
    const update = () => setOpen(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Başlık sırasıyla bulunur: aynı adlı başlıklar ayrı hedeftir. Adres değişmez.
  function go(event: MouseEvent, index: number) {
    event.preventDefault();
    const heading = content.current?.querySelectorAll('h2')[index];
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: 'start' });
  }

  if (titles.length === 0) return null;
  return (
    <details
      className="article-toc"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>İçindekiler</summary>
      <nav aria-label="İçindekiler">
        {titles.map((title, index) => (
          <a key={index} href={`#bolum-${index + 1}`} onClick={(event) => go(event, index)}>
            {title}
          </a>
        ))}
      </nav>
    </details>
  );
}
