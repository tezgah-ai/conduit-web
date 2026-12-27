import {
  setPaper,
  setReadingFont,
  setReadingSize,
  useReadingPreferences,
  type ReadingFont,
  type ReadingSize,
} from './readingPreferences';
import { setTheme, useTheme } from './theme';

type Background = 'white' | 'paper' | 'night';

const SIZES: [ReadingSize, string][] = [
  ['small', 'Küçük'],
  ['normal', 'Normal'],
  ['large', 'Büyük'],
  ['xlarge', 'En büyük'],
];

const FONTS: [ReadingFont, string][] = [
  ['serif', 'Tırnaklı'],
  ['sans', 'Düz'],
];

const BACKGROUNDS: [Background, string][] = [
  ['white', 'Beyaz'],
  ['paper', 'Kâğıt'],
  ['night', 'Gece'],
];

// `Gece` kâğıt seçimine dokunmaz: açık temaya dönülünce kâğıt geri gelir.
function chooseBackground(background: Background) {
  if (background === 'night') {
    setTheme('dark');
  } else {
    setPaper(background === 'paper' ? 'on' : 'off');
    setTheme('light');
  }
}

type GroupProps<T extends string> = {
  label: string;
  options: [T, string][];
  selected: T;
  onSelect: (value: T) => void;
};

function Group<T extends string>({ label, options, selected, onSelect }: GroupProps<T>) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {options.map(([value, text]) => (
        <button
          key={value}
          className="btn btn-sm btn-outline-secondary"
          type="button"
          aria-pressed={value === selected}
          onClick={() => onSelect(value)}
        >
          {text}
        </button>
      ))}
    </fieldset>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ReadingSettings({ open, onOpenChange }: Props) {
  const { size, font, paper } = useReadingPreferences();
  const { theme } = useTheme();
  const background = theme === 'dark' ? 'night' : paper === 'on' ? 'paper' : 'white';

  return (
    <div className="reading-settings">
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        title="Okuma ayarları"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <span aria-hidden="true">Aa</span>
        <span className="visually-hidden">Okuma ayarları</span>
      </button>
      {open && (
        <div className="reading-panel">
          <Group label="Yazı boyutu" options={SIZES} selected={size} onSelect={setReadingSize} />
          <Group label="Yazı tipi" options={FONTS} selected={font} onSelect={setReadingFont} />
          <Group
            label="Zemin"
            options={BACKGROUNDS}
            selected={background}
            onSelect={chooseBackground}
          />
        </div>
      )}
    </div>
  );
}
