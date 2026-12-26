export const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

const pad = (value: number) => String(value).padStart(2, '0');

// `datetime-local` alanının biçimi (`YYYY-MM-DDTHH:mm`), tarayıcının yerel saatiyle.
export function toLocalInput(value: string): string {
  const date = new Date(value);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Yerel saati UTC'ye çevirir. Çevrilemeyen değer (boş dahil) olduğu gibi kalır; reddetmek
// API'ye aittir.
export function fromLocalInput(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export const formatSchedule = (value: string) =>
  `Scheduled for ${toLocalInput(value).replace('T', ' ')}`;

// Dakikada 200 sözcükle, yukarı yuvarlanmış ve en az 1. Sözcük, boşluklarla ayrılan ve en az bir
// harf ya da rakam içeren parçadır.
export function readingMinutes(body: string): number {
  const count = body.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
  return Math.max(1, Math.ceil(count / 200));
}
