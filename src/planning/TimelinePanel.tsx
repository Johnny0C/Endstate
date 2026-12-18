// The timeline editor in the bottom panel (phase 6, stage 6.3): a time axis in Dutch time, rows for
// phases, milestones and events, tasks and sketches, and the list "No time yet". The wheel zooms at
// the pointer; dragging the background or Shift+wheel moves along; "Show all" fits everything.
// Clicking an item selects it (details in Properties); double-clicking a sketch opens it. Dragging
// items to another time is stage 6.4. The view is view state: never stored, never undoable.
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import type { Project } from '../model/schema';
import { formatDateTime } from '../model/time';
import type { ProjectStore } from '../project/store';
import type { Selection } from '../sheet/SheetView';
import { addEntry, nextEntryLabel, type EntryKind } from './ops';
import { formatPeriod } from './period';
import {
  axisDays,
  axisTicks,
  extentOf,
  fitView,
  GROUPS,
  LABEL_PX,
  newEntryTime,
  packRows,
  panBy,
  pickStep,
  timelineItems,
  zoomAt,
  type Group,
  type Span,
  type TimeItem,
  type Untimed,
  type View,
} from './timeline';

/** Height of one row of items, in px. */
const ROW = 22;
/** Room for the marker of a moment, left of its name. */
const MARK = 12;

interface Props {
  project: Project;
  store: ProjectStore;
  selection: Selection;
  /** The sketch the selection is about (a sketch or the frame that shows it). */
  selectedSketchId: string | undefined;
  onSelect: (s: Selection) => void;
  onOpen: (sketchId: string) => void;
}

