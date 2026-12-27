import { useEffect, useState } from 'react';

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

  return (
    <>
      <button className="btn btn-sm btn-outline-secondary" type="button" onClick={copy}>
        {copies > 0 ? 'Link Kopyalandı' : 'Linki Kopyala'}
      </button>
      {manualLink !== null && (
        <input
          className="form-control"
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
