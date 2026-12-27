// Dar ekrandaki alt çubuk: hangi sayfada olduğu ve kaydırmaya nasıl tepki verdiği.
import { useEffect, useState, useSyncExternalStore } from 'react';

// Bundan küçük oynamalar yön değişikliği sayılmaz.
const JITTER_PX = 8;

// Makale sayfasında ve editörde alt çubuk yoktur.
export function hasBottomBar(pathname: string): boolean {
  return !/^\/(article\/|editor(\/|$))/i.test(pathname);
}

// `public/styles.css`'teki dar ekran kurallarıyla aynı sınır.
const NARROW_QUERY = '(max-width: 899.98px)';

function subscribeNarrow(listener: () => void) {
  const query = window.matchMedia?.(NARROW_QUERY);
  query?.addEventListener('change', listener);
  return () => query?.removeEventListener('change', listener);
}

export function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia?.(NARROW_QUERY).matches ?? false,
  );
}

// Sırayla verilen kaydırma konumlarından alt çubuğun gizli olup olmayacağını söyler.
// İlk konum yalnızca başlangıç noktasıdır.
export function createScrollTracker(): (scrollY: number, maxScrollY: number) => boolean {
  let anchor: number | null = null;
  let hidden = false;

  return (scrollY, maxScrollY) => {
    // iOS uçlarda esnerken sınırların dışında konum bildirir.
    const y = Math.max(0, Math.min(scrollY, maxScrollY));
    if (anchor === null || y === 0) {
      hidden = false;
      anchor = y;
    } else if (Math.abs(y - anchor) >= JITTER_PX) {
      hidden = y > anchor;
      anchor = y;
    } else if (hidden ? y > anchor : y < anchor) {
      // Titreme payı, o yönde varılan en uç noktadan ölçülür.
      anchor = y;
    }
    return hidden;
  };
}

// `key` adrese bağlıdır: adres değişince çubuk yeniden görünür. `show` çubuğu elle geri getirir.
// `active` yalnızca çubuk ekrandayken doğrudur; değilse kaydırma dinlenmez.
export function useBottomBarHidden(key: string, active: boolean) {
  const [hidden, setHidden] = useState(false);
  const [shows, setShows] = useState(0);

  useEffect(() => {
    if (!active) return;
    const track = createScrollTracker();
    const update = () =>
      setHidden(track(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [key, shows, active]);

  return { hidden: active && hidden, show: () => setShows((count) => count + 1) };
}
