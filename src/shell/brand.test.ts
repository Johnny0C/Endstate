// The brand files and licence texts the app ships are copies; these checks catch drift, and keep
// the interface colours readable.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMPONENT_LICENCES, FONT_LICENCES } from './licences';

const text = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('shipped copies', () => {
  it.each([
    ['favicon.svg', 'favicon.svg'],
    ['favicon.ico', 'favicon.ico'],
    ['apple-touch-icon-180.png', 'icons/apple-touch-icon-180.png'],
    ['icon-192.png', 'icons/icon-192.png'],
    ['icon-512.png', 'icons/icon-512.png'],
    ['icon-maskable-192.png', 'icons/icon-maskable-192.png'],
    ['icon-maskable-512.png', 'icons/icon-maskable-512.png'],
  ])('public/%s is the brand file', (copy, source) => {
    const read = (p: string) => (p.endsWith('.svg') ? text(p) : readFileSync(p).toString('base64'));
    expect(read(`public/${copy}`)).toBe(read(`brand/${source}`));
  });

  it.each([...COMPONENT_LICENCES, ...FONT_LICENCES])('the licence text of $name is current', (l) => {
    expect(text(`public/licences/${l.file}`)).toBe(text(l.source));
  });

  it('every package the app depends on is in the licence list', () => {
    const pkg = JSON.parse(text('package.json')) as { dependencies: Record<string, string> };
    const listed = [...COMPONENT_LICENCES, ...FONT_LICENCES].map((l) => l.source);
    const sameLicence: Record<string, string> = { 'react-dom': 'react' };
    // Font packages carry the font's own licence in LICENSE_FONT; only the font files ship.
    const missing = Object.keys(pkg.dependencies).filter(
      (d) =>
        !listed.includes(`node_modules/${sameLicence[d] ?? d}/LICENSE`) &&
        !listed.includes(`node_modules/${d}/LICENSE_FONT`),
    );
    expect(missing).toEqual([]);
  });
});

describe('interface colours', () => {
  const brand = text('brand/css/brand.css');
  const dark = brand.slice(brand.indexOf(':root[data-theme="dark"]'));
  const tokens = text('src/shell/tokens.css');

  /** A token's hex value, through the brand's dark theme and palette. */
  function hex(name: string): string {
    const find = (css: string, n: string) => new RegExp(`${n}:\\s*([^;]+);`).exec(css)?.[1];
    const value = find(tokens, name) ?? find(dark, name) ?? find(brand, name);
    if (!value) throw new Error(`no value for ${name}`);
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    return ref?.[1] ? hex(ref[1]) : value;
  }
  function luminance(h: string): number {
    const [r = 0, g = 0, b = 0] = [1, 3, 5]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a: string, b: string): number {
    const [x, y] = [luminance(hex(a)), luminance(hex(b))];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  const surfaces = ['--color-bg', '--color-surface', '--color-surface-raised'];
  it.each(['text', 'text-muted', 'text-faint', 'accent', 'accent-strong', 'warning', 'danger'])(
    '%s is readable on every surface (4.5:1)',
    (name) => {
      for (const s of surfaces) expect(contrast(`--color-${name}`, s)).toBeGreaterThanOrEqual(4.5);
    },
  );
  it('text on hovered, accent and danger buttons is readable', () => {
    expect(contrast('--color-text', '--color-surface-hover')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('--color-accent-strong', '--color-surface-hover')).toBeGreaterThanOrEqual(4.5);
    for (const s of ['accent', 'accent-strong', 'danger'])
      expect(contrast('--color-accent-contrast', `--color-${s}`)).toBeGreaterThanOrEqual(4.5);
  });
});
