import { useEffect, useState } from 'react';
import { LinkIcon } from './Icons';

// `Link Kopyalandı` yazısının ekranda kaldığı süre.
const COPIED_MS = 2000;

export function CopyLinkButton({ slug }: { slug: string }) {
  // Başarılı kopyalama sayısı; 0 ise `Linki Kopyala` gösterilir. Her artış süreyi baştan başlatır.
  const [copies, setCopies] = useState(0);
  // Panoya yazılamadıysa elle kopyalanacak link.
  const [manualLink, setManualLink] = useState<string | null>(null);

  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  async function copy() {
    const link = `${window.location.origin}/article/${encodeURIComponent(slug)}`;
    try {
      // Clipboard API'si olmayan tarayıcıda bu satır da hata verir.
      await navigator.clipboard.writeText(link);
      setManualLink(null);
      setCopies((count) => count + 1);
    } catch {
      setCopies(0);
      setManualLink(link);
    }
  }

  const label = copies > 0 ? 'Link Kopyalandı' : 'Linki Kopyala';

  return (
    <>
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        title={label}
        onClick={copy}
      >
        <LinkIcon />
        <span className="visually-hidden">{label}</span>
      </button>
      {/* Bölge hep durur ki ekran okuyucu eklenen bildirimi duyursun. */}
      <div role="status">
        {copies > 0 && <span className="article-toast">Link Kopyalandı</span>}
      </div>
      {manualLink !== null && (
        <input
          className="form-control article-toolbar-link"
          type="text"
          aria-label="Makale linki"
          readOnly
          value={manualLink}
          onFocus={(event) => event.target.select()}
        />
      )}
    </>
  );
}
