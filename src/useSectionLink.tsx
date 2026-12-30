// Bölüm linkini panoya yazar; sonucu gösteren bildirimi ya da elle kopyalama alanını verir.
import { useEffect, useState } from 'react';
import { articleUrl } from './paths';

// `Link Kopyalandı` yazısının ekranda kaldığı süre.
const COPIED_MS = 2000;

export function useSectionLink(slug: string) {
  // Başarılı kopyalama sayısı; 0 ise bildirim yoktur. Her artış süreyi baştan başlatır.
  const [copies, setCopies] = useState(0);
  // Panoya yazılamadıysa elle kopyalanacak link.
  const [manualLink, setManualLink] = useState<string | null>(null);

  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  async function copy(name: string) {
    const link = `${articleUrl(slug)}#${name}`;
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

  const feedback = (
    <>
      {/* Bölge hep durur ki ekran okuyucu eklenen bildirimi duyursun. */}
      <div role="status">
        {copies > 0 && <span className="article-toast">Link Kopyalandı</span>}
      </div>
      {manualLink !== null && (
        <input
          key={manualLink}
          className="form-control section-link-field"
          type="text"
          aria-label="Bölüm linki"
          readOnly
          autoFocus
          value={manualLink}
          onFocus={(event) => event.target.select()}
          onBlur={() => setManualLink(null)}
        />
      )}
    </>
  );

  return { copy, feedback };
}
