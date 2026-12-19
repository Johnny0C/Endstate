// PNG and JPG export (Phase 8, stage 8.3), the pure part: pixel sizes for a page and a dpi, the
// browser's canvas limit, and the dpi written into the files so that other programs print them at
// their true size (PNG `pHYs`, JPEG JFIF density). Drawing on the canvas is in `rasterExport.ts`.

export type RasterFormat = 'png' | 'jpg';

/** The dpi choices offered; 300 is the default (plan 8, question 3). */
export const DPI_CHOICES = [150, 300, 600] as const;
export const DEFAULT_DPI = 300;
/** JPG quality choices in per cent; 90 is the default. */
export const JPG_QUALITIES = [95, 90, 80, 70] as const;
export const DEFAULT_JPG_QUALITY = 90;

/**
 * The largest canvas the browser draws: Chromium and Edge refuse a side over 16,384 px or more than
 * 268,435,456 pixels (16,384²). A canvas past that stays empty, so we refuse first.
 */
export const CANVAS_MAX_SIDE = 16_384;
export const CANVAS_MAX_AREA = 268_435_456;

const MM_PER_INCH = 25.4;

/** Pixels for a page in mm at a dpi: A4 at 300 dpi is 2480 × 3508. */
export function pixelSize(page: { w: number; h: number }, dpi: number): { w: number; h: number } {
  return {
    w: Math.max(1, Math.round((page.w / MM_PER_INCH) * dpi)),
    h: Math.max(1, Math.round((page.h / MM_PER_INCH) * dpi)),
  };
}

/** Whether a canvas of this size can be drawn. */
export function fitsCanvas(px: { w: number; h: number }): boolean {
  return px.w <= CANVAS_MAX_SIDE && px.h <= CANVAS_MAX_SIDE && px.w * px.h <= CANVAS_MAX_AREA;
}

/** The highest whole dpi at which the page still fits the canvas limit (at least 1). */
export function maxDpi(page: { w: number; h: number }): number {
  // A first guess from the sides and the area, then a step down for rounding.
  const side = (CANVAS_MAX_SIDE * MM_PER_INCH) / Math.max(page.w, page.h);
  const area = Math.sqrt(CANVAS_MAX_AREA / (page.w * page.h)) * MM_PER_INCH;
  let dpi = Math.max(1, Math.floor(Math.min(side, area)));
  while (dpi > 1 && !fitsCanvas(pixelSize(page, dpi))) dpi--;
  return dpi;
}

export interface DpiChoice {
  dpi: number;
  /** False when the page at this dpi is larger than the browser can draw. */
  fits: boolean;
  /** The highest dpi that fits, added when a standard choice does not. */
  largest?: boolean;
}

/** The dpi list for a page: the standard choices, and the largest that fits when one of them does not. */
export function dpiChoices(page: { w: number; h: number }): DpiChoice[] {
  const top = maxDpi(page);
  const list: DpiChoice[] = DPI_CHOICES.map((dpi) => ({ dpi, fits: dpi <= top }));
  if (top < Math.max(...DPI_CHOICES)) {
    list.push({ dpi: top, fits: true, largest: true });
    list.sort((a, b) => a.dpi - b.dpi);
  }
  return list;
}

/** The dpi picked first: 300, or the largest that fits when 300 does not. */
export function defaultDpi(page: { w: number; h: number }): number {
  return Math.min(DEFAULT_DPI, maxDpi(page));
}

// ---- dpi in the files ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 as PNG chunks use it. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Pixels per metre for a dpi, as `pHYs` stores it. */
export function pixelsPerMetre(dpi: number): number {
  return Math.round((dpi / MM_PER_INCH) * 1000);
}

/**
 * The PNG with a `pHYs` chunk for `dpi` (unit: metre), right after IHDR; an existing one is replaced.
 */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  if (PNG_SIGNATURE.some((b, i) => png[i] !== b)) throw new Error('not a PNG file');
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let at = 8;
  let added = false;
  while (at + 8 <= png.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const end = at + 12 + length;
    if (type !== 'pHYs') parts.push(png.subarray(at, end));
    if (type === 'IHDR' && !added) {
      parts.push(physChunk(dpi));
      added = true;
    }
    at = end;
  }
  if (!added) throw new Error('PNG file without IHDR');
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function physChunk(dpi: number): Uint8Array {
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  const ppm = pixelsPerMetre(dpi);
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1; // the unit is the metre
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  return chunk;
}

/** The dpi a PNG's `pHYs` chunk gives (undefined without one, or with another unit). */
export function pngDpi(png: Uint8Array): number | undefined {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  while (at + 8 <= png.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (type === 'pHYs' && png[at + 16] === 1)
      return Math.round((view.getUint32(at + 8) * MM_PER_INCH) / 1000);
    at += 12 + length;
  }
  return undefined;
}

const JFIF = [0x4a, 0x46, 0x49, 0x46, 0x00]; // "JFIF\0"

/**
 * The JPEG with its JFIF density set to `dpi` dots per inch. Browsers write a JFIF APP0 segment
 * (density 1:1, no unit); without one, a segment is added after SOI.
 */
export function setJpegDpi(jpeg: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('not a JPEG file');
  const hasJfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && JFIF.every((b, i) => jpeg[6 + i] === b);
  let out: Uint8Array<ArrayBuffer>;
  if (hasJfif) {
    out = new Uint8Array(jpeg);
  } else {
    // APP0: marker, length 16, "JFIF\0", version 1.01, then density (set below), no thumbnail.
    const app0 = [0xff, 0xe0, 0x00, 0x10, ...JFIF, 0x01, 0x01, 0, 0, 0, 0, 0, 0, 0];
    out = new Uint8Array(jpeg.length + app0.length);
    out.set(jpeg.subarray(0, 2));
    out.set(app0, 2);
    out.set(jpeg.subarray(2), 2 + app0.length);
  }
  const v = new DataView(out.buffer);
  out[13] = 1; // dots per inch
  v.setUint16(14, dpi);
  v.setUint16(16, dpi);
  return out;
}

/** The dpi of a JPEG's JFIF density (undefined without one, or without the inch unit). */
export function jpegDpi(jpeg: Uint8Array): number | undefined {
  const isJfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && JFIF.every((b, i) => jpeg[6 + i] === b);
  if (!isJfif || jpeg[13] !== 1) return undefined;
  return new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength).getUint16(14);
}
