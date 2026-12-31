// Adresin gösterdiği öğeyi (`##` başlığı, yorum kartı) görünüme getirir ve okuyan kendisi bir şey
// yapana kadar, sonradan yüklenen içerik yerini değiştirse de, orada tutar.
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
    return holdInView(heading, content);
  }, [contentRef, slug, hash]);
}

// `target` öğesini görünüme getirir ve okuyan kendisi bir şey yapana kadar orada tutar. `loads`
// altındaki resimlerin yüklenmesi yeniden hizalatır. Dönen fonksiyon bırakır.
export function holdInView(target: HTMLElement, loads: HTMLElement | Document): () => void {
  // Üst boşluk öğenin `scroll-margin-top` değeridir.
  // Son görülen kaydırma konumu ve öğenin o anda görünümdeki yeri.
  let lastY = 0;
  let lastTop = 0;
  const remember = () => {
    lastY = window.scrollY;
    lastTop = target.getBoundingClientRect().top;
  };
  // Kaydırma çubuğu girdi olayı göndermez; okuyan yalnızca konumdan anlaşılır. Öğe görünümde
  // yerinde kaldıysa (kendi hizalamamız, scroll anchoring) ya da kısalan sayfa konumu sonuna
  // kırptıysa kaydıran okuyan değildir.
  function readerScrolled() {
    const y = window.scrollY;
    if (Math.abs(y - lastY) <= 1) return false;
    if (Math.abs(target.getBoundingClientRect().top - lastTop) <= 1) return false;
    const { scrollHeight, clientHeight } = document.documentElement;
    return !(y < lastY && y >= scrollHeight - clientHeight - 1);
  }
  const scrollToTarget = () => {
    target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    remember();
  };
  // Okuyanın kaydırmasının `scroll` olayı gelmeden içerik yüklenebilir: önce konuma bakılır.
  const align = () => (readerScrolled() ? stop() : scrollToTarget());
  const onScroll = () => (readerScrolled() ? stop() : remember());

  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  // Öğeyi tarayıcının scroll anchoring'i değil, bu fonksiyon tutar.
  const root = document.documentElement;
  root.style.setProperty('overflow-anchor', 'none');
  scrollToTarget();

  // Kapak, seri bölümü ve resimler sayfanın boyunu sonradan değiştirir.
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
  observer?.observe(document.body);
  // Resimlerin `load` ve `error` olayları yukarı çıkmaz: capture aşamasında dinlenir.
  loads.addEventListener('load', align, true);
  loads.addEventListener('error', align, true);

  window.addEventListener('scroll', onScroll, true);

  function stop() {
    observer?.disconnect();
    root.style.removeProperty('overflow-anchor');
    window.removeEventListener('scroll', onScroll, true);
    loads.removeEventListener('load', align, true);
    loads.removeEventListener('error', align, true);
    for (const name of READER_EVENTS) window.removeEventListener(name, stop, true);
  }
  for (const name of READER_EVENTS) window.addEventListener(name, stop, true);
  return stop;
}
