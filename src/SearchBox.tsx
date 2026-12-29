import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';

export const SEARCH_MAX_LENGTH = 100;
const SEARCH_DELAY_MS = 300;

// Boş değer varsayılandır: adreste parametresi yoktur.
const PERIODS = [
  { value: '', text: 'Tüm zamanlar' },
  { value: 'week', text: 'Son bir hafta' },
  { value: 'month', text: 'Son bir ay' },
  { value: 'year', text: 'Son bir yıl' },
] as const;
const SORTS = [
  { value: '', text: 'En yeni' },
  { value: 'favorites', text: 'En çok beğenilen' },
] as const;
const FILTERS = [
  { name: 'period', label: 'Tarih aralığı', options: PERIODS },
  { name: 'sort', label: 'Sıralama', options: SORTS },
] as const;

// Adresteki arama seçimleri; tanınmayan değer varsayılan sayılır (`undefined`).
export function readSearchFilters(params: URLSearchParams) {
  return {
    period: PERIODS.find(({ value }) => value === params.get('period'))?.value || undefined,
    sort: SORTS.find(({ value }) => value === params.get('sort'))?.value || undefined,
  };
}

// `q` adresteki arama metnidir. Kutu yazılanı tutar, kısa bir bekleme sonra adrese işler.
// `apply`, kırpılmış metni adresin parametrelerine yazar; render'lar arasında aynı kalmalıdır.
export function useSearchDraft(q: string, apply: (params: URLSearchParams, text: string) => void) {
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

  // Kutunun ve seçimlerin yazdığı adres; henüz işlenmemiş metin korunur.
  const write = useCallback(
    (params: URLSearchParams) =>
      navigate({ search: params.toString() }, { replace: true, state: { fromSearchBox: true } }),
    [navigate],
  );

  useEffect(() => {
    if (!draft.pending) return;
    const timer = setTimeout(() => {
      setDraft((current) => ({ ...current, pending: false }));
      const text = draft.text.trim();
      if (text === q.trim()) return;
      const params = new URLSearchParams(location.search);
      apply(params, text);
      write(params);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, q, location.search, write, apply]);

  const change = (text: string) => setDraft({ key: location.key, text, pending: true });

  return { text: draft.text, change, write };
}

// Yeni arama Genel Akış'ın ilk sayfasıdır: `page` ve `feed` taşınmaz.
function applyHomeSearch(params: URLSearchParams, text: string) {
  params.delete('page');
  params.delete('feed');
  if (text) params.set('q', text);
  else {
    // Arama seçimleri yalnızca aramayla birlikte yaşar.
    params.delete('q');
    params.delete('period');
    params.delete('sort');
  }
}

export function SearchBox({ q }: { q: string }) {
  const location = useLocation();
  const { text: draft, change, write } = useSearchDraft(q, applyHomeSearch);
  const filters = readSearchFilters(new URLSearchParams(location.search));

  // Seçim değişince ilk sayfa gösterilir.
  function choose(name: 'period' | 'sort', value: string) {
    const params = new URLSearchParams(location.search);
    params.delete('page');
    params.delete('feed');
    if (value) params.set(name, value);
    else params.delete(name);
    write(params);
  }

  return (
    <form className="search-form" role="search" onSubmit={(event) => event.preventDefault()}>
      <fieldset className="form-group">
        <input
          className="form-control"
          type="text"
          name="q"
          placeholder="Makale ara"
          aria-label="Makale ara"
          maxLength={SEARCH_MAX_LENGTH}
          value={draft}
          onChange={(event) => change(event.target.value)}
        />
      </fieldset>
      {q.trim() !== '' && (
        <div className="search-filters">
          {FILTERS.map(({ name, label, options }) => (
            <select
              className="form-control"
              name={name}
              aria-label={label}
              value={filters[name] ?? ''}
              onChange={(event) => choose(name, event.target.value)}
              key={name}
            >
              {options.map(({ value, text }) => (
                <option value={value} key={value}>
                  {text}
                </option>
              ))}
            </select>
          ))}
        </div>
      )}
    </form>
  );
}
