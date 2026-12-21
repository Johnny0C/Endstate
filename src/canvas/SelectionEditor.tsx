// Selecting and editing objects (plan 3, stage 3.3): a transparent SVG over the sketch's page while
// the Select tool is active.
// - Click selects the topmost object under the pointer; Shift-click adds or removes one; dragging on
//   empty paper draws a marquee (Shift adds); Ctrl+A selects all; Esc clears.
// - Dragging the selection moves it in the drag layer (SketchScene's `lifted`, moved by a CSS
//   transform, no re-render) and commits once on release. Arrow keys move 1 mm, Shift 10 mm.
// - Handles resize around the opposite corner or edge (Shift keeps proportions); the drag shows live
//   previews and becomes one undo step.
// - The round handle on a stem turns drawings around their middle (decision 52), in whole degrees, with Shift
//   in steps of 15. The drag layer turns, as with moving; one commit on release. Only when nothing but
//   drawings is selected. One turned object has a turned box, and is resized along its own sides.
// - Ctrl+D duplicates (+5 mm), Delete or Backspace deletes.
// - Symbols (stage 4.3) are picked anywhere in the box around them, labels included, and only resized
//   evenly.
// - One line or arrow selected has a handle in the middle that bends it (decision 50); back near the
//   straight line it snaps straight.
// - Symbols attached to an attack arrow go with it (stage 9.6); deleting the arrow asks, and deletes them too.
// - Double-click on a text, or Enter with one text selected, edits it in place (TextEditBox.tsx).
// - Lines and areas (stage 5.3) are picked by their lines and texts. With one selected, its control
//   points show: drag one, drag a + to add one, click one and press Delete to remove it, arrows move it.
// Hit testing is done by the browser on an invisible copy of each selectable object, drawn in the
// same order, so the topmost one wins (master prompt §8.5); thin lines get a few pixels of slack.
// Locked and hidden objects, and objects on locked or hidden layers, are not in that copy.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Sketch, SketchObject } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import type { GraphicEngine } from '../symbols/graphicEngine';
import { mmPerUnit } from '../symbols/graphicUnits';
import { useGraphicEngine } from '../symbols/useGraphicEngine';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { attachedTo, reattached } from './attach';
import { arcOf, arcPath, bendHandle, bendThrough } from './arc';
import { screenToSketch, type Box, type Point } from './geometry';
import { graphicBoxFor } from './graphicBox';
import { addPlaces, canDeletePoint, deletePoint, insertPoint, movePointTo } from './graphicEdit';
import { HitParts } from './HitParts';
import { measureText, useFontsVersion } from './measure';
import { addObjects, deleteObjects, replaceObjects } from './objectOps';
import { layoutText } from './render';
import { symbolBoxFor } from './symbolBox';
import { keepSnug } from './textBox';
import {
  angleTo,
  baseAngle,
  canTurn,
  centreOf,
  frameCorners,
  normalAngle,
  snapTurn,
  storedAngle,
  turnAttr,
  turnHandle,
  turnObject,
  type Frame,
} from './turn';
import {
  CORNER_HANDLES,
  duplicateOf,
  FLAT_MM,
  frameOf,
  handlePoint,
  HANDLES,
  isDrawing,
  isGraphicObject,
  keepsProportions,
  marqueeHits,
  objectBounds,
  resizeBox,
  resizeInFrame,
  scaleObject,
  selectableObjects,
  translateObject,
  unionBox,
  type GraphicObject,
  type Handle,
  type Selectable,
  type SymbolBox,
} from './selection';

type Line = Extract<SketchObject, { shape: 'line' }>;

type Gesture =
  | {
      kind: 'move';
      start: Point;
      startPx: Point;
      ids: string[];
      moved: boolean;
      /** The object pressed, and what a click without moving does to the selection. */
      clicked: string;
      onClick: 'none' | 'remove' | 'only';
      d: Point;
    }
  | {
      kind: 'turn';
      startPx: Point;
      ids: string[];
      moved: boolean;
      centre: Point;
      /** The angle of the pointer at the start, seen from the centre. */
      start: number;
      /** What steps of 15° are counted from, and steps of 1°. */
      base: number;
      stored: number;
      deg: number;
      p: Point;
    }
  | { kind: 'resize'; handle: Handle; from: Frame; originals: Selectable[]; keepRatio: boolean }
  /** A control point of a line or area, moved or just added. */
  | { kind: 'point'; index: number; original: GraphicObject; startPx: Point; moved: boolean; added: boolean }
  | { kind: 'bend'; original: Line; startPx: Point; moved: boolean }
  | { kind: 'marquee'; a: Point; startPx: Point; shift: boolean; base: string[]; active: boolean };

