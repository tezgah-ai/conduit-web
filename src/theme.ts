import { useEffect, useLayoutEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

// Anahtar ve seçim kuralı `index.html`'deki ilk çizim öncesi script ile aynı olmalıdır.
const THEME_KEY = 'theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function storedTheme(): Theme | null {
  const value = localStorage.getItem(THEME_KEY);
  return value === 'dark' || value === 'light' ? value : null;
}

function deviceTheme(): Theme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light';
}

// Butonla yapılan seçim cihaz tercihinden önce gelir; yalnızca seçim saklanır.
export function useTheme() {
  const [choice, setChoice] = useState(storedTheme);
  const [device, setDevice] = useState(deviceTheme);
  const theme = choice ?? device;

  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY);
    if (!query) return;
    const update = () => setDevice(query.matches ? 'dark' : 'light');
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    setChoice(next);
  }

  return { theme, toggleTheme };
}
