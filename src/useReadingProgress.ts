// Makale gövdesinde ulaşılan yeri ölçer: ilerlemeyi bildirir ve kalınan yere dönme butonunu yönetir.
import { useEffect, useState, type RefObject } from 'react';
import { saveProgress } from './api';
import { storedToken } from './session';

// Kaydırma bu kadar durunca bildirilir; spec en geç 2 saniye ister.
const REPORT_DELAY = 1000;

// Gövdedeki görsellerin hepsi yüklenince (ya da yüklenemeyince) bir kez `ready` çağrılır:
// öncesinde gövdenin yüksekliği belli değildir.
function whenImagesLoaded(content: HTMLElement, ready: () => void): () => void {
  const failed = new Set<EventTarget>();
  let done = false;
  let first: number | undefined;
  function stop() {
    window.clearTimeout(first);
    content.removeEventListener('load', check, true);
    content.removeEventListener('error', fail, true);
  }
  function check() {
    const images = Array.from(content.querySelectorAll('img'));
    if (done || !images.every((image) => image.complete || failed.has(image))) return;
    done = true;
    stop();
    ready();
  }
  function fail(event: Event) {
    if (event.target) failed.add(event.target);
    check();
  }
  // Görsellerin `load` ve `error` olayları yukarı çıkmaz: capture aşamasında dinlenir.
  content.addEventListener('load', check, true);
  content.addEventListener('error', fail, true);
  // İlk bakış bir tur sonradır: gövdenin üstüne sonradan çizilen `İçindekiler` de yerleşmiş olur.
  first = window.setTimeout(check);
  return stop;
}

// Ekranın alt kenarının ulaştığı yer, gövdenin yüzdesi olarak (0-100).
function reachedPercent(content: HTMLElement): number {
  const { top, bottom, height } = content.getBoundingClientRect();
  if (height <= 0) return 0;
  // Kesirli piksel yüzünden gövde sonu 100'ün altında kalmasın.
  if (bottom <= window.innerHeight + 1) return 100;
  return Math.max(0, Math.floor(((window.innerHeight - top) / height) * 100));
}

// `slug` null ise (oturumsuz ziyaretçi, taslak, yüklenen sayfa) hiçbir şey bildirilmez.
export function useReportProgress(
  contentRef: RefObject<HTMLDivElement | null>,
  slug: string | null,
  saved: number,
) {
  useEffect(() => {
    const content = contentRef.current;
    const token = storedToken();
    if (slug === null || !content || !token) return;
    // Kaydedilen ya da gönderilen en büyük değer; yalnızca bundan büyüğü gönderilir.
    let sent = saved;
    let pending = 0;
    let timer: number | undefined;
    let ready = false;
    let scrolled = false;

    function flush() {
      window.clearTimeout(timer);
      if (pending <= sent) return;
      sent = pending;
      saveProgress(slug!, token!, sent);
    }
    function record(percent: number) {
      pending = Math.max(pending, percent);
      window.clearTimeout(timer);
      if (pending > sent) timer = window.setTimeout(flush, REPORT_DELAY);
    }
    function onScroll() {
      scrolled = true;
      if (ready) record(reachedPercent(content!));
    }
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') flush();
    }

    // Belgedeki kaydırma ve görünürlük olayları window'a yukarı çıkarak da ulaşır.
    window.addEventListener('scroll', onScroll);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const stopWaiting = whenImagesLoaded(content, () => {
      ready = true;
      const { bottom, height } = content.getBoundingClientRect();
      // Sayfanın başından bakınca tamamı ekrana sığan gövde kaydırmadan okunmuş sayılır.
      const fits = height > 0 && bottom + window.scrollY <= window.innerHeight;
      if (fits) record(100);
      else if (scrolled) record(reachedPercent(content));
    });

    return () => {
      stopWaiting();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    };
    // `saved` yalnızca başlangıç değeridir.
  }, [contentRef, slug]);
}

// Dönen değer null değilse buton gösterilir; çağrılınca kalınan yeri ekranın alt kenarına getirir.
export function useResume(
  contentRef: RefObject<HTMLDivElement | null>,
  slug: string | null,
  saved: number,
): (() => void) | null {
  const [offered, setOffered] = useState(false);

  useEffect(() => {
    const content = contentRef.current;
    if (slug === null || !content || saved <= 0 || saved >= 100) return;
    const startedReading = () => window.scrollY > window.innerHeight / 2;
    let stopWaiting = () => {};
    function dismiss() {
      stopWaiting();
      window.removeEventListener('scroll', onScroll);
      setOffered(false);
    }
    function onScroll() {
      if (startedReading()) dismiss();
    }
    window.addEventListener('scroll', onScroll);
    stopWaiting = whenImagesLoaded(content, () => {
      const { top, height } = content.getBoundingClientRect();
      if (!startedReading() && top + (height * saved) / 100 > window.innerHeight) setOffered(true);
    });
    return dismiss;
    // `saved` yalnızca sayfa açılırkenki değerdir.
  }, [contentRef, slug]);

  if (!offered) return null;
  return () => {
    const content = contentRef.current!;
    const { top, height } = content.getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + top + (height * saved) / 100 - window.innerHeight,
    });
    setOffered(false);
  };
}
