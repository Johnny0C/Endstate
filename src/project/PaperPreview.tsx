// A white page at the paper's true aspect ratio, in mm units. Used in the new-project dialog and
// on the project page until the sheet itself is drawn (stage 2.4).
import { t } from '../i18n/t';
import type { LayoutNode, SheetTemplate } from '../model/template';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Block rectangles by the template's fractions alone (no minimum sizes: a thumbnail only). */
export function fractionRects(node: LayoutNode | undefined, r: Rect): Rect[] {
  if (!node) return [];
  if (node.type === 'block') return [r];
  let offset = 0;
  return node.children.flatMap((child, i) => {
    const f = node.sizes[i] ?? 0;
    const part =
      node.direction === 'row'
        ? { x: r.x + offset * r.w, y: r.y, w: f * r.w, h: r.h }
        : { x: r.x, y: r.y + offset * r.h, w: r.w, h: f * r.h };
    offset += f;
    return fractionRects(child, part);
  });
}

interface Props {
  widthMm: number;
  heightMm: number;
  /** Largest size on screen, in CSS px. */
  maxPx: number;
  /** Draws the template's block outlines inside the margins. */
  template?: SheetTemplate;
}

export function PaperPreview({ widthMm, heightMm, maxPx, template }: Props) {
  const scale = maxPx / Math.max(widthMm, heightMm);
  const m = template?.marginsMm;
  const blocks =
    template && m
      ? fractionRects(template.root, {
          x: m.left,
          y: m.top,
          w: widthMm - m.left - m.right,
          h: heightMm - m.top - m.bottom,
        })
      : [];
  return (
    <svg
      className="paper-preview"
      data-testid="paper"
      data-width-mm={widthMm}
      data-height-mm={heightMm}
      width={Math.round(widthMm * scale)}
      height={Math.round(heightMm * scale)}
      viewBox={`0 0 ${widthMm} ${heightMm}`}
      role="img"
      aria-label={t('newProject.preview', { w: widthMm, h: heightMm })}
    >
      <rect className="paper-preview__page" x={0} y={0} width={widthMm} height={heightMm} />
      {blocks.map((b, i) => (
        <rect
          key={i}
          className="paper-preview__block"
          x={b.x}
          y={b.y}
          width={b.w}
          height={b.h}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