/** A pointer movement shorter than this many screen pixels is a click, not a drag. */
const CLICK_PX = 3;
/** Thin lines can be picked within this many screen pixels (total width of the hit area). */
const HIT_PX = 8;
/** Handle size in screen pixels. */
const HANDLE_PX = 9;
/** The handle for turning is this far from the selection, in screen pixels. */
const TURN_GAP_PX = 24;
const TURN_STEP = 15;
/** The bend handle snaps to a straight line within this many screen pixels of it. */
const SNAP_PX = 6;
/** Arrow keys move the selection by this much; with Shift by the larger step. */
const NUDGE_MM = 1;
const NUDGE_SHIFT_MM = 10;

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  selected: readonly string[];
  onSelected: (ids: string[]) => void;
  /** The objects being dragged, while a move is in progress. */
  lifted: ReadonlySet<string> | undefined;
  onLift: (ids: ReadonlySet<string> | undefined) => void;
  /** A text is being edited in place: its box and handles are not shown. */
  editingText: boolean;
  onEditText: (id: string) => void;
}

const isEditable = (t: EventTarget | null) =>
  !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

/** Enter on a button or link belongs to that button. */
const isPressable = (t: EventTarget | null) =>
  !!(t as HTMLElement | null)?.closest?.('button, a, summary');

/** The Layers panel has its own arrow, Delete and Enter keys (stage 3.5). */
const hasOwnKeys = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('[data-own-keys]');

