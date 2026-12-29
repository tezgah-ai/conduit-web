// Bölüm adları: sayfa adresinin `#` parçasında `##` başlığını gösteren ad.

function baseName(title: string): string {
  const plain = title
    // Aksan ve `İ`nin noktası ayrı karaktere dönüşür ve atılır; `ı` ayrışmadığı için elle çevrilir.
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ı/g, 'i');
  return plain.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bolum';
}

// Başlık metinlerini sayfadaki sırasıyla alır, aynı sırada birbirinden farklı adlar döner.
export function sectionNames(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const base = baseName(title);
    let name = base;
    for (let suffix = 2; used.has(name); suffix++) name = `${base}-${suffix}`;
    used.add(name);
    return name;
  });
}
