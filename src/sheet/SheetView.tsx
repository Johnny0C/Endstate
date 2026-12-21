// The planning sheet as printed: white paper, blocks placed by the layout engine, labels as the
// template says (top, inline, left-vertical), draggable dividers, sketch frames that can be moved
// and resized, and the whole-page sketch under the blocks (variant A). Everything is positioned in
// mm and scaled to the screen with `scale` (CSS px per mm). Selection is view state, kept outside.
// Sketches can be drawn on in place (decision 24, stage 3.6): see SheetEditing. Each phase has a
// column in the Tijdlijn and a dotted line through the sketch area (decision 60): see PhaseLines.
import { useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../i18n/t';
import { pageSizeMm } from '../model/paper';
import { textScale } from './textScale';
import type { Project, Sketch, SketchFrame } from '../model/schema';
import type { BlockNode } from '../model/template';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import {
  contentRect,
  dragDivider,
  LABEL_STRIP_MM,
  layoutSheet,
  type DividerBox,
  type Rect,
  type SheetLayout,
} from './layout';
import {
  HANDLES,
  isClipped,
  moveFrame,
  resizeFrame,
  sketchAreaRect,
  visibleFrameRect,
  type Handle,
  type Size,
} from './frames';
import { SketchCanvas, type EditorState } from '../canvas/SketchCanvas';
import { fitVerticalLabel } from './labelFit';
import { LABEL_MM, TEXT_MM, type BlockText } from './textFit';
import { useCutTexts } from './useBlockTexts';
import { setBlockField, setBlockText, setFrameRect, setSplitSizes } from './ops';
import { TaskTable } from './TaskTable';
import { PhaseLines } from './PhaseLines';
import { MarkingOverlay } from './MarkingOverlay';
import { lineGeometry } from './lineLayout';

export type Selection = { kind: 'block' | 'sketch' | 'frame' | 'phase' | 'task'; id: string } | null;

/**
 * Editing sketches in place. At most one sketch is being edited. With a drawing tool picked, a press
 * in any sketch draws there and makes it the one being edited; blocks then let the pointer through to
 * the whole-page sketch. With the Select tool, a double-click starts editing, and any press outside
 * the sketch (which selects something else, through onSelect) ends it.
 */
export interface SheetEditing {
  sketchId: string | undefined;
  editor: EditorState;
  onEdit: (sketchId: string) => void;
  /** A press with a drawing tool where there is no sketch. */
  onMiss: () => void;
}

/** One arrow-key press on a focused divider or frame moves it this far. */
const KEY_STEP_MM = 1;
/** A press on a frame becomes a drag only after the pointer moves this far (CSS px). */
const DRAG_START_PX = 3;

interface Props {
  project: Project;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Opens a sketch full-size (Enter on a frame or the whole-page sketch). */
  onOpen: (sketchId: string) => void;
  editing: SheetEditing;
}

export function SheetView({ project, store, scale, selection, onSelect, onOpen, editing }: Props) {
  const page = pageSizeMm(project.paper);
  const k = textScale(page);
  const layout = layoutSheet(project.sheet.template, project.sheet.splitSizes, page);
  const { template, splitSizes } = project.sheet;
  const { paper } = project;
  // Memoised, so the phase columns are only laid out again when the blocks change.
  const lines = useMemo(() => lineGeometry(template, splitSizes, pageSizeMm(paper)), [template, splitSizes, paper]);
  const pageSketch = project.sheet.pageSketch;
  const pageSketchData = project.sketches.find((s) => s.id === pageSketch?.sketchId);
  const pageSketchName = pageSketchData?.name ?? '';
  const overSketch = pageSketch !== undefined;
  const drawing = editing.editor.tool !== 'select';
  const editingPage = pageSketch !== undefined && editing.sketchId === pageSketch.sketchId;
  const editedFrame = project.sheet.frames.find((f) => f.sketchId === editing.sketchId);
  const area = editedFrame && sketchAreaRect(project);
  const spotlight = editedFrame && area && visibleFrameRect(editedFrame, area);
  // Texts that are cut off at the edge of their block (stage 9.5).
  const cut = useCutTexts(project);
  const px = (mm: number) => mm * scale;
  const box = (r: Rect) => ({ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });

  return (
    <div
      className={[
        'sheet',
        drawing ? 'sheet--drawing' : '',
        editing.sketchId !== undefined ? 'sheet--editing' : '',
        editingPage ? 'sheet--editing-page' : '',
      ].join(' ')}
      data-testid="paper"
      data-width-mm={page.w}
      data-height-mm={page.h}
      role="region"
      aria-label={t('sheet.label', { w: page.w, h: page.h })}
      style={
        {
          width: px(page.w),
          height: px(page.h),
          fontSize: px(TEXT_MM * k),
          '--mm': `${scale}px`,
          '--tmm': `${scale * k}px`,
          '--strip': `${px(LABEL_STRIP_MM * k)}px`,
        } as CSSProperties
      }
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget || e.button !== 0) return;
        if (drawing) editing.onMiss();
        else onSelect(null);
      }}
      // A long text scrolls while it is typed. Afterwards the sheet shows its start again, as it prints.
      onBlur={(e) => {
        if (e.target instanceof HTMLTextAreaElement && e.target.classList.contains('sheet-text'))
          e.target.scrollTop = 0;
      }}
    >
      {pageSketch && (
        // The whole-page sketch lies under the blocks; it shows where the blocks leave paper free.
        <div
          className={`sheet-pagesketch ${
            selection?.kind === 'sketch' && selection.id === pageSketch.sketchId
              ? 'sheet-pagesketch--selected'
              : ''
          }`}
          data-testid="page-sketch"
          data-editing={editingPage || undefined}
          role={editingPage ? 'group' : 'button'}
          tabIndex={0}
          aria-label={t(editingPage ? 'sheet.editing' : 'sheet.pageSketch', { name: pageSketchName })}
          title={editingPage || drawing ? undefined : t('sheet.editHint')}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button !== 0) return;
            if (drawing) editing.onEdit(pageSketch.sketchId);
            else if (!editingPage) onSelect({ kind: 'sketch', id: pageSketch.sketchId });
          }}
          onDoubleClick={() => {
            if (!editingPage) editing.onEdit(pageSketch.sketchId);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !editingPage) onOpen(pageSketch.sketchId);
          }}
        >
          {pageSketchData && (
            <SketchCanvas
              sketch={pageSketchData}
              store={store}
              scale={scale}
              editor={editing.editor}
              active={editingPage}
              sceneClass="sheet-scene"
            />
          )}
        </div>
      )}
      {layout.blocks.length > 0 && <div className="sheet__inner" style={box(layout.inner)} />}
      {project.mode === 'blankCanvas' && (
        <SketchArea
          area={{ x: 0, y: 0, ...page }}
          origin={{ x: 0, y: 0, ...page }}
          project={project}
          store={store}
          scale={scale}
          selection={selection}
          onSelect={onSelect}
          onOpen={onOpen}
          editing={editing}
        />
      )}
      {layout.blocks.map(({ block, rect }) => (
        <div
          key={block.id}
          className={[
            'sheet-block',
            `sheet-block--${block.kind}`,
            `sheet-block--label-${block.labelPosition}`,
            overSketch ? 'sheet-block--over-sketch' : '',
            selection?.kind === 'block' && selection.id === block.id ? 'sheet-block--selected' : '',
          ].join(' ')}
          data-block-id={block.id}
          style={box(rect)}
          onPointerDown={() => onSelect({ kind: 'block', id: block.id })}
          // The empty sketch area shows the whole-page sketch under it: a double-click edits that.
          onDoubleClick={
            block.kind === 'sketchArea' && pageSketch ? () => editing.onEdit(pageSketch.sketchId) : undefined
          }
        >
          <BlockBody
            block={block}
            rect={rect}
            cut={cut}
            project={project}
            store={store}
            scale={scale}
            selection={selection}
            onSelect={onSelect}
            onOpen={onOpen}
            editing={editing}
          />
        </div>
      ))}
      {lines && project.phases.length > 0 && (
        <PhaseLines
          phases={project.phases}
          geometry={lines}
          store={store}
          scale={scale}
          selectedId={selection?.kind === 'phase' ? selection.id : undefined}
          onSelect={(id) => onSelect({ kind: 'phase', id })}
        />
      )}
      <MarkingOverlay project={project} />
      {layout.dividers.map((d) => (
        <Divider key={`${d.splitId}:${d.index}`} divider={d} layout={layout} store={store} scale={scale} />
      ))}
      {spotlight && (
        // Dims the rest of the sheet and outlines the part of the frame that shows.
        <div className="sheet-dim" data-testid="sheet-dim" aria-hidden>
          <div className="sheet-dim__hole" style={box(spotlight)} />
        </div>
      )}
    </div>
  );
}

