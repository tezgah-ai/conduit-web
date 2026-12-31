// Hatırlatma günleri okuyucunun yerel takvimindedir; günler `YYYY-MM-DD` biçimindedir.

// Seçilebilen en uzak gün: bugünden bu kadar gün sonrası.
const MAX_DAYS = 365;
// Seçilen günde hatırlatmanın yerel saati.
const HOUR = 9;

export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Bugünden `days` takvim günü sonrası; yaz saati geçişinde de gün kaymaz.
export function dayAfter(days: number): string {
  const now = new Date();
  return localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, HOUR));
}

// Günün yerel 09:00'u; gün boşsa, yarından önceyse ya da çok ilerideyse `null`.
export function remindInstant(day: string): string | null {
  if (day === '' || day < dayAfter(1) || day > dayAfter(MAX_DAYS)) return null;
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, HOUR).toISOString();
}
