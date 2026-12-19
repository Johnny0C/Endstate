// The sheet and single sketches as standalone SVG in mm (Phase 8, stage 8.1). The sheet is drawn from
// the items of pictureLayout.ts; sketches with the same SketchScene as on screen, inside an
// ExportMode provider (see render.ts in this folder), so editor marks are left out.
import { SketchScene } from '../canvas/SketchScene';
import type { Project, Sketch } from '../model/schema';
import { PAPER, type PictureItem, type SheetPictureLayout, type SketchPageLayout } from './pictureLayout';

const n = (v: number) => Math.round(v * 1000) / 1000;

/** A sketch at 1:1 in a box on the page, its content clipped to its page. */
function SketchBox({ sketch, x, y, w, h }: { sketch: Sketch; x: number; y: number; w: number; h: number }) {
  return (
    <svg
      x={n(x)}
      y={n(y)}
      width={n(w)}
      height={n(h)}
      viewBox={`0 0 ${sketch.widthMm} ${sketch.heightMm}`}
      preserveAspectRatio="none"
      overflow="hidden"
    >
      <SketchScene sketch={sketch} />
    </svg>
  );
}

export function Item({ item, sketches }: { item: PictureItem; sketches: ReadonlyMap<string, Sketch> }) {
  const clipPath = item.clip ? `url(#clip-${item.clip})` : undefined;
  switch (item.kind) {
    case 'rect':
      return (
        <rect
          x={n(item.x)}
          y={n(item.y)}
          width={n(Math.max(0, item.w))}
          height={n(Math.max(0, item.h))}
          fill={item.fill}
          fillOpacity={item.opacity}
          clipPath={clipPath}
        />
      );
    case 'line': {
      const w = item.widthMm;
      return (
        <line
          x1={n(item.x1)}
          y1={n(item.y1)}
          x2={n(item.x2)}
          y2={n(item.y2)}
          stroke={item.color}
          strokeWidth={w}
          strokeLinecap="round"
          strokeDasharray={`0 ${n(2 * w)}`}
          clipPath={clipPath}
        />
      );
    }
    case 'text': {
      const single = item.runs.length === 1 ? item.runs[0] : undefined;
      // The clip goes on a group: on the text itself it would turn with the text's own rotation.
      return (
        <g clipPath={clipPath}>
          <text
            x={n(item.x)}
            y={n(item.y)}
            fontFamily="Roboto"
            fontSize={n(item.sizeMm)}
            fontWeight={single ? (single.bold ? 700 : 400) : undefined}
            fill={item.color}
            textAnchor={item.anchor}
            transform={item.rotate ? `rotate(${item.rotate} ${n(item.x)} ${n(item.y)})` : undefined}
            xmlSpace="preserve"
          >
            {single
              ? single.text
              : item.runs.map((r, i) => (
                  <tspan key={i} fontWeight={r.bold ? 700 : 400}>
                    {r.text}
                  </tspan>
                ))}
          </text>
        </g>
      );
    }
    case 'sketch': {
      const sketch = sketches.get(item.sketchId);
      if (!sketch) return null;
      return (
        <g clipPath={clipPath}>
          <SketchBox sketch={sketch} x={item.x} y={item.y} w={item.w} h={item.h} />
        </g>
      );
    }
  }
}

/** The planning sheet or blank canvas page, as laid out by layoutSheetPicture(). */
export function SheetPicture({ project, layout }: { project: Project; layout: SheetPictureLayout }) {
  const sketches = new Map(project.sketches.map((s) => [s.id, s]));
  const { w, h } = layout;
  return (
    <svg width={`${w}mm`} height={`${h}mm`} viewBox={`0 0 ${w} ${h}`}>
      <title>{project.title}</title>
      <defs>
        {layout.clips.map((c) => (
          <clipPath key={c.id} id={`clip-${c.id}`}>
            <rect x={n(c.x)} y={n(c.y)} width={n(c.w)} height={n(c.h)} />
          </clipPath>
        ))}
      </defs>
      <rect width={w} height={h} fill={PAPER.bg} />
      {layout.items.map((item, i) => (
        <Item key={i} item={item} sketches={sketches} />
      ))}
    </svg>
  );
}

/** One sketch on a page of its own (decision 69), as laid out by layoutSketchPage(). */
export function SketchPicture({ sketch, layout }: { sketch: Sketch; layout: SketchPageLayout }) {
  const { w, h } = layout.page;
  const { box } = layout;
  return (
    <svg width={`${w}mm`} height={`${h}mm`} viewBox={`0 0 ${w} ${h}`}>
      <title>{sketch.name}</title>
      <rect width={w} height={h} fill={PAPER.bg} />
      <SketchBox sketch={sketch} x={box.x} y={box.y} w={box.w} h={box.h} />
      {layout.items.map((item, i) => (
        <Item key={i} item={item} sketches={NO_SKETCHES} />
      ))}
    </svg>
  );
}

const NO_SKETCHES: ReadonlyMap<string, Sketch> = new Map();