function Label({
  text,
  position,
  scale,
  k,
}: {
  text: string;
  position: BlockNode['labelPosition'];
  scale: number;
  /** The sheet's text scale (textScale.ts). */
  k: number;
}) {
  return (
    <span className={`sheet-label sheet-label--${position}`} style={{ fontSize: LABEL_MM * k * scale }}>
      {text}
    </span>
  );
}

/**
 * A left-strip label: wraps onto several lines to fit the block's height (decision 22). Each line
 * is its own block, so the lines are the ones that were measured. Clipped text is marked.
 */
function VerticalLabel({ text, lengthMm, scale, k }: { text: string; lengthMm: number; scale: number; k: number }) {
  const fit = fitVerticalLabel(text, lengthMm, LABEL_STRIP_MM * k, undefined, k);
  return (
    <span
      className={`sheet-label sheet-label--left-vertical${fit.overflow ? ' sheet-label--overflow' : ''}`}
      style={{ fontSize: fit.sizeMm * scale }}
      data-overflow={fit.overflow || undefined}
    >
      {fit.lines.map((line, i) => (
        <span key={i} className="sheet-label__line">
          {line}
        </span>
      ))}
    </span>
  );
}

function BlockBody({
  block,
  rect,
  cut,
  project,
  store,
  scale,
  selection,
  onSelect,
  onOpen,
  editing,
}: {
  block: BlockNode;
  rect: Rect;
  cut: readonly BlockText[];
  project: Project;
  store: ProjectStore;
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onOpen: (sketchId: string) => void;
  editing: SheetEditing;
}) {
  const labels = project.sheet.labels;
  const label = block.labelKey !== undefined ? (labels[block.labelKey] ?? '') : '';
  const content = project.sheet.blocks[block.id];
  const k = textScale(pageSizeMm(project.paper));

  const isCut = (fieldId?: string) => cut.some((x) => x.blockId === block.id && x.fieldId === fieldId);

  if (block.kind === 'fields' && content?.kind === 'fields') {
    // Each field has its own label: above its text ("top") or beside it (any other position).
    const fieldLabels = block.labelPosition === 'top' ? 'top' : 'inline';
    return (
      <div className="sheet-fields">
        {(block.fields ?? []).map((f) => (
          <label key={f.id} className={`sheet-field sheet-field--${fieldLabels}`}>
            <Label text={labels[f.labelKey] ?? ''} position={fieldLabels} scale={scale} k={k} />
            <CommitField
              multiline
              className={`sheet-text ${isCut(f.id) ? 'sheet-text--overflow' : ''}`}
              title={isCut(f.id) ? t('sheet.textCut') : undefined}
              label={labels[f.labelKey] ?? f.id}
              value={content.fields[f.id] ?? ''}
              onCommit={(text) => store.commit(setBlockField(block.id, f.id, text))}
              testId={`field-${block.id}-${f.id}`}
            />
          </label>
        ))}
      </div>
    );
  }

  const strip = block.labelPosition === 'left-vertical';
  return (
    <>
      {strip ? (
        <VerticalLabel text={label} lengthMm={rect.h - 2 * k} scale={scale} k={k} />
      ) : (
        <Label text={label} position={block.labelPosition} scale={scale} k={k} />
      )}
      {block.kind === 'text' && content?.kind === 'text' && (
        <CommitField
          multiline
          className={`sheet-text ${strip ? 'sheet-text--beside-strip' : ''} ${isCut() ? 'sheet-text--overflow' : ''}`}
          title={isCut() ? t('sheet.textCut') : undefined}
          label={label || block.id}
          value={content.text}
          onCommit={(text) => store.commit(setBlockText(block.id, text))}
          testId={`text-${block.id}`}
        />
      )}
      {block.kind === 'tasks' && (
        <TaskTable
          project={project}
          block={block}
          rect={rect}
          label={label || block.id}
          scale={scale}
          selectedId={selection?.kind === 'task' ? selection.id : undefined}
          onSelect={(id) => onSelect({ kind: 'task', id })}
        />
      )}
      {block.kind === 'sketchArea' && (
        <SketchArea
          area={contentRect(block, rect, k)}
          origin={rect}
          project={project}
          store={store}
          scale={scale}
          selection={selection}
          onSelect={onSelect}
          onOpen={onOpen}
          editing={editing}
        />
      )}
    </>
  );
}

