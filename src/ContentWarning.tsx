// İçerik uyarısı: etiket, yazıdan önceki uyarı ekranı ve onayın tarayıcıda saklanması.
import { useEffect, useState } from 'react';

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

type Warned = { id: number; createdAt: string; contentWarning?: string | null };

// Onay yazının değişmeyen `id` değerine ve uyarı metnine bağlıdır: `slug` başlıkla, `createdAt`
// yayımla değişir. Eski onaylar `createdAt` anahtarındadır.
function storedWarning(key: number | string): string | null {
  try {
    return localStorage.getItem(`${PREFIX}${key}`);
  } catch {
    return null;
  }
}

function storeWarning(id: number, warning: string) {
  try {
    localStorage.setItem(`${PREFIX}${id}`, warning);
  } catch {
    // Onay saklanamazsa yazı sonraki açılışta yeniden sorulabilir.
  }
}

// `needsConfirmation`, yazar olmayan birine yazı gösterilmeden önce onay gerektiğini söyler.
export function useContentWarning(article: Warned | null) {
  // Depo kullanılamasa da buton yazıyı açar.
  const [accepted, setAccepted] = useState<string | null>(null);
  const warning = article?.contentWarning;
  const id = article?.id;
  const current = article ? storedWarning(article.id) : null;
  // Eski kayda yalnızca `id` anahtarında kayıt yoksa bakılır.
  const legacy =
    !!article && !!warning && current === null && storedWarning(article.createdAt) === warning;
  const needsConfirmation =
    !!article && !!warning && accepted !== warning && current !== warning && !legacy;

  // Eski onay `id` anahtarına da yazılır; böylece yayımdan sonra da geçerli kalır.
  useEffect(() => {
    if (legacy && id !== undefined && warning) storeWarning(id, warning);
  }, [legacy, id, warning]);

  function accept() {
    if (!article || !warning) return;
    storeWarning(article.id, warning);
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
