// @vitest-environment node
// add-reading-history: `/history` sayfasının kodu, öteki okuyucu sayfaları gibi ana sayfanın ilk
// paketinde değildir. Sayfa dosyasının adına bakılmaz; sayfanın onay kutusunun metni aranır.
import { build } from 'vite';
import { expect, test } from 'vitest';

type Chunk = {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  imports: string[];
  code: string;
};

// Paketleyici Türkçe harfleri kaçışlı yazabilir.
const unescaped = (code: string) =>
  code.replace(/\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g, (_, long, short) =>
    String.fromCharCode(parseInt(long ?? short, 16)),
  );

test('[add-reading-history#2.1] the history page is built outside the initial JavaScript', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const outputs = (Array.isArray(result) ? result : [result]) as unknown as {
    output: (Chunk | { type: 'asset' })[];
  }[];
  const chunks = outputs
    .flatMap(({ output }) => output)
    .filter((item): item is Chunk => item.type === 'chunk');
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));

  const initial = new Set(chunks.filter((chunk) => chunk.isEntry));
  expect(initial.size).toBeGreaterThan(0);
  for (const chunk of initial) {
    for (const name of chunk.imports) initial.add(byName.get(name)!);
  }
  const holdsPage = (chunk: Chunk) => unescaped(chunk.code).includes('Okuma geçmişimi tut');

  expect(chunks.some(holdsPage)).toBe(true);
  expect([...initial].filter(holdsPage).map((chunk) => chunk.fileName)).toEqual([]);
}, 60000);
