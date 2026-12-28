import { lazy, useState, type ComponentProps, type ComponentType } from 'react';
import { matchPath, useLocation, type Location } from 'react-router';
import type { ArticlePage } from './ArticlePage';
import { loadFromServer } from './pageReload';

type Props = ComponentProps<typeof ArticlePage>;

let loaded: ComponentType<Props> | undefined;
let prefetch: Promise<void> | undefined;
let prefetchFailed = false;

async function fetchCode() {
  loaded = (await import('./ArticlePage')).ArticlePage;
  return loaded;
}

// Arkadan indirme: hatası ekrana yansımaz, makale açılırken kod yeniden istenir.
export function prefetchArticlePage() {
  if (loaded) return;
  prefetch ??= fetchCode().then(
    () => {},
    () => {
      prefetchFailed = true;
    },
  );
}

// Sunucu makale adresine cevap veremiyorsa baştan yükleme tarayıcının hata sayfasını gösterirdi.
async function isReachable(url: string) {
  try {
    return (await fetch(url, { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

const onArticlePage = () => matchPath('/article/:slug', window.location.pathname) !== null;

async function open(): Promise<{ default: ComponentType<Props> }> {
  await prefetch;
  try {
    return { default: loaded ?? (await fetchCode()) };
  } catch (error) {
    // Tarayıcı başarısız dynamic import'u saklayabilir: makale adresi baştan yüklenir. Yeni
    // belgede arkadan indirme denenmediği için aynı hata tekrar yükleme başlatmaz.
    if (!prefetchFailed || !(await isReachable(window.location.href))) throw error;
    // Beklerken ziyaretçi makaleden ayrılmış olabilir: açık olan sayfa yeniden yüklenmez.
    if (!onArticlePage()) throw error;
    loadFromServer(window.location.href);
    return new Promise(() => {});
  }
}

let rejected = false;
let lastVisit: Location | undefined;

function createLazyPage() {
  return lazy(() =>
    open().catch((error: unknown) => {
      rejected = true;
      throw error;
    }),
  );
}

let LazyArticlePage = createLazyPage();

// `lazy` reddedilen yüklemeyi saklar; sonraki gezinmede yenisi oluşturulur. Aynı gezinmede
// yenilenmez: yoksa hata ekranı yerine yeniden deneme döngüsü oluşurdu.
function lazyPageFor(visit: Location) {
  if (rejected && visit !== lastVisit) {
    rejected = false;
    LazyArticlePage = createLazyPage();
  }
  lastVisit = visit;
  return LazyArticlePage;
}

export function LoadableArticlePage(props: Props) {
  const location = useLocation();
  // İnmiş kod doğrudan çizilir; `lazy` bir an "Yükleniyor…" gösterirdi. Seçim açılışta sabitlenir.
  const [Page] = useState(() => loaded ?? lazyPageFor(location));
  return <Page {...props} />;
}
