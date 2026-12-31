import { useState } from 'react';
import { fetchFollowingOpml } from './api';
import { saveFile } from './saveFile';
import { storedToken } from './session';

// Takip edilen yazarların RSS adreslerini OPML dosyası olarak indirir.
export function OpmlDownload({ token }: { token: string }) {
  const [errors, setErrors] = useState<string[]>([]);
  const [empty, setEmpty] = useState(false);
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setErrors([]);
    setEmpty(false);
    setDownloading(true);
    const result = await fetchFollowingOpml(storedToken() ?? token);
    if (!result.ok) setErrors(result.errors);
    else if (await hasOutline(result.file)) saveFile(result.file, 'conduit-takip-ettiklerim.opml');
    else setEmpty(true);
    setDownloading(false);
  }

  return (
    <div className="opml-download">
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      <button
        className="btn btn-outline-secondary"
        type="button"
        disabled={downloading}
        onClick={download}
      >
        Takip Listesini İndir (OPML)
      </button>
      <p>Takip ettiğiniz yazarların RSS adresleri, okuyucunuza yüklemek için.</p>
      {empty && <p role="status">Henüz kimseyi takip etmiyorsunuz.</p>}
    </div>
  );
}

// Kimse takip edilmiyorsa belge geçerlidir ama hiç `outline` taşımaz.
async function hasOutline(file: Blob) {
  const opml = new DOMParser().parseFromString(await file.text(), 'text/xml');
  return opml.getElementsByTagName('outline').length > 0;
}