export function TimelinePanel({ project, store, selection, selectedSketchId, onSelect, onOpen }: Props) {
  const [now] = useState(() => Date.now());
  // undefined: "Show all", which follows the content until the view is zoomed or moved.
  const [view, setView] = useState<View | undefined>(undefined);
  const { ref: plotRef, el: plotEl, width } = usePlotWidth();
  const { items, untimed } = useMemo(() => timelineItems(project), [project]);
  const extent = useMemo(() => extentOf(items), [items]);
  const shown = view ?? fitView(extent, width, now);
  const step = pickStep(shown.msPerPx);
  const end = shown.start + width * shown.msPerPx;
  const x = (time: number) => (time - shown.start) / shown.msPerPx;

  // Rows only change with the zoom, not when moving along: spans are measured from time 0.
  const layout = useMemo(() => layoutRows(items, shown.msPerPx), [items, shown.msPerPx]);

  // The wheel needs a native listener: React's is passive and cannot stop the page from scrolling.
  const latest = useRef({ shown, width });
  useLayoutEffect(() => {
    latest.current = { shown, width };
  });
  useEffect(() => {
    if (!plotEl) return;
    const onWheel = (e: WheelEvent) => {
      const { shown: v } = latest.current;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      e.preventDefault();
      if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) setView(panBy(v, e.shiftKey && dx === 0 ? dy : dx));
      else setView(zoomAt(v, Math.exp(-dy * 0.002), e.clientX - plotEl.getBoundingClientRect().left));
    };
    plotEl.addEventListener('wheel', onWheel, { passive: false });
    return () => plotEl.removeEventListener('wheel', onWheel);
  }, [plotEl]);

  const drag = useRef<{ x: number; view: View } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.tl-item')) return;
    drag.current = { x: e.clientX, view: shown };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setView(panBy(drag.current.view, drag.current.x - e.clientX));
  };
  const endDrag = () => {
    drag.current = null;
  };

  const zoomBy = (factor: number) => setView(zoomAt(shown, factor, width / 2));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onItem = e.target !== e.currentTarget;
    if (e.key === '+' || e.key === '=') zoomBy(2);
    else if (e.key === '-') zoomBy(0.5);
    else if (e.key === '0') setView(undefined);
    // On an item, the arrows are for moving it (stage 6.4).
    else if (!onItem && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      setView(panBy(shown, (e.key === 'ArrowLeft' ? -1 : 1) * width * 0.1));
    } else return;
    e.preventDefault();
  };

  const add = (kind: EntryKind) => {
    const id = uuidv7();
    const label = nextEntryLabel(project.timeline.entries, kind);
    if (store.commit(addEntry(id, kind, label, newEntryTime(shown, width)))) onSelect({ kind: 'entry', id });
  };

  const isSelected = (kind: TimeItem['kind'] | Untimed['kind'], id: string) => {
    if (kind === 'sketch') return selectedSketchId === id;
    const k = kind === 'milestone' || kind === 'event' ? 'entry' : kind;
    return selection?.kind === k && selection.id === id;
  };
  const select = (kind: TimeItem['kind'] | Untimed['kind'], id: string) =>
    onSelect({ kind: kind === 'milestone' || kind === 'event' ? 'entry' : kind, id });

  const ticks = axisTicks(shown.start, end, step);
  const clockSteps = step.unit === 'minute' || step.unit === 'hour';
  const days = clockSteps ? axisDays(shown.start, end) : [];

  return (
    <div className="timeline" data-testid="timeline" data-own-keys>
      <div className="timeline__bar">
        <button type="button" className="btn btn--small" title={t('timeline.addHint')} onClick={() => add('milestone')}>
          {t('timeline.addMilestone')}
        </button>
        <button type="button" className="btn btn--small" title={t('timeline.addHint')} onClick={() => add('event')}>
          {t('timeline.addEvent')}
        </button>
        <span className="timeline__gap" />
        <button
          type="button"
          className="btn btn--small"
          aria-label={t('timeline.zoomOut')}
          title={t('timeline.zoomOut')}
          onClick={() => zoomBy(0.5)}
        >
          −
        </button>
        <button
          type="button"
          className="btn btn--small"
          aria-label={t('timeline.zoomIn')}
          title={t('timeline.zoomIn')}
          onClick={() => zoomBy(2)}
        >
          +
        </button>
        <button
          type="button"
          className="btn btn--small"
          title={t('timeline.showAllHint')}
          aria-pressed={view === undefined}
          onClick={() => setView(undefined)}
        >
          {t('timeline.showAll')}
        </button>
        <span className="timeline__hint">{t('timeline.hint')}</span>
      </div>
      <div className="timeline__main">
        <div className="timeline__scroll">
          <div className="timeline__names" aria-hidden>
            <div className="timeline__axis-corner" />
            {GROUPS.map((g) => (
              <div key={g} className="timeline__name" style={{ height: rowsHeight(layout.rows[g]) }}>
                {t(`timeline.group.${g}`)}
              </div>
            ))}
          </div>
          <div
            ref={plotRef}
            className="timeline__plot"
            role="group"
            tabIndex={0}
            aria-label={t('timeline.label', { start: formatDateTime(isoOf(shown.start)), end: formatDateTime(isoOf(end)) })}
            data-testid="timeline-plot"
            data-ms-per-px={shown.msPerPx}
            data-start={shown.start}
            data-step={`${step.n}${step.unit}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
          >
            <div className="timeline__axis" data-testid="timeline-axis">
              <div className="timeline__axis-row">
                {(clockSteps ? days : ticks).map((d, i, all) => {
                  const next = all[i + 1];
                  // A date stays in view at the left while its day is shown, until the next one comes.
                  const left = Math.min(Math.max(x(d.t), 0), (next ? x(next.t) : Infinity) - LABEL_PX.date);
                  return (
                    <span key={d.t} className="timeline__date" style={{ left: Math.max(left, x(d.t)) }}>
                      {d.label}
                    </span>
                  );
                })}
              </div>
              <div className="timeline__axis-row">
                {clockSteps &&
                  ticks.map((tick) => (
                    <span key={tick.t} className="timeline__clock" style={{ left: x(tick.t) }}>
                      {tick.label}
                    </span>
                  ))}
              </div>
            </div>
            <div className="timeline__grid" aria-hidden>
              {ticks.map((tick) => (
                <span key={tick.t} className="timeline__line" style={{ left: x(tick.t) }} />
              ))}
              {days.map((d) => (
                <span key={d.t} className="timeline__line timeline__line--day" style={{ left: x(d.t) }} />
              ))}
            </div>
            {GROUPS.map((g) => (
              <div
                key={g}
                className="timeline__rows"
                style={{ height: rowsHeight(layout.rows[g]) }}
                role="list"
                aria-label={t(`timeline.group.${g}`)}
                data-group={g}
              >
                {items.map((item) =>
                  item.group !== g ? null : (
                    <ItemView
                      key={item.key}
                      item={item}
                      row={layout.row.get(item.key) ?? 0}
                      x={x}
                      width={width}
                      selected={isSelected(item.kind, item.id)}
                      onSelect={() => select(item.kind, item.id)}
                      onOpen={item.kind === 'sketch' ? () => onOpen(item.id) : undefined}
                    />
                  ),
                )}
              </div>
            ))}
            {items.length === 0 && <p className="timeline__nothing panel-note">{t('timeline.nothing')}</p>}
          </div>
        </div>
        <section className="timeline__untimed" aria-label={t('timeline.untimed')} data-testid="timeline-untimed">
          <h4 className="panel-section__title">{t('timeline.untimed')}</h4>
          {untimed.length === 0 ? (
            <p className="panel-note">{t('timeline.untimedNone')}</p>
          ) : (
            <ul className="timeline__untimed-list">
              {untimed.map((u) => (
                <li key={`${u.kind}:${u.id}`}>
                  <button
                    type="button"
                    className="timeline__untimed-item"
                    aria-pressed={isSelected(u.kind, u.id)}
                    title={u.kind === 'sketch' ? t('timeline.untimedSketch') : undefined}
                    onClick={() => select(u.kind, u.id)}
                    onDoubleClick={u.kind === 'sketch' ? () => onOpen(u.id) : undefined}
                  >
                    <span className="timeline__kind">{t(`timeline.kind.${u.kind}`)}</span>
                    <span className="timeline__untimed-name">{u.name || t('panel.sketches.unnamed')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function ItemView({
  item,
  row,
  x,
  width,
  selected,
  onSelect,
  onOpen,
}: {
  item: TimeItem;
  row: number;
  x: (t: number) => number;
  width: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: (() => void) | undefined;
}) {
  const shape = shapeOf(item);
  const name = item.name || t('panel.sketches.unnamed');
  const [left, right] = spanOf(item, shape, x);
  // Outside the view: not drawn (its row is still kept).
  if (right < -50 || left > width + 50) return null;
  const time =
    item.end === undefined && item.start !== undefined && shape === 'point'
      ? formatDateTime(isoOf(item.start))
      : formatPeriod({ start: isoOf(item.start), end: isoOf(item.end) });
  const label = t(onOpen ? 'timeline.itemSketch' : 'timeline.item', {
    kind: t(`timeline.kind.${item.kind}`),
    name,
    time,
  });
  const style = {
    top: row * ROW + 2,
    left,
    width: right - left,
    ...(item.color ? { '--tl-color': item.color } : {}),
  } as CSSProperties;
  // A bar's name stays in view while part of the bar is.
  const inset = shape === 'bar' ? Math.max(0, Math.min(-left, right - left - textPx(name) - 8)) : 0;
  return (
    <button
      type="button"
      role="listitem"
      className={[
        'tl-item',
        `tl-item--${item.kind}`,
        `tl-item--${shape}`,
        item.color ? 'tl-item--colored' : '',
        selected ? 'tl-item--selected' : '',
      ].join(' ')}
      style={style}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      data-item-id={item.id}
      data-kind={item.kind}
      onClick={onSelect}
      onDoubleClick={onOpen}
    >
      {shape === 'point' && <span className="tl-item__mark" aria-hidden />}
      <span className="tl-item__name" style={inset ? { paddingLeft: inset } : undefined}>
        {name}
      </span>
    </button>
  );
}

// ---- Layout ----

type Shape = 'bar' | 'point' | 'openEnd' | 'openStart';

/** A period is a bar; a milestone or an event without an end a point; one edge only an open bar. */
function shapeOf(item: TimeItem): Shape {
  if (item.kind === 'milestone') return 'point';
  if (item.start !== undefined && item.end !== undefined) return 'bar';
  if (item.kind === 'event') return 'point';
  return item.start !== undefined ? 'openEnd' : 'openStart';
}

/** Left and right in px, with room for the name. */
function spanOf(item: TimeItem, shape: Shape, x: (t: number) => number): [number, number] {
  const name = textPx(item.name || t('panel.sketches.unnamed')) + 8;
  const a = x(item.start ?? item.end ?? 0);
  if (shape === 'bar') return [a, Math.max(x(item.end ?? 0), a + 2)];
  if (shape === 'point') return [a - MARK / 2, a + MARK / 2 + name];
  if (shape === 'openEnd') return [a, a + name + 16];
  return [a - name - 16, a];
}

function layoutRows(items: readonly TimeItem[], msPerPx: number) {
  const x = (time: number) => time / msPerPx;
  const spans: Record<Group, Span[]> = { phases: [], entries: [], tasks: [], sketches: [] };
  for (const item of items) {
    const shape = shapeOf(item);
    const [x0, x1] = spanOf(item, shape, x);
    // A bar's name needs room too, when the bar is short.
    const end = shape === 'bar' ? Math.max(x1, x0 + textPx(item.name) + 8) : x1;
    spans[item.group].push({ key: item.key, x0, x1: end });
  }
  const row = new Map<string, number>();
  const rows = {} as Record<Group, number>;
  for (const g of GROUPS) {
    const packed = packRows(spans[g]);
    for (const [k, r] of packed.row) row.set(k, r);
    rows[g] = Math.max(1, packed.rows);
  }
  return { row, rows };
}

const rowsHeight = (rows: number) => rows * ROW + 4;

// ---- Small helpers ----

function isoOf(ms: number): string;
function isoOf(ms: number | undefined): string | undefined;
function isoOf(ms: number | undefined) {
  return ms === undefined ? undefined : new Date(ms).toISOString();
}

let measure: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
/** The width of a name in the timeline's font, in px. */
function textPx(text: string): number {
  const known = widths.get(text);
  if (known !== undefined) return known;
  if (measure === undefined) {
    try {
      measure = document.createElement('canvas').getContext('2d');
    } catch {
      measure = null;
    }
    if (measure) measure.font = '12px Inter, sans-serif';
  }
  const w = measure ? measure.measureText(text).width : text.length * 7;
  widths.set(text, w);
  return w;
}

/** The plot's width in px, kept up to date. */
function usePlotWidth() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setWidth(el.clientWidth || 800);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ref: setEl, el, width };
}

