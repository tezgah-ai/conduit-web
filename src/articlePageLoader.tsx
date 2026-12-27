import { lazy, useState, type ComponentProps, type ComponentType } from 'react';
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

async function open(): Promise<{ default: ComponentType<Props> }> {
  await prefetch;
  try {
    return { default: loaded ?? (await fetchCode()) };
  } catch (error) {
    // Tarayıcı başarısız dynamic import'u saklayabilir: makale adresi baştan yüklenir. Yeni
    // belgede arkadan indirme denenmediği için aynı hata tekrar yükleme başlatmaz.
    if (!prefetchFailed) throw error;
    loadFromServer(window.location.href);
    return new Promise(() => {});
  }
}

const LazyArticlePage = lazy(open);

export function LoadableArticlePage(props: Props) {
  // İnmiş kod doğrudan çizilir; `lazy` bir an "Yükleniyor…" gösterirdi. Seçim açılışta sabitlenir.
  const [Page] = useState(() => loaded ?? LazyArticlePage);
  return <Page {...props} />;
}
