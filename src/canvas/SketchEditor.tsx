// Drawing on a sketch (plan 3, stage 3.2): a transparent SVG over the sketch's page that turns
// pointer input into new objects with the active tool. The shape in progress is a local preview
// drawn with the same renderer; only the finished shape goes to the store, as one undo step.
// Selection and editing of existing objects come in stage 3.3.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { DrawStyle } from '../drawing/presets';
import { t } from '../i18n/t';
import type { Sketch, SketchObject } from '../model/schema';
import type { ProjectStore } from '../project/store';
import type { Point } from './geometry';
import { addObject, drawTarget, toObject } from './objectOps';
import { PT_TO_MM } from './render';
import { DrawingShape } from './SketchScene';
import {
  addPoint,
  dragShape,
  nextPoint,
  pathShape,
  pointsShape,
  textShape,
  toolMode,
  type NewShape,
  type ToolId,
} from './tools';

type Draft =
  | { kind: 'drag'; a: Point; b: Point; shift: boolean }
  | { kind: 'path'; points: Point[] }
  | { kind: 'points'; points: Point[]; hover: Point | undefined }
  | { kind: 'text'; at: Point; value: string };

/** A pointer movement shorter than this many screen pixels is a click, not a drag. */
const CLICK_PX = 3;

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  tool: ToolId;
  style: DrawStyle;
  activeLayerId: string | undefined;
  /** CSS px per mm. */
  scale: number;
  /** Shows a refusal (or clears it with undefined). */
  onMessage: (message: string | undefined) => void;
}