/**
 * The frames in the sketch area, at their stored position (mm from the area's top-left); the last
 * one is on top. Frames that no longer fit are never moved: they are clipped at the area's edge
 * and marked (sheet-template.md §3).
 */
function SketchArea({
  area,
  origin,
  project,
  store,
  scale,
  selection,
  onSelect,
  onOpen,
  editing,
}: {
  area: Rect;
  origin: Rect;
  project: Project;
  store: ProjectStore;
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onOpen: (sketchId: string) => void;
  editing: SheetEditing;
}) {
  const px = (mm: number) => mm * scale;
  return (
    <div
      className="sheet-area"
      data-testid="sketch-area"
      data-width-mm={area.w}
      data-height-mm={area.h}
      style={{ left: px(area.x - origin.x), top: 0, width: px(area.w), height: px(area.h) }}
    >
      {project.sheet.frames.map((f) => (
        <Frame
          key={f.id}
          frame={f}
          sketch={project.sketches.find((s) => s.id === f.sketchId)}
          area={area}
          store={store}
          scale={scale}
          selected={selection?.kind === 'frame' && selection.id === f.id}
          onSelect={() => onSelect({ kind: 'frame', id: f.id })}
          onOpen={() => onOpen(f.sketchId)}
          editing={editing}
        />
      ))}
    </div>
  );
}

