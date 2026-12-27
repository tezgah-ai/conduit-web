import { Component, Suspense, type ReactNode } from 'react';
import { loadFromServer } from './pageReload';

// Her sayfanın kendi sınırı vardır (`key`): router gezinmeyi transition içinde yaptığı için ortak
// bir sınır "Yükleniyor…" göstermez, eski sayfayı ekranda tutardı.
export function PageLoading({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="container page">
          <p>Yükleniyor…</p>
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

type Props = { resetKey: string; children: ReactNode };
type State = { resetKey: string; failed: boolean };

export class PageErrorBoundary extends Component<Props, State> {
  state: State = { resetKey: this.props.resetKey, failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // Adres değişince hata durumu sıfırlanır.
  static getDerivedStateFromProps({ resetKey }: Props, state: State) {
    return resetKey === state.resetKey ? null : { resetKey, failed: false };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="container page">
        <p>Sayfa yüklenemedi</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => loadFromServer(window.location.href)}
        >
          Yeniden dene
        </button>
      </div>
    );
  }
}
