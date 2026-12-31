// Makalenin `İşlemler` alt çubuğu: tek satıra sığıp sığmadığı gerçek yerleşimden okunur.
import { useLayoutEffect } from 'react';

// `public/styles.css`'teki alt çubuk kurallarıyla aynı sınır.
const BOTTOM_TOOLBAR_QUERY = '(max-width: 1099.98px)';

// Tek satırda `footer`, bildirim ve bölüm linki alanı yerini bu yükseklikten alır.
const HEIGHT_PROPERTY = '--toolbar-height';

// Akışta yer kaplayan öğelerin hepsi dikeyde ortak bir şeridi paylaşıyorsa çubuk tek satırdır.
// Ölçüm yoksa `false` döner ve iki satırlık ölçüler geçerli kalır.
function isSingleRow(toolbar: HTMLElement): boolean {
  const boxes = Array.from(toolbar.children)
    .filter((item) => !/^(absolute|fixed)$/.test(getComputedStyle(item).position))
    .map((item) => item.getBoundingClientRect())
    .filter((box) => box.height > 0);
  return (
    boxes.length > 0 &&
    Math.max(...boxes.map((box) => box.top)) < Math.min(...boxes.map((box) => box.bottom))
  );
}

export function useToolbarLayout(toolbar: HTMLElement | null) {
  useLayoutEffect(() => {
    if (!toolbar) return;
    const root = document.documentElement;

    function measure() {
      const narrow = window.matchMedia?.(BOTTOM_TOOLBAR_QUERY).matches ?? false;
      const single = narrow && isSingleRow(toolbar!);
      toolbar!.classList.toggle('single-row', single);
      if (single) {
        const { height } = toolbar!.getBoundingClientRect();
        root.style.setProperty(HEIGHT_PROPERTY, `${height}px`);
      } else root.style.removeProperty(HEIGHT_PROPERTY);
    }

    // Çubuğun genişliği ve düğmelerin boyutu (metin, font) satır sayısını değiştirebilir.
    const sizes = window.ResizeObserver ? new ResizeObserver(measure) : null;
    function observeSizes() {
      sizes?.disconnect();
      sizes?.observe(toolbar!);
      for (const item of toolbar!.children) sizes?.observe(item);
    }
    // Oturum ya da yazarlık belli olunca düğmeler sonradan eklenir.
    const content = new MutationObserver(() => {
      observeSizes();
      measure();
    });

    observeSizes();
    content.observe(toolbar, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', measure);
    document.fonts?.addEventListener('loadingdone', measure);
    measure();

    return () => {
      sizes?.disconnect();
      content.disconnect();
      window.removeEventListener('resize', measure);
      document.fonts?.removeEventListener('loadingdone', measure);
      root.style.removeProperty(HEIGHT_PROPERTY);
    };
  }, [toolbar]);
}