/**
 * One sketch frame. Drag it to move it, drag a handle (shown when selected) to resize it; both
 * preview live and become one undo step on release, and Escape puts it back. Arrow keys move a
 * focused frame by 1 mm. Double-click edits its sketch in place, Enter opens it full-size. While it
 * is being edited, or a drawing tool is picked, the pointer draws and edits instead.
 */
function Frame({
  frame: f,
  sketch,
  area,
  store,
  scale,
  selected,
  onSelect,
  onOpen,
  editing,
}: {
  frame: SketchFrame;
  sketch: Sketch | undefined;
  area: Size;
  store: ProjectStore;
  scale: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  editing: SheetEditing;
}) {
  const name = sketch?.name ?? '';
  const drag = useRef<{
    kind: 'move' | Handle;
    start: Rect;
    x0: number;
    y0: number;
    pointer: number;
    moved: boolean;
  } | null>(null);
  const px = (mm: number) => mm * scale;
  const clipped = isClipped(f, area);
  const drawing = editing.editor.tool !== 'select';
  const active = editing.sketchId === f.sketchId;
  // Only then is the frame itself moved and resized.
  const movable = !drawing && !active;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (drawing) editing.onEdit(f.sketchId);
    if (!movable) return;
    onSelect();
    const handle = (e.target as HTMLElement).dataset.handle as Handle | undefined;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    drag.current = {
      kind: handle ?? 'move',
      start: { x: f.x, y: f.y, w: f.w, h: f.h },
      x0: e.clientX,
      y0: e.clientY,
      pointer: e.pointerId,
      moved: false,
    };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.pointer !== e.pointerId) return;
    const dxPx = e.clientX - g.x0;
    const dyPx = e.clientY - g.y0;
    if (!g.moved && Math.hypot(dxPx, dyPx) < DRAG_START_PX) return;
    g.moved = true;
    const [dx, dy] = [dxPx / scale, dyPx / scale];
    const rect =
      g.kind === 'move' ? moveFrame(g.start, dx, dy, area) : resizeFrame(g.start, g.kind, dx, dy, area);
    store.preview(setFrameRect(f.id, rect));
  };
  const end = (e: PointerEvent<HTMLDivElement>, keep: boolean) => {
    const g = drag.current;
    if (!g || g.pointer !== e.pointerId) return;
    drag.current = null;
    if (!g.moved) return;
    if (keep) store.endGesture();
    else store.cancelGesture();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (active) return;
    if (e.key === 'Escape' && drag.current) {
      drag.current = null;
      store.cancelGesture();
      return;
    }
    if (e.key === 'Enter') {
      onOpen();
      return;
    }
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[e.key];
    if (!step || drag.current) return;
    e.preventDefault();
    const rect = moveFrame(f, step[0] * KEY_STEP_MM, step[1] * KEY_STEP_MM, area);
    store.commit(setFrameRect(f.id, { x: rect.x, y: rect.y }));
  };

  return (
    <div
      className={[
        'sheet-frame',
        selected ? 'sheet-frame--selected' : '',
        clipped ? 'sheet-frame--clipped' : '',
        active ? 'sheet-frame--editing' : '',
      ].join(' ')}
      data-frame-id={f.id}
      data-sketch-id={f.sketchId}
      data-clipped={clipped || undefined}
      data-editing={active || undefined}
      role={active ? 'group' : 'button'}
      tabIndex={0}
      aria-label={t(active ? 'sheet.editing' : clipped ? 'sheet.frameClipped' : 'sheet.frame', { name })}
      title={movable ? t('sheet.editHint') : undefined}
      style={{ left: px(f.x), top: px(f.y), width: px(f.w), height: px(f.h) }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onLostPointerCapture={(e) => end(e, true)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (movable) editing.onEdit(f.sketchId);
      }}
      onKeyDown={onKeyDown}
    >
      {sketch && (
        <SketchCanvas
          sketch={sketch}
          store={store}
          scale={scale}
          editor={editing.editor}
          active={active}
          sceneClass="sheet-scene"
        />
      )}
      {/* The name and the clipped mark sit where the frame is visible, even if its corner is cut off. */}
      <span
        className="sheet-frame__name"
        style={{ marginLeft: px(Math.max(0, -f.x)), marginTop: px(Math.max(0, -f.y)) }}
      >
        {name}
        {clipped && <span className="sheet-frame__clipped">{t('sheet.clipped')}</span>}
      </span>
      {selected &&
        movable &&
        HANDLES.map((h) => (
          <span key={h} className={`frame-handle frame-handle--${h}`} data-handle={h} aria-hidden />
        ))}
    </div>
  );
}

