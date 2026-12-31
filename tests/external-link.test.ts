// add-external-link-marks 1.1: dış link ayrımı.
//
// Coder için sözleşme: `src/externalLink.ts`, `isExternalLink(href: string, pageUrl: string): boolean`
// fonksiyonunu dışa verir. `href` linkte yazan adres, `pageUrl` sayfanın tam adresidir.
import { expect, test } from 'vitest';
import { isExternalLink } from '../src/externalLink';

const PAGE = 'https://conduit.test/article/ejderha';

test.each([
  ['/register'],
  ['register'],
  ['../profile/jake'],
  ['?sayfa=2'],
  ['#hazirlik'],
  [''],
  ['https://conduit.test/register'],
  ['http://conduit.test/register'],
  ['https://conduit.test:443/register'],
  ['HTTPS://CONDUIT.TEST/register'],
  ['//conduit.test/register'],
])('[add-external-link-marks#1.1] "%s" is a link of the site', (href) => {
  expect(isExternalLink(href, PAGE)).toBe(false);
});

test.each([
  ['https://example.com/docs'],
  ['http://example.com/docs'],
  ['HTTPS://EXAMPLE.COM/docs'],
  ['//example.com/a'],
  ['https://blog.conduit.test/a'],
  ['https://conduit.test.example.com/a'],
  ['https://conduit.test:8443/a'],
  ['https://conduit.test@example.com/a'],
  ['https://example.com/?u=https://conduit.test/'],
])('[add-external-link-marks#1.1] "%s" is external', (href) => {
  expect(isExternalLink(href, PAGE)).toBe(true);
});

test('[add-external-link-marks#1.1] the port of the page is compared', () => {
  const page = 'http://localhost:4173/article/ejderha';
  expect(isExternalLink('http://localhost:4173/register', page)).toBe(false);
  expect(isExternalLink('http://localhost:5000/register', page)).toBe(true);
  expect(isExternalLink('http://localhost/register', page)).toBe(true);
});

test('[add-external-link-marks#1.1] a parent domain of the page is external', () => {
  expect(isExternalLink('https://conduit.test/', 'https://blog.conduit.test/a')).toBe(true);
});

test.each([
  ['mailto:jake@example.com'],
  ['ftp://example.com/dosya'],
  ['tel:+905550000000'],
  ['http://'],
  ['http://['],
  ['https://exa mple.com/'],
  ['http://example.com:99999/'],
])('[add-external-link-marks#1.1] "%s" is not counted as external and does not throw', (href) => {
  expect(isExternalLink(href, PAGE)).toBe(false);
});
