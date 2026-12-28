import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { fetchSeriesNames } from './api';

type Props = {
  value: string;
  token: string;
  onChange: (value: string) => void;
};

// API'nin karşılaştırma anahtarı: boşluklar düzenlenir, `İ`, `I`, `ı` harfleri `i` olur, sonra
// casefold. JS'te casefold yoktur; büyük harften küçüğe çevirmek (`ß` -> `ss`) ona karşılık gelir.
const seriesKey = (name: string) =>
  name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[İIı]/g, 'i')
    .toUpperCase()
    .toLowerCase()
    .replaceAll('ς', 'σ');

export function SeriesField({ value, token, onChange }: Props) {
  const [names, setNames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  // İşaretli öneri; -1 ise hiçbiri.
  const [active, setActive] = useState(-1);
  const requested = useRef(false);
  const marked = useRef<HTMLLIElement>(null);

  const typed = seriesKey(value);
  const matches = names.filter((name) => name !== value && seriesKey(name).includes(typed));
  const shown = open && matches.length > 0;

  useEffect(() => {
    marked.current?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  function show() {
    setOpen(true);
    if (requested.current) return;
    requested.current = true;
    fetchSeriesNames(token).then(setNames);
  }

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(name: string) {
    onChange(name);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      // Enter formu gönderip makaleyi yayımlamamalı.
      event.preventDefault();
      if (shown && active >= 0 && active < matches.length) choose(matches[active]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!shown) {
        show();
        return;
      }
      const down = event.key === 'ArrowDown';
      const last = matches.length - 1;
      setActive((current) => {
        if (down) return current >= last ? 0 : current + 1;
        return current <= 0 ? last : current - 1;
      });
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      close();
    }
  }

  return (
    <fieldset className="form-group series-field">
      <input
        className="form-control"
        name="series"
        type="text"
        placeholder="Seri adı"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? 'series-suggestions' : undefined}
        aria-activedescendant={shown && active >= 0 ? `series-option-${active}` : undefined}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(-1);
          show();
        }}
        onFocus={show}
        onClick={show}
        onBlur={close}
        onKeyDown={onKeyDown}
      />
      {shown && (
        <ul
          className="series-suggestions"
          id="series-suggestions"
          role="listbox"
          // Listeye basmak (kaydırma çubuğu dahil) odağı alandan almamalı.
          onMouseDown={(event) => event.preventDefault()}
        >
          {matches.map((name, index) => (
            <li
              key={name}
              id={`series-option-${index}`}
              ref={index === active ? marked : undefined}
              role="option"
              aria-selected={index === active}
              onClick={() => choose(name)}
            >
              {name}
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
