import type { ArticleSource } from './api';

export const MAX_SOURCES = 10;

// İki alanı da boş satır kaynak sayılmaz; yarım satır API'ye gider ve oradan hata alır.
export const filledSources = (sources: ArticleSource[]) =>
  sources.filter((source) => source.name.trim() || source.url.trim());