export function SelectionEditor(props: Props) {
  const { sketch, store, scale, selected, onSelected, lifted, onLift, editingText, onEditText } = props;
  // Text boxes change when the bundled fonts finish loading: re-render then.
  useFontsVersion();
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<SVGGElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  /** The object under the last press, for double-click (pointer capture hides it from that event). */
  const pressedRef = useRef<string | undefined>(undefined);
  const turnTextRef = useRef<SVGTextElement>(null);
  /** Deleting these waits for an answer: symbols are attached to them. */
  const [asking, setAsking] = useState<{ ids: string[]; attached: number } | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [turning, setTurning] = useState(false);
  /** The hit shapes stay as they were during a resize: the pointer is captured, nobody presses them. */
  const [hitsDuringResize, setHitsDuringResize] = useState<readonly Selectable[] | null>(null);

  const selectable = useMemo(() => selectableObjects(sketch), [sketch]);
  const symbolBox = symbolBoxFor(useSymbolEngine(selectable.some((o) => o.kind === 'symbol')));
  const graphics = useGraphicEngine(selectable.some(isGraphicObject));
  const graphicBox = graphicBoxFor(graphics);
  const graphicEngine = graphics.status === 'ready' ? graphics.engine : undefined;
  /** The control point that was pressed last: Delete and the arrows act on it. */
  const [activeRaw, setActive] = useState<{ id: string; index: number } | null>(null);
  const selSet = new Set(selected);
  // The selection in draw order, without objects that are gone or can no longer be selected.
  const selObjects = selectable.filter((o) => selSet.has(o.id));
  const selIds = selObjects.map((o) => o.id);
  const boxes = selObjects.map((o) => objectBounds(o, measureText, symbolBox, graphicBox));
  const box = unionBox(boxes);
  const proportional = keepsProportions(selObjects);
  const only = selObjects.length === 1 ? selObjects[0] : undefined;
  // Several have an upright box; one has a box along its own sides.
  const frames = selObjects.map((o, i) => frameOf(o, boxes[i] as Box, measureText));
  const frame: Frame | undefined = only ? frames[0] : box && { box, angle: 0 };
  const drawings = selObjects.filter(isDrawing);
  const turnable = drawings.length === selObjects.length && canTurn(drawings);
  const graphic = only && isGraphicObject(only) ? only : undefined;
  const line = only?.kind === 'drawing' && only.shape === 'line' ? only : undefined;
  // Forgotten when another object is selected or the point is gone.
  const active =
    activeRaw && graphic && activeRaw.id === graphic.id && activeRaw.index < graphic.points.length
      ? activeRaw.index
      : undefined;

  /** The pointer's position in the sketch's mm. */
  const locate = (e: { clientX: number; clientY: number }): Point =>
    screenToSketch(e, (svgRef.current as SVGSVGElement).getBoundingClientRect(), sketch).p;

  /**
   * Moves the drag layer and the selection box. Set on those two elements themselves: as CSS variables
   * on the canvas element, every element of the scene inherited them, and the browser worked out the
   * style of them all again in every frame (a symbol has about 8 elements).
   */
  const setLift = (lift: Point | { deg: number; centre: Point } | null) => {
    const move = (el: HTMLElement | SVGElement | null | undefined, k: number) => {
      if (!el) return;
      if (lift && 'deg' in lift) {
        el.style.transformOrigin = `${lift.centre.x * k}px ${lift.centre.y * k}px`;
        el.style.transform = `rotate(${lift.deg}deg)`;
      } else {
        el.style.transformOrigin = '';
        el.style.transform = lift ? `translate(${lift.x * k}px, ${lift.y * k}px)` : '';
      }
    };
    move(svgRef.current?.parentElement?.querySelector<SVGElement>('.sketch-drag-layer > svg'), scale);
    // Inside this overlay's SVG, px in a CSS transform are user units, here mm.
    move(boxRef.current, 1);
  };
  /** Shows the turn so far, with the angle beside the pointer. */
  const showTurn = (g: Extract<Gesture, { kind: 'turn' }>) => {
    setLift(g);
    const text = turnTextRef.current;
    if (!text) return;
    text.setAttribute('x', String(g.p.x + 14 / scale));
    text.setAttribute('y', String(g.p.y - 10 / scale));
    text.textContent = `${normalAngle(g.stored + g.deg)}°`;
  };
  // The drag layer is only there after the first movement has rendered it.
  useLayoutEffect(() => {
    const g = gestureRef.current;
    if (lifted && g?.kind === 'move') setLift(g.d);
    if (lifted && g?.kind === 'turn') showTurn(g);
  });

  const remove = (ids: readonly string[]) => {
    store.commit(deleteObjects(sketch.id, ids));
    onSelected([]);
  };
  const commitReplace = (objects: Selectable[]) => store.commit(replaceObjects(sketch.id, objects));

  /** Stops a gesture in progress and puts everything back. Returns false when there was none. */
  const cancelGesture = (): boolean => {
    const g = gestureRef.current;
    if (!g) return false;
    gestureRef.current = null;
    if (g.kind === 'move' || g.kind === 'turn') {
      if (!g.moved) return true;
      setLift(null);
      onLift(undefined);
      setTurning(false);
    } else if (g.kind === 'resize' || g.kind === 'point' || g.kind === 'bend') {
      store.cancelGesture();
      setHitsDuringResize(null);
    } else if (g.kind === 'marquee') {
      setMarquee(null);
    }
    return true;
  };

  // Keys: Delete, arrows, Ctrl+A, Ctrl+D, Esc. Not while typing in a field.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (asking || e.defaultPrevented || e.altKey || isEditable(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key;
      if (key === 'Escape') {
        if (!cancelGesture()) {
          if (!selIds.length) return;
          if (active !== undefined) setActive(null);
          else onSelected([]);
        }
      } else if (ctrl && key.toLowerCase() === 'a') {
        onSelected(selectable.map((o) => o.id));
      } else if (gestureRef.current) {
        return;
      } else if (ctrl && key.toLowerCase() === 'd') {
        // Always claimed: the browser's Ctrl+D would add a bookmark.
        if (selObjects.length) {
          const ids = new Map(selIds.map((id) => [id, uuidv7()]));
          const copies = reattached(
            selObjects.map((o) => duplicateOf(o, ids.get(o.id))),
            ids,
          );
          store.commit(addObjects(sketch.id, copies));
          onSelected(copies.map((o) => o.id));
        }
      } else if (ctrl || hasOwnKeys(e.target)) {
        return;
      } else if (graphic && active !== undefined && (key === 'Delete' || key === 'Backspace')) {
        // With a point picked, Delete never removes the whole graphic.
        if (canDeletePoint(graphic, active)) {
          commitReplace([deletePoint(graphic, active)]);
          setActive(null);
        }
      } else if ((key === 'Delete' || key === 'Backspace') && selIds.length) {
        const attached = attachedTo(sketch.objects, new Set(selIds)).length;
        if (attached) setAsking({ ids: selIds, attached });
        else remove(selIds);
      } else if (key === 'Enter' && only && isText(only) && !isPressable(e.target)) {
        onEditText(only.id);
      } else if (key.startsWith('Arrow') && selObjects.length) {
        const step = e.shiftKey ? NUDGE_SHIFT_MM : NUDGE_MM;
        const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
        const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
        if (graphic && active !== undefined) {
          const p = graphic.points[active] as Point;
          commitReplace([movePointTo(graphic, active, { x: p.x + dx, y: p.y + dy })]);
        } else commitReplace(selObjects.map((o) => translateObject(o, dx, dy)));
      } else {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    // Captured, so the workspace's Esc (back to the Select tool) does not also run.
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  });

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    cancelGesture();
    const el = e.target as Element;
    const p = locate(e);
    const px = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = el.getAttribute('data-point');
    const add = el.getAttribute('data-add');
    if (graphic && (point !== null || add !== null)) {
      pressedRef.current = undefined;
      const index = Number(point ?? add);
      // A new point starts where the + was, not where the pointer is within it.
      const place = add === null ? undefined : addPlaces(graphic).find((x) => x.index === index);
      const original = place ? insertPoint(graphic, index, place.at) : graphic;
      if (place) store.preview(replaceObjects(sketch.id, [original]));
      setActive({ id: graphic.id, index });
      gestureRef.current = { kind: 'point', index, original, startPx: px, moved: false, added: add !== null };
      setHitsDuringResize(selectable);
      return;
    }
    setActive(null);
    if (line && el.getAttribute('data-bend') !== null) {
      pressedRef.current = undefined;
      gestureRef.current = { kind: 'bend', original: line, startPx: px, moved: false };
      setHitsDuringResize(selectable);
      return;
    }
    if (frame && turnable && el.getAttribute('data-turn') !== null) {
      pressedRef.current = undefined;
      const centre = centreOf(frame.box);
      const one = drawings.length === 1 ? drawings[0] : undefined;
      gestureRef.current = {
        kind: 'turn',
        startPx: px,
        ids: selIds,
        moved: false,
        centre,
        start: angleTo(centre, p),
        base: baseAngle(one),
        stored: (one && storedAngle(one)) ?? 0,
        deg: 0,
        p,
      };
      return;
    }
    const handle = el.getAttribute('data-handle') as Handle | null;
    if (handle && frame) {
      // The handles of a small text cover it: a double-click on them still means that text.
      pressedRef.current = selIds.length === 1 ? selIds[0] : undefined;
      gestureRef.current = {
        kind: 'resize',
        handle,
        from: frame,
        originals: selObjects,
        keepRatio: proportional || e.shiftKey,
      };
      setHitsDuringResize(selectable);
      return;
    }
    const hitId = el.closest('[data-hit-id]')?.getAttribute('data-hit-id') ?? undefined;
    pressedRef.current = hitId;
    if (hitId) {
      const was = selSet.has(hitId);
      let ids: string[];
      let onClick: 'none' | 'remove' | 'only' = 'none';
      if (e.shiftKey) {
        ids = was ? selIds : [...selIds, hitId];
        if (was) onClick = 'remove';
      } else {
        ids = was ? selIds : [hitId];
        if (was && selIds.length > 1) onClick = 'only';
      }
      if (!was) onSelected(ids);
      gestureRef.current = { kind: 'move', start: p, startPx: px, ids, moved: false, clicked: hitId, onClick, d: { x: 0, y: 0 } };
      return;
    }
    gestureRef.current = { kind: 'marquee', a: p, startPx: px, shift: e.shiftKey, base: selIds, active: false };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    const p = locate(e);
    const far = (start: Point) => Math.hypot(e.clientX - start.x, e.clientY - start.y) >= CLICK_PX;
    if (g.kind === 'move') {
      if (!g.moved) {
        if (!far(g.startPx)) return;
        g.moved = true;
        // What is attached to the dragged arrows moves with them.
        const ids = new Set(g.ids);
        onLift(new Set([...ids, ...attachedTo(sketch.objects, ids)]));
      }
      g.d = { x: p.x - g.start.x, y: p.y - g.start.y };
      setLift(g.d);
    } else if (g.kind === 'turn') {
      if (!g.moved) {
        if (!far(g.startPx)) return;
        g.moved = true;
        setTurning(true);
        onLift(new Set(g.ids));
      }
      const raw = angleTo(g.centre, p) - g.start;
      g.deg = e.shiftKey ? snapTurn(raw, g.base, TURN_STEP) : snapTurn(raw, g.stored, 1);
      g.p = p;
      showTurn(g);
    } else if (g.kind === 'point') {
      if (!g.moved && !far(g.startPx)) return;
      g.moved = true;
      store.preview(replaceObjects(sketch.id, [movePointTo(g.original, g.index, p)]));
    } else if (g.kind === 'bend') {
      if (!g.moved && !far(g.startPx)) return;
      g.moved = true;
      const [a, b] = g.original.points;
      const bend = bendThrough(a, b, p, SNAP_PX / scale);
      const next: Line = { ...g.original, bend };
      if (!bend) delete next.bend;
      store.preview(replaceObjects(sketch.id, [next]));
    } else if (g.kind === 'resize') {
      const keep = g.keepRatio || e.shiftKey;
      const [one, ...others] = g.originals;
      if (one && !others.length) {
        store.preview(replaceObjects(sketch.id, [resizeInFrame(one, g.from, g.handle, p, keep, measureText)]));
        return;
      }
      const { box: from } = g.from;
      const to = resizeBox(from, g.handle, p, keep);
      const scaled = g.originals.map((o) => keepSnug(o, scaleObject(o, from, to), measureText));
      store.preview(replaceObjects(sketch.id, scaled));
    } else {
      if (!g.active && !far(g.startPx)) return;
      g.active = true;
      setMarquee(spanBox(g.a, p));
    }
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    if (!g || e.button !== 0) return;
    gestureRef.current = null;
    if (g.kind === 'move') {
      if (g.moved) {
        const byId = new Set(g.ids);
        commitReplace(selectable.filter((o) => byId.has(o.id)).map((o) => translateObject(o, g.d.x, g.d.y)));
        setLift(null);
        onLift(undefined);
      } else if (g.onClick === 'remove') {
        onSelected(g.ids.filter((id) => id !== g.clicked));
      } else if (g.onClick === 'only') {
        onSelected([g.clicked]);
      }
    } else if (g.kind === 'turn') {
      if (!g.moved) return;
      const ids = new Set(g.ids);
      if (g.deg !== 0) {
        const turned = selectable.filter((o) => ids.has(o.id)).filter(isDrawing);
        commitReplace(turned.map((o) => turnObject(o, g.deg, g.centre)));
      }
      setLift(null);
      onLift(undefined);
      setTurning(false);
    } else if (g.kind === 'resize' || g.kind === 'point' || g.kind === 'bend') {
      // A point that was added stays, also when it was not dragged.
      store.endGesture();
      setHitsDuringResize(null);
    } else {
      setMarquee(null);
      if (!g.active) {
        if (!g.shift) onSelected([]);
        return;
      }
      const hits = marqueeHits(selectable, spanBox(g.a, locate(e)), measureText, symbolBox, graphicBox);
      onSelected(g.shift ? [...g.base, ...hits.filter((id) => !g.base.includes(id))] : hits);
    }
  };

  const onDoubleClick = () => {
    const o = selectable.find((x) => x.id === pressedRef.current);
    if (!o || !isText(o)) return;
    onSelected([o.id]);
    onEditText(o.id);
  };

  const px = 1 / scale; // one screen pixel in mm
  const hitW = HIT_PX * px;
  const hs = HANDLE_PX * px;
  const turner = frame && turnable ? turnHandle(frame, TURN_GAP_PX * px, sketch) : undefined;
  const frameTurn = frame && turnAttr(frame.angle, centreOf(frame.box).x, centreOf(frame.box).y);
  const shownHandles = !frame
    ? []
    : (proportional ? CORNER_HANDLES : HANDLES).filter((h) => {
        const flatW = frame.box.w < FLAT_MM;
        const flatH = frame.box.h < FLAT_MM;
        if (flatW && flatH) return false;
        if (flatW) return h === 'n' || h === 's';
        if (flatH) return h === 'e' || h === 'w';
        return true;
      });

  const editor = (
    <svg
      ref={svgRef}
      className="sketch-page__editor sketch-page__editor--select"
      viewBox={`0 0 ${sketch.widthMm} ${sketch.heightMm}`}
      preserveAspectRatio="none"
      overflow="hidden"
      data-testid="selection-editor"
      data-selected-count={selIds.length}
      data-selected-ids={selIds.join(' ')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => cancelGesture()}
      onDoubleClick={onDoubleClick}
    >
      <HitLayer
        objects={hitsDuringResize ?? selectable}
        minWidth={hitW}
        symbolBox={symbolBox}
        graphics={graphicEngine}
      />
      {frame && !editingText && (
        <g ref={boxRef} className={lifted ? 'sketch-lifted' : undefined} data-testid="selection-box">
          {boxes.length > 1 && (
            // One path for all the boxes: thousands of elements would slow a drag down.
            <path
              className="sketch-sel__item"
              d={frames.map((f) => `M${frameCorners(f).map((c) => `${c.x} ${c.y}`).join('L')}z`).join('')}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {!lifted && turner && (
            <line
              className="sketch-sel__stem"
              x1={turner.from.x}
              y1={turner.from.y}
              x2={turner.at.x}
              y2={turner.at.y}
              vectorEffect="non-scaling-stroke"
            />
          )}
          <g transform={frameTurn}>
            <rect
              className="sketch-sel__box"
              x={frame.box.x}
              y={frame.box.y}
              width={frame.box.w}
              height={frame.box.h}
              vectorEffect="non-scaling-stroke"
            />
            {!lifted &&
              shownHandles.map((h) => {
                const c = handlePoint(frame.box, h);
                return (
                  <rect
                    key={h}
                    className={`sketch-sel__handle sketch-sel__handle--${turnedHandle(h, frame.angle)}`}
                    data-handle={h}
                    x={c.x - hs / 2}
                    y={c.y - hs / 2}
                    width={hs}
                    height={hs}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
          </g>
          {!lifted && turner && (
            <circle
              className="sketch-sel__turn"
              data-turn=""
              data-testid="turn-handle"
              cx={turner.at.x}
              cy={turner.at.y}
              r={hs / 1.6}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {!lifted && line && (
            <circle
              className="sketch-sel__point"
              data-bend=""
              data-testid="bend-handle"
              cx={bendHandle(...line.points, line.bend).x}
              cy={bendHandle(...line.points, line.bend).y}
              r={hs / 1.8}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {!lifted && graphic && (
            <g data-testid="point-handles">
              {addPlaces(graphic).map(({ index, at }) => (
                <g key={`add${index}`} className="sketch-sel__add">
                  <circle data-add={index} cx={at.x} cy={at.y} r={hs / 2} vectorEffect="non-scaling-stroke" />
                  <path
                    d={`M${at.x - hs / 4} ${at.y}h${hs / 2}M${at.x} ${at.y - hs / 4}v${hs / 2}`}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}
              {graphic.points.map((c, i) => (
                <circle
                  key={i}
                  className={`sketch-sel__point ${i === active ? 'sketch-sel__point--active' : ''}`}
                  data-point={i}
                  cx={c.x}
                  cy={c.y}
                  r={hs / 1.6}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )}
        </g>
      )}
      {turning && (
        <text ref={turnTextRef} className="sketch-sel__angle" data-testid="turn-angle" fontSize={13 * px} strokeWidth={3 * px} />
      )}
      {marquee && (
        <rect
          className="sketch-sel__marquee"
          data-testid="marquee"
          x={marquee.x}
          y={marquee.y}
          width={marquee.w}
          height={marquee.h}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
  return (
    <>
      {editor}
      {/* Its presses are not presses on the sheet. */}
      <div onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <ConfirmDialog
          open={asking !== null}
          title={t('attach.deleteTitle')}
          body={asking ? t(asking.attached === 1 ? 'attach.deleteOne' : 'attach.deleteMany', { n: asking.attached }) : ''}
          confirmLabel={t('layers.delete')}
          cancelLabel={t('attach.cancel')}
          danger
          onConfirm={() => {
            if (asking) remove(asking.ids);
            setAsking(null);
          }}
          onCancel={() => setAsking(null)}
        />
      </div>
    </>
  );
}

/** The handle that points the same way on screen when its box is turned: for the mouse cursor. */
const ROUND: readonly Handle[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const turnedHandle = (h: Handle, angle: number) =>
  ROUND[(ROUND.indexOf(h) + Math.round(angle / 45) + 8) % 8] as Handle;

const isText = (o: Selectable) => o.kind === 'drawing' && o.shape === 'text';

const spanBox = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

const pts = (points: readonly Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

/** The hit shapes of all selectable objects. Memoised: selecting and sweeping do not render it again. */
const HitLayer = memo(function HitLayer({
  objects,
  minWidth,
  symbolBox,
  graphics,
}: {
  objects: readonly Selectable[];
  minWidth: number;
  symbolBox: SymbolBox;
  graphics: GraphicEngine | undefined;
}) {
  useFontsVersion(); // A text's hit box is as wide as its text.
  return (
    // Hidden, so the browser does not paint it; "all" and "stroke" pointer events work regardless.
    <g className="sketch-hits" visibility="hidden">
      {objects.map((o) => (
        <HitShape key={o.id} o={o} minWidth={minWidth} symbolBox={symbolBox} graphics={graphics} />
      ))}
    </g>
  );
});

/**
 * An invisible copy of an object for hit testing: its line at least `minWidth` wide, and its
 * inside only when it is filled (an unfilled rectangle is picked by its border, as it is drawn).
 */
function HitShape({
  o,
  minWidth,
  symbolBox,
  graphics,
}: {
  o: Selectable;
  minWidth: number;
  symbolBox: SymbolBox;
  graphics: GraphicEngine | undefined;
}) {
  if (o.kind === 'tacticalGraphic') return <GraphicHit o={o} minWidth={minWidth} graphics={graphics} />;
  if (o.kind === 'symbol') {
    const b = symbolBox(o);
    return <rect data-hit-id={o.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" pointerEvents="all" />;
  }
  const stroke = 'stroke' in o ? o.stroke : undefined;
  const filled = 'fill' in o && !!o.fill;
  const common = {
    'data-hit-id': o.id,
    fill: 'transparent',
    stroke: 'transparent',
    strokeWidth: Math.max(stroke?.widthMm ?? 0, minWidth),
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    pointerEvents: filled ? 'all' : 'stroke',
  };
  switch (o.shape) {
    case 'line': {
      const arc = arcOf(o.points[0], o.points[1], o.bend);
      if (arc) return <path d={arcPath(arc)} {...common} fill="none" />;
      return <polyline points={pts(o.points)} {...common} fill="none" />;
    }
    case 'polyline':
    case 'freehand':
      return <polyline points={pts(o.points)} {...common} fill="none" />;
    case 'polygon':
      return <polygon points={pts(o.points)} {...common} />;
    case 'rect':
      return (
        <rect
          x={o.x}
          y={o.y}
          width={o.w}
          height={o.h}
          transform={turnAttr(o.rotation, o.x + o.w / 2, o.y + o.h / 2)}
          {...common}
        />
      );
    case 'ellipse':
      return (
        <ellipse
          cx={o.cx}
          cy={o.cy}
          rx={o.rx}
          ry={o.ry}
          transform={turnAttr(o.rotation, o.cx, o.cy)}
          {...common}
        />
      );
    case 'text': {
      const layout = layoutText(o.text, o.font, o.box?.w, measureText);
      return (
        <rect
          x={o.x}
          y={o.y}
          width={layout.w}
          height={layout.h}
          transform={turnAttr(o.rotation, o.x, o.y)}
          {...common}
          pointerEvents="all"
        />
      );
    }
  }
}

/** A line or area is picked by what is drawn of it; before that, and as a placeholder, by its points. */
function GraphicHit({
  o,
  minWidth,
  graphics,
}: {
  o: GraphicObject;
  minWidth: number;
  graphics: GraphicEngine | undefined;
}) {
  const drawing = graphics?.drawing(o);
  const [first] = o.points;
  if (!drawing || drawing.state === 'placeholder' || !first) {
    return (
      <polyline
        data-hit-id={o.id}
        points={pts(o.points)}
        fill="none"
        stroke="transparent"
        strokeWidth={minWidth * 3}
        pointerEvents="stroke"
      />
    );
  }
  const k = mmPerUnit(o);
  return (
    <g data-hit-id={o.id} transform={`translate(${first.x} ${first.y}) scale(${k})`}>
      <HitParts parts={drawing.parts} width={minWidth / k} />
    </g>
  );
}
