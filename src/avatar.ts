// Profil fotoğrafı olmayan kullanıcının avatarı: username'in baş harfini taşıyan SVG data URL.

// XML 1.0'ın kabul etmediği karakterler (tek kalmış surrogate'ler dahil); biri bile resmi bozar.
const XML_INVALID = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

function initial(username: string) {
  // Yayma operatörü code point'lere böler; emoji gibi karakterler yarıda kesilmez.
  const [first = ''] = [...username];
  if (XML_INVALID.test(first)) return '?';
  // Büyütme birden çok karakter verebilir (ß → SS); yalnızca ilk code point gösterilir.
  const [upper = ''] = [...first.toLocaleUpperCase('tr-TR')];
  return upper;
}

export function avatarSrc({ username, image }: { username: string; image: string | null }) {
  if (image) return image;
  const letter = initial(username).replace(/[&<>]/g, (char) => XML_ESCAPES[char]);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">' +
    '<rect width="64" height="64" fill="#999"/>' +
    '<text x="32" y="32" dy=".35em" text-anchor="middle" font-family="sans-serif" ' +
    `font-size="32" fill="white">${letter}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
