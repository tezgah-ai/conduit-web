import type { ArticleSource } from './api';
import { MAX_SOURCES } from './sources';

type Props = {
  sources: ArticleSource[];
  disabled: boolean;
  onChange: (sources: ArticleSource[]) => void;
};

// Editördeki kaynak satırları. Doğrulama API'ye aittir.
export function SourcesField({ sources, disabled, onChange }: Props) {
  function edit(index: number, changes: Partial<ArticleSource>) {
    onChange(sources.map((source, at) => (at === index ? { ...source, ...changes } : source)));
  }

  function move(index: number, step: -1 | 1) {
    const next = [...sources];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  }

  const action = (label: string, inactive: boolean, onClick: () => void) => (
    <button
      className="btn btn-sm btn-outline-secondary"
      type="button"
      disabled={disabled || inactive}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <fieldset className="form-group sources-field">
      {sources.map((source, index) => (
        <div className="source-row" key={index}>
          <input
            className="form-control"
            type="text"
            aria-label="Kaynak adı"
            placeholder="Kaynak adı"
            value={source.name}
            disabled={disabled}
            onChange={(event) => edit(index, { name: event.target.value })}
          />
          <input
            className="form-control"
            type="text"
            inputMode="url"
            aria-label="Kaynak adresi"
            placeholder="Kaynak adresi"
            value={source.url}
            disabled={disabled}
            onChange={(event) => edit(index, { url: event.target.value })}
          />
          <div className="source-actions">
            {action('Yukarı taşı', index === 0, () => move(index, -1))}
            {action('Aşağı taşı', index === sources.length - 1, () => move(index, 1))}
            {action('Kaynağı sil', false, () => onChange(sources.filter((_, at) => at !== index)))}
          </div>
        </div>
      ))}
      {action('Kaynak ekle', sources.length >= MAX_SOURCES, () =>
        onChange([...sources, { name: '', url: '' }]),
      )}
    </fieldset>
  );
}
