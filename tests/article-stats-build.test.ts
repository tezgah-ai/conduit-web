// @vitest-environment node
// add-article-stats: `/stats` sayfasının kodu (`src/StatsPage.tsx`) ana pakette değildir.
import { build } from 'vite';
import { expect, test } from 'vitest';

type Chunk = {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  imports: string[];
  moduleIds: string[];
};

test('[add-article-stats#2.1] the statistics page is built outside the initial JavaScript', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const outputs = (Array.isArray(result) ? result : [result]) as unknown as {
    output: (Chunk | { type: 'asset' })[];
  }[];
  const chunks = outputs
    .flatMap(({ output }) => output)
    .filter((item): item is Chunk => item.type === 'chunk');
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));

  const initial = new Set(chunks.filter((chunk) => chunk.isEntry));
  for (const chunk of initial) {
    for (const name of chunk.imports) initial.add(byName.get(name)!);
  }
  const hasStatsPage = (chunk: Chunk) =>
    chunk.moduleIds.some((id) => id.replace(/\\/g, '/').endsWith('/src/StatsPage.tsx'));

  expect(chunks.some(hasStatsPage)).toBe(true);
  expect([...initial].some(hasStatsPage)).toBe(false);
}, 60000);
