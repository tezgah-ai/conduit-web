// Baş harfli avatarın data URL'ini tarayıcının okuyacağı gibi çözen test yardımcıları.
import { expect } from 'vitest';

export function avatarSvg(src: string | null | undefined): Element {
  expect(src ?? '').toMatch(/^data:image\/svg\+xml[;,]/);
  const markup = decodeURIComponent(src!.slice(src!.indexOf(',') + 1));
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
  expect(parsed.getElementsByTagName('parsererror'), markup).toHaveLength(0);
  const svg = parsed.documentElement;
  expect(svg.localName).toBe('svg');
  expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
  return svg;
}

export const avatarLetter = (src: string | null | undefined) =>
  avatarSvg(src).getElementsByTagName('text')[0]?.textContent?.trim();
