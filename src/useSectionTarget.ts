// Adresin `#` parçasıyla eşleşen `##` başlığını görünüme getirir ve okuyan kendisi bir şey yapana
// kadar, sonradan yüklenen içerik yerini değiştirse de, orada tutar.
import { useEffect, type RefObject } from 'react';
import { sectionNames } from './sectionNames';

// Okuyanın sayfayı kendisi yönettiğini gösteren olaylar.
const READER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'mousedown', 'keydown'];

function findHeading(content: HTMLElement, hash: string): HTMLElement | null {
  let wanted: string;
  try {
    wanted = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  const headings = Array.from(content.querySelectorAll('h2'));
  const names = sectionNames(headings.map((heading) => heading.textContent ?? ''));
  return headings[names.indexOf(wanted)] ?? null;
}

// `slug` null ise (yüklenen sayfa, taslak) adresin parçasına bakılmaz.
export function useSectionTarget(
  contentRef: RefObject<HTMLElement | null>,
  slug: string | null,
  hash: string,
) {
  useEffect(() => {
    const content = contentRef.current;
    if (slug === null || !content || !hash) return;
    const heading = findHeading(content, hash);
    if (!heading) return;

    // Üst boşluk başlığın `scroll-margin-top` değeridir.
    const align = () => heading.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    align();

    // Kapak, seri bölümü ve resimler sayfanın boyunu sonradan değiştirir.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
    observer?.observe(document.body);
    // Resimlerin `load` ve `error` olayları yukarı çıkmaz: capture aşamasında dinlenir.
    content.addEventListener('load', align, true);
    content.addEventListener('error', align, true);

    function stop() {
      observer?.disconnect();
      content!.removeEventListener('load', align, true);
      content!.removeEventListener('error', align, true);
      for (const name of READER_EVENTS) window.removeEventListener(name, stop, true);
    }
    for (const name of READER_EVENTS) window.addEventListener(name, stop, true);
    return stop;
  }, [contentRef, slug, hash]);
}
