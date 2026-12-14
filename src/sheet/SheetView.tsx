// The planning sheet as printed: white paper, blocks placed by the layout engine, labels as the
// template says (top, inline, left-vertical), draggable dividers. Everything is positioned in mm
// and scaled to the screen with `scale` (CSS px per mm). Selection is view state, kept outside.
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../i18n/t';
import { pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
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
import { setBlockField, setBlockText, setSplitSizes } from './ops';

export type Selection =
  { kind: 'block'; id: string } | { kind: 'sketch'; id: string } | { kind: 'frame'; id: string } | null;

/** Sheet type sizes in mm: about 10 pt text and 8.5 pt bold labels. */
const TEXT_MM = 3.5;
const LABEL_MM = 3;
/** One arrow-key press on a focused divider moves it this far. */
const KEY_STEP_MM = 1;

interface Props {
  project: Project;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

export function SheetView({ project, store, scale, selection, onSelect }: Props) {
  const page = pageSizeMm(project.paper);
  const layout = layoutSheet(project.sheet.template, project.sheet.splitSizes, page);
  const overSketch = project.sheet.pageSketch !== undefined;
  const px = (mm: number) => mm * scale;
  const box = (r: Rect) => ({ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });

  return (
    <div
      className="sheet"
      data-testid="paper"
      data-width-mm={page.w}
      data-height-mm={page.h}
      role="region"
      aria-label={t('sheet.label', { w: page.w, h: page.h })}
      style={
        {
          width: px(page.w),
          height: px(page.h),
          fontSize: px(TEXT_MM),
          '--mm': `${scale}px`,
          '--strip': `${px(LABEL_STRIP_MM)}px`,
        } as CSSProperties
      }
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const ps = project.sheet.pageSketch;
        onSelect(ps ? { kind: 'sketch', id: ps.sketchId } : null);
      }}
    >
      {layout.blocks.length > 0 && <div className="sheet__inner" style={box(layout.inner)} />}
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
        >
          <BlockBody
            block={block}
            rect={rect}
            project={project}
            store={store}
            scale={scale}
            selection={selection}
            onSelect={onSelect}
          />
        </div>
      ))}
      {layout.dividers.map((d) => (
        <Divider key={`${d.splitId}:${d.index}`} divider={d} layout={layout} store={store} scale={scale} />
      ))}
    </div>
  );
}

function Label({
  text,
  position,
  scale,
}: {
  text: string;
  position: BlockNode['labelPosition'];
  scale: number;
}) {
  return (
    <span className={`sheet-label sheet-label--${position}`} style={{ fontSize: LABEL_MM * scale }}>
      {text}
    </span>
  );
}

function BlockBody({
  block,
  rect,
  project,
  store,
  scale,
  selection,
  onSelect,
}: {
  block: BlockNode;
  rect: Rect;
  project: Project;
  store: ProjectStore;
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const labels = project.sheet.labels;
  const label = block.labelKey !== undefined ? (labels[block.labelKey] ?? '') : '';
  const content = project.sheet.blocks[block.id];

  if (block.kind === 'fields' && content?.kind === 'fields') {
    // Each field has its own label: above its text ("top") or beside it (any other position).
    const fieldLabels = block.labelPosition === 'top' ? 'top' : 'inline';
    return (
      <div className="sheet-fields">
        {(block.fields ?? []).map((f) => (
          <label key={f.id} className={`sheet-field sheet-field--${fieldLabels}`}>
            <Label text={labels[f.labelKey] ?? ''} position={fieldLabels} scale={scale} />
            <CommitField
              multiline
              className="sheet-text"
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
      <Label text={label} position={block.labelPosition} scale={scale} />
      {block.kind === 'text' && content?.kind === 'text' && (
        <CommitField
          multiline
          className={`sheet-text ${strip ? 'sheet-text--beside-strip' : ''}`}
          label={label || block.id}
          value={content.text}
          onCommit={(text) => store.commit(setBlockText(block.id, text))}
          testId={`text-${block.id}`}
        />
      )}
      {block.kind === 'sketchArea' && (
        <SketchArea
          area={contentRect(block, rect)}
          origin={rect}
          project={project}
          scale={scale}
          selection={selection}
          onSelect={onSelect}
        />
      )}
    </>
  );
}

/**
 * The frames in the sketch area, at their stored position (mm from the area's top-left). Frames
 * that no longer fit are clipped at the area's edge. Adding, moving and resizing come in stage 2.5.
 */
function SketchArea({
  area,
  origin,
  project,
  scale,
  selection,
  onSelect,
}: {
  area: Rect;
  origin: Rect;
  project: Project;
  scale: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const px = (mm: number) => mm * scale;
  return (
    <div
      className="sheet-area"
      style={{ left: px(area.x - origin.x), top: 0, width: px(area.w), height: px(area.h) }}
    >
      {project.sheet.frames.map((f) => {
        const sketch = project.sketches.find((s) => s.id === f.sketchId);
        const selected = selection?.kind === 'frame' && selection.id === f.id;
        return (
          <div
            key={f.id}
            className={`sheet-frame ${selected ? 'sheet-frame--selected' : ''}`}
            data-frame-id={f.id}
            style={{ left: px(f.x), top: px(f.y), width: px(f.w), height: px(f.h) }}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect({ kind: 'frame', id: f.id });
            }}
          >
            <span className="sheet-frame__name">{sketch?.name}</span>
          </div>
        );
      })}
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
