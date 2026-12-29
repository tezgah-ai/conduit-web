// @vitest-environment node
// add-sitemap: web sunucusu (dev ve preview) `/sitemap.xml` ve `/robots.txt` isteklerini API'ye
// yönlendirir. Gerçek sunucular `vite.config.ts` ile açılır; API yerine istekleri kaydeden bir
// sahte sunucu durur.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, preview } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

type Running = { origin: string; close: () => Promise<void> };

const received: string[] = [];
let upstream: Server;
let dist: string;
let previousApiUrl: string | undefined;

const originOf = (server: { address(): AddressInfo | string | null }) =>
  `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

beforeAll(async () => {
  upstream = createHttpServer((request, response) => {
    received.push(request.url!);
    response.writeHead(200, { 'Content-Type': 'application/x-fake-api' });
    response.end(`api:${request.url}`);
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  previousApiUrl = process.env.API_URL;
  process.env.API_URL = originOf(upstream);

  dist = await mkdtemp(join(tmpdir(), 'sitemap-dist-'));
  await writeFile(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
});

afterAll(async () => {
  if (previousApiUrl === undefined) delete process.env.API_URL;
  else process.env.API_URL = previousApiUrl;
  upstream.closeAllConnections();
  await new Promise((resolve) => upstream.close(resolve));
  await rm(dist, { recursive: true, force: true });
});

beforeEach(() => {
  received.length = 0;
});

async function startDev(): Promise<Running> {
  const server = await createServer({
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  await server.listen();
  return { origin: originOf(server.httpServer!), close: () => server.close() };
}

async function startPreview(): Promise<Running> {
  const server = await preview({
    logLevel: 'silent',
    build: { outDir: dist },
    preview: { host: '127.0.0.1', port: 0 },
  });
  return { origin: originOf(server.httpServer), close: () => server.close() };
}

describe.each([
  ['dev', startDev],
  ['preview', startPreview],
])('%s server', (_name, start) => {
  let web: Running;

  beforeAll(async () => {
    web = await start();
  }, 60000);

  afterAll(async () => {
    await web?.close();
  });

  const get = async (path: string) => {
    const response = await fetch(web.origin + path);
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      body: await response.text(),
    };
  };

  test.each([
    ['/sitemap.xml', '/api/sitemap.xml'],
    ['/robots.txt', '/api/robots.txt'],
  ])('[add-sitemap#2.1] %s is answered by the API at %s', async (path, apiPath) => {
    const response = await get(path);

    expect(response.body).toBe(`api:${apiPath}`);
    expect(response.status).toBe(200);
    expect(response.type).toBe('application/x-fake-api');
    expect(received).toEqual([apiPath]);
  });

  test('[add-sitemap#2.2] only the two exact paths are rerouted, other addresses do not change', async () => {
    const others = [
      '/',
      '/article/robots.txt',
      '/article/sitemap.xml',
      '/sitemap.xml.bak',
      '/sitemap.xmlx',
      '/sitemap_xml',
      '/sitemap.xml/x',
      '/sitemap',
      '/robots.txt.bak',
      '/robots_txt',
      '/robots.txt/x',
      '/robots',
    ];
    for (const path of others) await get(path);
    expect(received).toEqual([]);

    // `/api` altındaki adresler API'ye yolu değişmeden gider.
    const apiPaths = ['/api/articles?limit=1', '/api/sitemap.xml', '/api/robots.txt'];
    for (const path of apiPaths) expect((await get(path)).body).toBe(`api:${path}`);
    expect(received).toEqual(apiPaths);

    received.length = 0;
    expect((await get('/sitemap.xml')).body).toBe('api:/api/sitemap.xml');
    expect((await get('/robots.txt')).body).toBe('api:/api/robots.txt');
    expect(received).toEqual(['/api/sitemap.xml', '/api/robots.txt']);
  });
});
