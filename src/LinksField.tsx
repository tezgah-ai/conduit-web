import type { ProfileLink } from './api';

const MAX_LINKS = 5;

// İki alanı da boş satır adres sayılmaz; yarım satır API'ye gider ve oradan hata alır.
export const filledLinks = (links: ProfileLink[]) =>
  links.filter((link) => link.name.trim() || link.url.trim());

type Props = {
  links: ProfileLink[];
  onChange: (links: ProfileLink[]) => void;
};

// Ayarlardaki profil adresi satırları. Doğrulama API'ye aittir.
export function LinksField({ links, onChange }: Props) {
  function edit(index: number, changes: Partial<ProfileLink>) {
    onChange(links.map((link, at) => (at === index ? { ...link, ...changes } : link)));
  }

  function move(index: number, step: -1 | 1) {
    const next = [...links];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  }

  const action = (label: string, disabled: boolean, onClick: () => void) => (
    <button
      className="btn btn-sm btn-outline-secondary"
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <fieldset className="form-group">
      {links.map((link, index) => (
        <div className="link-row" key={index}>
          <input
            className="form-control"
            type="text"
            aria-label="Adres adı"
            placeholder="Adres adı"
            value={link.name}
            onChange={(event) => edit(index, { name: event.target.value })}
          />
          <input
            className="form-control"
            type="text"
            inputMode="url"
            aria-label="Web adresi"
            placeholder="Web adresi"
            value={link.url}
            onChange={(event) => edit(index, { url: event.target.value })}
          />
          <div className="link-actions">
            {action('Yukarı taşı', index === 0, () => move(index, -1))}
            {action('Aşağı taşı', index === links.length - 1, () => move(index, 1))}
            {action('Adresi sil', false, () => onChange(links.filter((_, at) => at !== index)))}
          </div>
        </div>
      ))}
      {action('Adres ekle', links.length >= MAX_LINKS, () =>
        onChange([...links, { name: '', url: '' }]),
      )}
    </fieldset>
  );
}