export function SketchEditor({ sketch, store, tool, style, activeLayerId, scale, onMessage }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  // The draft lives in a ref for the event handlers (which may run several times between renders)
  // and is copied into state to be drawn.
  const draftRef = useRef<Draft | null>(null);
  const [draft, setDraftState] = useState<Draft | null>(null);
  const setDraft = (d: Draft | null) => {
    draftRef.current = d;
    setDraftState(d);
  };
  const mode = toolMode(tool);

  /** The pointer's position in the sketch's mm, and how many mm one screen pixel is. */
  const locate = (e: { clientX: number; clientY: number }) => {
    const r = (svgRef.current as SVGSVGElement).getBoundingClientRect();
    const k = sketch.widthMm / r.width;
    return { p: { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }, mmPerPx: k };
  };

  /** Where a new object goes, or null (with a message) when the active layer refuses drawing. */
  const target = (): { layerId: string | undefined } | null => {
    const tgt = drawTarget(sketch, activeLayerId);
    if ('refused' in tgt) {
      onMessage(t(tgt.refused));
      return null;
    }
    onMessage(undefined);
    return tgt;
  };

  const finish = (shape: NewShape | null) => {
    setDraft(null);
    if (!shape) return;
    const tgt = target();
    if (tgt) store.commit(addObject(sketch.id, toObject(shape, tgt.layerId)));
  };

  const finishPoints = () => {
    const d = draftRef.current;
    if (d?.kind === 'points') finish(pointsShape(tool, d.points, style));
  };

  const finishText = () => {
    const d = draftRef.current;
    if (d?.kind === 'text') finish(textShape(d.at, d.value, style));
  };

  // Keys while a shape is in progress: Esc cancels, Enter finishes a polyline or polygon,
  // Backspace takes back the last point. Captured on window, so the workspace's own Esc (back to
  // the Select tool) only runs when nothing was in progress. Text typing handles its own keys.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const d = draftRef.current;
      if (!d || d.kind === 'text') return;
      if (e.key === 'Escape') {
        setDraft(null);
      } else if (e.key === 'Enter' && d.kind === 'points') {
        const shape = pointsShape(tool, d.points, style);
        setDraft(null);
        if (shape) {
          const tgt = drawTarget(sketch, activeLayerId);
          if (!('refused' in tgt)) store.commit(addObject(sketch.id, toObject(shape, tgt.layerId)));
        }
      } else if (e.key === 'Backspace' && d.kind === 'points') {
        const points = d.points.slice(0, -1);
        setDraft(points.length ? { ...d, points } : null);
      } else if (e.key === 'Shift' && d.kind === 'drag') {
        setDraft({ ...d, shift: true });
        return;
      } else {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    const onKeyUp = (e: globalThis.KeyboardEvent) => {
      const d = draftRef.current;
      if (e.key === 'Shift' && d?.kind === 'drag') setDraft({ ...d, shift: false });
    };
    window.addEventListener('keydown', onKey, { capture: true });
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [tool, style, sketch, activeLayerId, store]);

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const d = draftRef.current;
    // A click elsewhere finishes the text being typed; it does not start a new one.
    if (d?.kind === 'text') {
      finishText();
      return;
    }
    if (!target()) return;
    const { p, mmPerPx } = locate(e);
    if (mode === 'drag' || mode === 'path') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraft(mode === 'drag' ? { kind: 'drag', a: p, b: p, shift: e.shiftKey } : { kind: 'path', points: [p] });
    } else if (mode === 'points') {
      // The second click of a double-click lands on the last point and adds nothing (addPoint);
      // the dblclick event then finishes the shape.
      const points = d?.kind === 'points' ? d.points : [];
      setDraft({
        kind: 'points',
        points: addPoint(points, nextPoint(points, p, e.shiftKey), CLICK_PX * mmPerPx),
        hover: undefined,
      });
    } else if (mode === 'click') {
      setDraft({ kind: 'text', at: p, value: '' });
    }
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = draftRef.current;
    if (!d) return;
    const { p, mmPerPx } = locate(e);
    if (d.kind === 'drag') setDraft({ ...d, b: p, shift: e.shiftKey });
    else if (d.kind === 'path') {
      // Points closer than a pixel add nothing but weight.
      const last = d.points.at(-1) as Point;
      if (Math.hypot(p.x - last.x, p.y - last.y) >= mmPerPx) setDraft({ ...d, points: [...d.points, p] });
    } else if (d.kind === 'points') setDraft({ ...d, hover: nextPoint(d.points, p, e.shiftKey) });
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const d = draftRef.current;
    if (!d || e.button !== 0) return;
    const { p, mmPerPx } = locate(e);
    if (d.kind === 'drag') finish(dragShape(tool, d.a, p, e.shiftKey, style, CLICK_PX * mmPerPx));
    else if (d.kind === 'path') finish(pathShape(tool, [...d.points, p], style, CLICK_PX * mmPerPx));
  };

  const onPointerCancel = () => {
    const d = draftRef.current;
    if (d?.kind === 'drag' || d?.kind === 'path') setDraft(null);
  };

  const onTextKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setDraft(null);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      finishText();
    }
  };

  const preview = previewShape(tool, draft, style);
  const lines = draft?.kind === 'text' ? draft.value.split('\n') : [];
  return (
    <>
      <svg
        ref={svgRef}
        className={`sketch-page__editor sketch-page__editor--${mode === 'click' ? 'text' : 'drawing'}`}
        viewBox={`0 0 ${sketch.widthMm} ${sketch.heightMm}`}
        preserveAspectRatio="none"
        overflow="hidden"
        data-testid="sketch-editor"
        data-tool={tool}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDoubleClick={finishPoints}
      >
        {preview && (
          <g className="sketch-page__preview" opacity={0.85} pointerEvents="none" data-testid="draw-preview">
            <DrawingShape o={preview} />
          </g>
        )}
      </svg>
      {draft?.kind === 'text' && (
        <textarea
          className="sketch-page__text-input"
          aria-label={t('draw.textLabel')}
          data-testid="text-input"
          autoFocus
          value={draft.value}
          rows={Math.max(1, lines.length)}
          cols={Math.max(4, ...lines.map((l) => l.length + 1))}
          spellCheck={false}
          style={{
            left: draft.at.x * scale,
            top: draft.at.y * scale,
            fontFamily: `"${style.font.family}", sans-serif`,
            fontSize: style.font.sizePt * PT_TO_MM * scale,
            fontWeight: style.font.bold ? 700 : 400,
            fontStyle: style.font.italic ? 'italic' : undefined,
            textAlign: style.font.align,
            color: style.textColor.slice(0, 7),
          }}
          onChange={(e) => setDraft({ ...draft, value: e.target.value })}
          onKeyDown={onTextKey}
          onBlur={finishText}
        />
      )}
    </>
  );
}

/** The shape in progress, as an object the renderer can draw. */
function previewShape(tool: ToolId, d: Draft | null, style: DrawStyle): Extract<SketchObject, { kind: 'drawing' }> | null {
  if (!d) return null;
  let shape: NewShape | null = null;
  if (d.kind === 'drag') {
    // While dragging, show even a tiny shape: the size check is only made on release.
    shape = dragShape(tool, d.a, d.b, d.shift, style, 1e-6);
  } else if (d.kind === 'path' && d.points.length >= 2) {
    shape =
      tool === 'area'
        ? d.points.length >= 3
          ? { shape: 'polygon', points: d.points, fill: { ...style.fill } }
          : null
        : { shape: 'freehand', points: d.points, stroke: { ...style.stroke } };
  } else if (d.kind === 'points') {
    const pts = d.hover ? [...d.points, d.hover] : d.points;
    if (pts.length >= 2) {
      shape =
        tool === 'polygon' && pts.length >= 3
          ? { shape: 'polygon', points: pts, stroke: { ...style.stroke } }
          : { shape: 'polyline', points: pts, stroke: { ...style.stroke } };
    }
  }
  return shape ? (toObject(shape, undefined, 'preview') as Extract<SketchObject, { kind: 'drawing' }>) : null;
}
