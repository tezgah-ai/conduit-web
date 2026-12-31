// Tarayıcının indirme yolu: geçici nesne adresine giden `download` bağlantısı tıklanır.
export function saveFile(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