/**
 * A divider between two neighbours of a split. Dragging previews live and becomes one undo step on
 * release; Escape during a drag puts it back. Arrow keys move a focused divider by 1 mm.
 */
function Divider({
  divider: d,
  layout,
  store,
  scale,
}: {
  divider: DividerBox;
  layout: SheetLayout;
  store: ProjectStore;
  scale: number;
}) {
  const drag = useRef<{ start: number; sizes: number[]; mins: number[]; pointer: number } | null>(null);
  const split = layout.splits.find((s) => s.split.id === d.splitId);
  const row = d.direction === 'row';
  const px = (mm: number) => mm * scale;

  const sizesAfter = (delta: number) =>
    split ? dragDivider(split.sizesMm, split.minsMm, d.index, delta) : undefined;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!split || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    drag.current = {
      start: row ? e.clientX : e.clientY,
      sizes: split.sizesMm,
      mins: split.minsMm,
      pointer: e.pointerId,
    };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.pointer !== e.pointerId) return;
    const delta = ((row ? e.clientX : e.clientY) - g.start) / scale;
    store.preview(setSplitSizes(d.splitId, dragDivider(g.sizes, g.mins, d.index, delta)));
  };
  const end = (e: PointerEvent<HTMLDivElement>, keep: boolean) => {
    if (!drag.current || drag.current.pointer !== e.pointerId) return;
    drag.current = null;
    if (keep) store.endGesture();
    else store.cancelGesture();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && drag.current) {
      drag.current = null;
      store.cancelGesture();
      return;
    }
    const keys = row ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
    const dir = keys[e.key as keyof typeof keys];
    if (dir === undefined || drag.current) return;
    e.preventDefault();
    const next = sizesAfter(dir * KEY_STEP_MM);
    if (next) store.commit(setSplitSizes(d.splitId, next));
  };

  const before = split?.sizesMm[d.index] ?? 0;
  const length = split ? split.sizesMm.reduce((a, b) => a + b, 0) : 0;
  const origin = split ? (row ? split.rect.x : split.rect.y) : 0;
  return (
    <div
      className={`sheet-divider sheet-divider--${d.direction}`}
      data-divider={`${d.splitId}:${d.index}`}
      role="separator"
      tabIndex={0}
      aria-label={t('sheet.divider')}
      aria-orientation={row ? 'vertical' : 'horizontal'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={length > 0 ? Math.round(((d.at - origin) / length) * 100) : 0}
      title={t('sheet.dividerHint', { mm: before.toFixed(1) })}
      style={
        row
          ? { left: px(d.at), top: px(d.from), height: px(d.to - d.from) }
          : { top: px(d.at), left: px(d.from), width: px(d.to - d.from) }
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onKeyDown={onKeyDown}
    />
  );
}
