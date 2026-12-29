import { useEffect, useLayoutEffect, useRef,useState, type KeyboardEvent } from 'react';
import { fetchSeriesNames } from './api';

type Props = {
  value: string;
  token: string;
  disabled?: boolean;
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

const PHONE_QUERY = '(max-width: 599.98px)';
// `public/styles.css`'te listenin alanla arasındaki boşluk.
const LIST_GAP = 4;
// Kaydırılan alanın ekranın üst kenarına bırakılan pay.
const TOP_SPACE = 8;
const OPTION_HEIGHT = 44;

// Telefonda alanı ve açılan listeyi yapışık yayımla çubuğunun üstünde tutar: önce sayfayı
// kaydırır, yer yine yetmezse listeyi kısaltır (liste kendi içinde kayar).
function keepAboveBar(field: HTMLElement, list: HTMLElement) {
  list.style.maxHeight = '';
  if (!window.matchMedia?.(PHONE_QUERY).matches) return;
  const bar = field.closest('form')?.querySelector<HTMLElement>('.publish-bar');
  const limit = window.innerHeight - (bar?.offsetHeight ?? 0);
  const { top, bottom } = field.getBoundingClientRect();
  const overflow = bottom + LIST_GAP + list.offsetHeight - limit;
  // Alanın üstü ekrandan çıkmaz; ekranın yukarısında kalmışsa geri getirilir.
  const delta = Math.min(Math.max(overflow, 0), top - TOP_SPACE);
  if (delta !== 0) window.scrollBy({ top: delta, behavior: 'instant' });
  const space = limit - field.getBoundingClientRect().bottom - LIST_GAP;
  if (space < list.offsetHeight) list.style.maxHeight = `${Math.max(space, OPTION_HEIGHT)}px`;
}

export function SeriesField({ value, token, disabled, onChange }: Props) {
  const [names, setNames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  // İşaretli öneri; -1 ise hiçbiri.
  const [active, setActive] = useState(-1);
  const requested = useRef(false);
  const marked = useRef<HTMLLIElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const typed = seriesKey(value);
  const matches = names.filter((name) => name !== value && seriesKey(name).includes(typed));
  const shown = open && matches.length > 0;

  useLayoutEffect(() => {
    if (shown) keepAboveBar(input.current!, list.current!);
  }, [shown, matches.length]);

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
        ref={input}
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
        disabled={disabled}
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
          ref={list}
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
