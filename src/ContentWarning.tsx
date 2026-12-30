// İçerik uyarısı: etiket, yazıdan önceki uyarı ekranı ve onayın tarayıcıda saklanması.
import { useState } from 'react';

const PREFIX = 'contentWarningAccepted:';

const warningText = (warning: string) => `İçerik uyarısı: ${warning}`;

// Kartta, `Sıradaki yazı` alanında ve geçmiş satırında görünür.
export function ContentWarningLabel({ warning }: { warning: string | null | undefined }) {
  if (!warning) return null;
  return <p className="content-warning-label">{warningText(warning)}</p>;
}

// Açılan yazıda gövdenin üstündeki satır.
export function ContentWarningNote({ warning }: { warning: string | null | undefined }) {
  if (!warning) return null;
  return <p className="content-warning-note">{warningText(warning)}</p>;
}

type Warned = { createdAt: string; contentWarning?: string | null };

// Onay yazının değişmeyen `createdAt` değerine ve uyarı metnine bağlıdır: `slug` başlıkla değişir.
function storedWarning(createdAt: string): string | null {
  try {
    return localStorage.getItem(`${PREFIX}${createdAt}`);
  } catch {
    return null;
  }
}

// `needsConfirmation`, yazar olmayan birine yazı gösterilmeden önce onay gerektiğini söyler.
export function useContentWarning(article: Warned | null) {
  // Depo kullanılamasa da buton yazıyı açar.
  const [accepted, setAccepted] = useState<string | null>(null);
  const warning = article?.contentWarning;
  const needsConfirmation =
    !!article && !!warning && accepted !== warning && storedWarning(article.createdAt) !== warning;

  function accept() {
    if (!article || !warning) return;
    try {
      localStorage.setItem(`${PREFIX}${article.createdAt}`, warning);
    } catch {
      // Onay saklanamazsa yazı sonraki açılışta yeniden sorulur.
    }
    setAccepted(warning);
  }

  return { needsConfirmation, accept };
}

type GateProps = { title: string; author: string; warning: string; onAccept: () => void };

export function ContentWarningGate({ title, author, warning, onAccept }: GateProps) {
  return (
    <div className="article-page">
      <div className="container page content-warning-gate">
        <h1>{title}</h1>
        <p>{author}</p>
        <p>{warningText(warning)}</p>
        <button className="btn btn-primary" type="button" onClick={onAccept}>
          Yine de oku
        </button>
      </div>
    </div>
  );
}
