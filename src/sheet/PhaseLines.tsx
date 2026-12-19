// The phase lines on the planning sheet and the phase columns in the Tijdlijn (decision 60, stage R2).
// A dotted line marks the end of its phase. Drag a line, or use the arrow keys on it (Shift: 10 mm),
// to move it: a drag previews live and is one undo step on release, Escape puts it back. A press on a
// line or a column selects its phase. Printed as drawn; the selection and overflow marks are not.
import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { measureText, useFontsVersion } from '../canvas/measure';
import { t } from '../i18n/t';
import type { Phase } from '../model/schema';
import { setPhaseLine } from '../planning/ops';
import type { ProjectStore } from '../project/store';
import { linePositions } from '../planning/lines';
import {
  COLUMN_LINE_HEIGHT,
  COLUMN_PAD_X_MM,
  COLUMN_PAD_Y_MM,
  gapShare,
  layoutPhaseColumns,
  LINE_KEY_STEP_BIG_MM,
  LINE_KEY_STEP_MM,
  lineShare,
  type LineGeometry,
} from './lineLayout';

/** A press on a line becomes a drag only after the pointer moves this far (CSS px). */
const DRAG_START_PX = 3;

interface Props {
  phases: readonly Phase[];
  geometry: LineGeometry;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  selectedId: string | undefined;
  onSelect: (phaseId: string) => void;
}

export function PhaseLines({ phases, geometry: g, store, scale, selectedId, onSelect }: Props) {
  const fonts = useFontsVersion();
  const columns = useMemo(() => {
    void fonts; // The measured widths depend on it.
    return layoutPhaseColumns(phases, g, measureText);
  }, [phases, g, fonts]);
  const positions = useMemo(() => linePositions(phases), [phases]);
  const px = (mm: number) => mm * scale;
  const drag = useRef<{ id: string; at: number; x0: number; pointer: number; moved: boolean } | null>(null);

  const move = (id: string, at: number) => setPhaseLine(id, at, gapShare(g));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>, id: string, at: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    drag.current = { id, at, x0: e.clientX, pointer: e.pointerId, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < DRAG_START_PX) return;
    d.moved = true;
    store.preview(move(d.id, d.at + lineShare(dx / scale, g)));
  };
  const end = (e: PointerEvent<HTMLDivElement>, keep: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    if (keep) store.endGesture();
    else store.cancelGesture();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, id: string, at: number) => {
    if (e.key === 'Escape' && drag.current) {
      drag.current = null;
      store.cancelGesture();
      e.stopPropagation();
      return;
    }
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (dir === 0 || drag.current || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const step = e.shiftKey ? LINE_KEY_STEP_BIG_MM : LINE_KEY_STEP_MM;
    store.commit(move(id, at + lineShare(dir * step, g)));
  };

  return (
    <div className="sheet-phases" data-testid="phase-lines">
      {columns.map((c, i) => {
        const phase = phases[i];
        if (!phase) return null;
        const at = positions[i] ?? 0;
        const selected = phase.id === selectedId;
        const width = c.lineX - c.x - 2 * COLUMN_PAD_X_MM * g.scale;
        return (
          <div key={phase.id}>
            <div
              className={[
                'sheet-phasecol',
                selected ? 'sheet-phasecol--selected' : '',
                c.overflow ? 'sheet-phasecol--overflow' : '',
              ].join(' ')}
              data-phase-column={phase.id}
              data-overflow={c.overflow || undefined}
              title={t('sheet.phaseColumn', { name: phase.name })}
              style={{
                left: px(c.x + COLUMN_PAD_X_MM * g.scale),
                top: px(g.timeline.y + COLUMN_PAD_Y_MM * g.scale),
                width: px(Math.max(0, width)),
                height: px(Math.max(0, g.timeline.h - 2 * COLUMN_PAD_Y_MM * g.scale)),
                fontSize: px(c.sizeMm),
                lineHeight: COLUMN_LINE_HEIGHT,
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                onSelect(phase.id);
              }}
            >
              {c.lines.map((line, k) => (
                <span key={k} className="sheet-phasecol__line">
                  {line.map((run, r) => (
                    <span key={r} className={run.bold ? 'sheet-phasecol__name' : undefined}>
                      {run.text}
                    </span>
                  ))}
                </span>
              ))}
            </div>
            <div
              className={`sheet-phaseline ${selected ? 'sheet-phaseline--selected' : ''}`}
              data-phase-line={phase.id}
              data-at={at}
              data-own-keys
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={t('sheet.phaseLine', { name: phase.name })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(at * 100)}
              title={t('sheet.phaseLineHint', { name: phase.name })}
              style={{ left: px(c.lineX), top: px(g.timeline.y), height: px(g.bottom - g.timeline.y) }}
              onPointerDown={(e) => onPointerDown(e, phase.id, at)}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => end(e, true)}
              onPointerCancel={(e) => end(e, false)}
              onLostPointerCapture={(e) => end(e, true)}
              onKeyDown={(e) => onKeyDown(e, phase.id, at)}
            />
          </div>
        );
      })}
    </div>
  );
}
