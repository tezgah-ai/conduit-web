import { useEffect, useRef, useState } from 'react';
import { createShareLink, deleteShareLink, fetchShareLink } from './api';
import { storedToken } from './session';

// `Link Kopyalandı` yazısının ekranda kaldığı süre.
const COPIED_MS = 2000;

type Props = {
  // Linkin yönetildiği API adresi.
  path: string;
  // Token'dan paylaşılacak tam adresi üretir.
  linkUrl: (token: string) => string;
  sessionToken: string;
  onErrors: (errors: string[]) => void;
};

// Yazarın taslağındaki ve sahibin okuma listesindeki paylaşım linki.
export function ShareLinkSection({ path, linkUrl, sessionToken, onErrors }: Props) {
  // `undefined`: link henüz okunmadı ya da okunamadı; `null`: link yok.
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  // Başarılı kopyalama sayısı; her artış bildirimin süresini baştan başlatır.
  const [copies, setCopies] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const token = () => storedToken() ?? sessionToken;

  useEffect(() => {
    let active = true;
    fetchShareLink(path, token()).then((result) => {
      if (!active) return;
      if (result.ok) setLink(result.token);
      else if (result.errors.length > 0) onErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, [path]);

  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  async function create() {
    onErrors([]);
    setBusy(true);
    const result = await createShareLink(path, token());
    if (result.ok) setLink(result.token);
    else onErrors(result.errors);
    setBusy(false);
  }

  async function cancel() {
    onErrors([]);
    setBusy(true);
    const result = await deleteShareLink(path, token());
    if (result.ok) {
      setCopies(0);
      setLink(null);
    } else {
      onErrors(result.errors);
    }
    setBusy(false);
  }

  async function copy(url: string) {
    try {
      // Clipboard API'si olmayan tarayıcıda bu satır da hata verir.
      await navigator.clipboard.writeText(url);
      setCopies((count) => count + 1);
    } catch {
      // Alan seçili bırakılır; link elle kopyalanır.
      setCopies(0);
      field.current?.focus();
      field.current?.select();
    }
  }

  if (link === undefined) return null;
  const url = link === null ? null : linkUrl(link);

  return (
    <div className="share-link">
      {url === null ? (
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={busy}
          onClick={create}
        >
          Paylaşım Linki Oluştur
        </button>
      ) : (
        <>
          <input
            ref={field}
            className="form-control"
            type="text"
            aria-label="Paylaşım linki"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
          <div className="btn-row">
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              onClick={() => copy(url)}
            >
              Paylaşım Linkini Kopyala
            </button>
            <button
              className="btn btn-sm btn-outline-danger"
              type="button"
              disabled={busy}
              onClick={cancel}
            >
              Paylaşım Linkini İptal Et
            </button>
          </div>
        </>
      )}
      {/* Bölge hep durur ki ekran okuyucu eklenen bildirimi duyursun. */}
      <div role="status">
        {copies > 0 && <span className="article-toast">Link Kopyalandı</span>}
      </div>
    </div>
  );
}
