// Gövdedeki ilerleme (0-100): kaydırılan mesafe / gövdenin sonunu ekranın alt kenarına getiren mesafe.
// Gövde kaydırmadan ekrana sığıyorsa null döner.
export function readingProgress(
  scrollY: number,
  contentBottom: number,
  viewportHeight: number,
): number | null {
  const distance = contentBottom - viewportHeight;
  if (distance <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((scrollY / distance) * 100)));
}
