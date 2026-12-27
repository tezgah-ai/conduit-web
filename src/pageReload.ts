// Tarayıcı sayfayı sunucudan baştan alır.
export function loadFromServer(url: string) {
  if (url === window.location.href) window.location.reload();
  else window.location.assign(url);
}
