import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_MAX_SIDE,
  crc32,
  defaultDpi,
  dpiChoices,
  fitsCanvas,
  jpegDpi,
  maxDpi,
  pixelSize,
  pixelsPerMetre,
  pngDpi,
  setJpegDpi,
  setPngDpi,
} from './raster';

const A4 = { w: 210, h: 297 };
const A0 = { w: 841, h: 1189 };
const WIDE = { w: 1500, h: 600 };

describe('pixel sizes', () => {
  it('gives A4 at 150, 300 and 600 dpi the usual sizes', () => {
    expect(pixelSize(A4, 150)).toEqual({ w: 1240, h: 1754 });
    expect(pixelSize(A4, 300)).toEqual({ w: 2480, h: 3508 });
    expect(pixelSize(A4, 600)).toEqual({ w: 4961, h: 7016 });
  });

  it('fits A0 at 300 dpi, but not at 600', () => {
    expect(fitsCanvas(pixelSize(A0, 300))).toBe(true);
    expect(fitsCanvas(pixelSize(A0, 600))).toBe(false);
  });

  it('finds the highest dpi that fits, exactly at the limit', () => {
    const top = maxDpi(WIDE);
    expect(top).toBe(277);
    expect(fitsCanvas(pixelSize(WIDE, top))).toBe(true);
    expect(fitsCanvas(pixelSize(WIDE, top + 1))).toBe(false);
    expect(pixelSize(WIDE, top).w).toBeLessThanOrEqual(CANVAS_MAX_SIDE);
    // The largest page there is (decision 10) still gets something.
    expect(maxDpi({ w: 5080, h: 5080 })).toBeGreaterThanOrEqual(1);
    expect(fitsCanvas(pixelSize({ w: 5080, h: 5080 }, maxDpi({ w: 5080, h: 5080 })))).toBe(true);
  });

  it('offers 150, 300 and 600, and the largest that fits when one does not', () => {
    expect(dpiChoices(A4)).toEqual([
      { dpi: 150, fits: true },
      { dpi: 300, fits: true },
      { dpi: 600, fits: true },
    ]);
    expect(dpiChoices(WIDE)).toEqual([
      { dpi: 150, fits: true },
      { dpi: 277, fits: true, largest: true },
      { dpi: 300, fits: false },
      { dpi: 600, fits: false },
    ]);
    expect(defaultDpi(A4)).toBe(300);
    expect(defaultDpi(WIDE)).toBe(277);
  });
});

/** A real 1 × 1 PNG, without pHYs. */
function tinyPng(extra: Uint8Array[] = []): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const idat = new Uint8Array(deflateSync(Buffer.from([0, 255, 255, 255])));
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra.map((e) => chunk('pHYs', e)),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  ];
  return new Uint8Array(Buffer.concat(parts));
}

/** The chunk types of a PNG, each with a correct CRC. */
function chunks(png: Uint8Array): string[] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const types: string[] = [];
  for (let at = 8; at < png.length;) {
    const length = v.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    expect(v.getUint32(at + 8 + length), type).toBe(crc32(png.subarray(at + 4, at + 8 + length)));
    types.push(type);
    at += 12 + length;
  }
  return types;
}

describe('dpi in the files', () => {
  it('computes the CRC-32 that PNG uses', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
  });

  it('writes one pHYs chunk after IHDR, in pixels per metre', () => {
    const out = setPngDpi(tinyPng(), 300);
    expect(chunks(out)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(pixelsPerMetre(300)).toBe(11811);
    expect(pngDpi(out)).toBe(300);
    expect(pngDpi(tinyPng())).toBeUndefined();
  });

  it('replaces a pHYs chunk that is already there', () => {
    const old = new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1]);
    const out = setPngDpi(tinyPng([old]), 600);
    expect(chunks(out)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(pngDpi(out)).toBe(600);
  });

  it('sets the JFIF density of a JPEG to dots per inch', () => {
    // SOI, then APP0 JFIF as browsers write it (density 1:1 without unit), then EOI.
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00,
      0x01, 0x00, 0x00, 0xff, 0xd9,
    ]);
    const out = setJpegDpi(jpeg, 300);
    expect(out.length).toBe(jpeg.length);
    expect(jpegDpi(out)).toBe(300);
    expect(jpegDpi(jpeg)).toBeUndefined();
    expect([...out.subarray(18)]).toEqual([...jpeg.subarray(18)]);
  });

  it('adds a JFIF segment to a JPEG without one', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x02, 0xff, 0xd9]);
    const out = setJpegDpi(jpeg, 150);
    expect(jpegDpi(out)).toBe(150);
    expect([...out.subarray(20)]).toEqual([...jpeg.subarray(2)]);
  });

  it('refuses what is not a PNG or JPEG', () => {
    expect(() => setPngDpi(new Uint8Array([1, 2, 3]), 300)).toThrow('not a PNG');
    expect(() => setJpegDpi(new Uint8Array([1, 2, 3]), 300)).toThrow('not a JPEG');
  });
});
