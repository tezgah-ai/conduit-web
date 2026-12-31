// Başka siteye giden linklerin ayrımı ve işaretinin ortak parçaları.

// Ekran okuyucuya işaretin söylediği.
export const NEW_TAB_LABEL = 'yeni sekmede açılır';

export const EXTERNAL_PATH = 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6';

// `http`/`https` olup alan adı ya da portu sayfanınkinden farklı adres dıştır; çözülemeyen adres
// dış sayılmaz.
export function isExternalLink(href: string, pageUrl: string): boolean {
  try {
    const page = new URL(pageUrl);
    const url = new URL(href, page);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return url.hostname !== page.hostname || url.port !== page.port;
  } catch {
    return false;
  }
}
