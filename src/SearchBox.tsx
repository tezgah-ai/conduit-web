import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';

export const SEARCH_MAX_LENGTH = 100;
const SEARCH_DELAY_MS = 300;

// `q` adresteki arama metnidir. Kutu yazılanı tutar, kısa bir bekleme sonra adrese işler.
export function SearchBox({ q }: { q: string }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [draft, setDraft] = useState({ key: location.key, text: q, pending: false });

  // Adres dışarıdan değiştiyse kutu adresi izler; kutunun kendi yazdığı adres metni ezmez
  // (sondaki boşluk korunur). Geri/ileri adımı `POP` olduğu için dışarıdan sayılır.
  if (draft.key !== location.key) {
    const own = navigationType === 'REPLACE' && location.state?.fromSearchBox === true;
    setDraft(
      own ? { ...draft, key: location.key } : { key: location.key, text: q, pending: false },
    );
  }

  useEffect(() => {
    if (!draft.pending) return;
    const timer = setTimeout(() => {
      setDraft((current) => ({ ...current, pending: false }));
      const text = draft.text.trim();
      if (text === q.trim()) return;
      // Yeni arama Global Feed'in ilk sayfasıdır: `page` ve `feed` taşınmaz.
      const params = new URLSearchParams(location.search);
      params.delete('page');
      params.delete('feed');
      if (text) params.set('q', text);
      else params.delete('q');
      navigate(
        { search: params.toString() },
        { replace: true, state: { fromSearchBox: true } },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, q, location.search, navigate]);

  return (
    <form className="search-form" role="search" onSubmit={(event) => event.preventDefault()}>
      <fieldset className="form-group">
        <input
          className="form-control"
          type="text"
          name="q"
          placeholder="Search articles"
          aria-label="Search articles"
          maxLength={SEARCH_MAX_LENGTH}
          value={draft.text}
          onChange={(event) =>
            setDraft({ key: location.key, text: event.target.value, pending: true })
          }
        />
      </fieldset>
    </form>
  );
}
