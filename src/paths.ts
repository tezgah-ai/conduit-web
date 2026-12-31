// Menünün ve `App`'in kullandığı adresler. Sayfa dosyalarından ayrıdır: onları ana pakete çekmez.
export const READING_LIST_PATH = '/reading-list';
export const STATS_PATH = '/stats';
export const LISTS_PATH = '/lists';
export const NOTES_PATH = '/notes';
export const COMMENTS_PATH = '/comments';
export const SENTENCES_PATH = '/sentences';
export const HISTORY_PATH = '/history';
export const READING_SUMMARY_PATH = '/reading-summary';
export const REMINDERS_PATH = '/reminders';

// Makalenin paylaşılan tam adresi: kopyalanan link ve çıktıdaki adres satırı.
export const articleUrl = (slug: string) =>
  `${window.location.origin}/article/${encodeURIComponent(slug)}`;

// Taslağın paylaşım linkinin tam adresi.
export const draftUrl = (token: string) =>
  `${window.location.origin}/draft/${encodeURIComponent(token)}`;

// Okuma listesinin paylaşım linkinin tam adresi.
export const sharedListUrl = (token: string) =>
  `${window.location.origin}/shared-list/${encodeURIComponent(token)}`;
