import { useLayoutEffect, useSyncExternalStore } from 'react';

export type ReadingSize = 'small' | 'normal' | 'large' | 'xlarge';
export type ReadingFont = 'serif' | 'sans';
export type Paper = 'on' | 'off';

// Anahtarlar, değerler ve varsayılanlar `index.html`'deki ilk çizim öncesi script ile aynı olmalıdır.
const SIZE_KEY = 'reading-size';
const FONT_KEY = 'reading-font';
const PAPER_KEY = 'paper';

// Tanınmayan değer varsayılan sayılır.
function storedSize(): ReadingSize {
  const value = localStorage.getItem(SIZE_KEY);
  return value === 'small' || value === 'large' || value === 'xlarge' ? value : 'normal';
}

function storedFont(): ReadingFont {
  return localStorage.getItem(FONT_KEY) === 'sans' ? 'sans' : 'serif';
}

function storedPaper(): Paper {
  return localStorage.getItem(PAPER_KEY) === 'on' ? 'on' : 'off';
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function store(key: string, value: string) {
  localStorage.setItem(key, value);
  listeners.forEach((listener) => listener());
}

export const setReadingSize = (size: ReadingSize) => store(SIZE_KEY, size);
export const setReadingFont = (font: ReadingFont) => store(FONT_KEY, font);
export const setPaper = (paper: Paper) => store(PAPER_KEY, paper);

export function useReadingPreferences() {
  return {
    size: useSyncExternalStore(subscribe, storedSize),
    font: useSyncExternalStore(subscribe, storedFont),
    paper: useSyncExternalStore(subscribe, storedPaper),
  };
}

// Seçimleri `html` öğesine uygular; kâğıt zemin yalnızca makale sayfasında görünür.
export function useReadingAttributes(onArticlePage: boolean) {
  const { size, font, paper } = useReadingPreferences();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-reading-size', size);
    root.setAttribute('data-reading-font', font);
    root.setAttribute('data-paper', onArticlePage ? paper : 'off');
  }, [size, font, paper, onArticlePage]);
}
