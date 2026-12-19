// PNG and JPG export (Phase 8, stage 8.3): the export SVG, with its fonts embedded, is drawn as an
// image onto a canvas of the pixel size for the dpi, on white, then encoded by the browser. The dpi
// is written into the file (`raster.ts`). Everything happens here; the image is a blob: URL, which the
// security policy allows (`img-src 'self' data: blob:`).
import { t } from '../i18n/t';
import type { Project } from '../model/schema';
import { fitsCanvas, maxDpi, pixelSize, setJpegDpi, setPngDpi, type RasterFormat } from './raster';
import { embedFonts, pageOf, pictureSvg, type ExportTarget } from './svgExport';

export interface RasterOptions {
  format: RasterFormat;
  dpi: number;
  /** JPG quality in per cent (ignored for PNG). */
  quality: number;
}

export async function exportRaster(
  project: Project,
  target: ExportTarget,
  { format, dpi, quality }: RasterOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const page = pageOf(project, target);
  const px = pixelSize(page, dpi);
  if (!fitsCanvas(px)) throw new Error(t('picture.tooLarge', { dpi, max: maxDpi(page) }));

  const svg = await pictureSvg(project, target);
  await embedFonts(svg);
  // Drawn at the pixel size itself, so the browser renders the vectors at full resolution instead
  // of enlarging a small picture. The viewBox stays in mm.
  svg.setAttribute('width', String(px.w));
  svg.setAttribute('height', String(px.h));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }),
  );
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = px.w;
    canvas.height = px.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(t('picture.canvasFailed'));
    // Always on white: JPG has no transparency, and the paper is white.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px.w, px.h);
    ctx.drawImage(image, 0, 0, px.w, px.h);
    const type = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, type, quality / 100);
    });
    // A canvas the browser could not allocate gives no file.
    if (!blob) throw new Error(t('picture.canvasFailed'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return format === 'png' ? setPngDpi(bytes, dpi) : setJpegDpi(bytes, dpi);
  } finally {
    URL.revokeObjectURL(url);
    // Frees the canvas memory at once (hundreds of MB for a large page).
    canvas.width = 0;
    canvas.height = 0;
  }
}
