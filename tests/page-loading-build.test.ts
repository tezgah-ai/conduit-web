// @vitest-environment node
import { build } from 'vite';
import { expect, test } from 'vitest';

const PAGES = [
  'ArticlePage',
  'AuthPage',
  'EditorPage',
  'NotificationsPage',
  'PasswordPages',
  'ProfilePage',
  'ReadingListPage',
  'SettingsPage',
];

type Chunk = {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  imports: string[];
  moduleIds: string[];
};

// Ana sayfanın listeyi göstermeden önce indirdiği JavaScript: giriş paketi ve statik import'ları.
test('[speed-up-first-load#1.8] the initial JavaScript of the build has no other page and no markdown-it', async () => {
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
  const modules = [...initial].flatMap((chunk) => chunk.moduleIds.map((id) => id.replace(/\\/g, '/')));

  expect(modules.some((id) => id.endsWith('/src/HomePage.tsx'))).toBe(true);
  expect(
    modules.filter(
      (id) =>
        id.includes('/node_modules/markdown-it/') ||
        PAGES.some((page) => id.endsWith(`/src/${page}.tsx`)),
    ),
  ).toEqual([]);
}, 60000);
