// One sketch opened full-size (plan stage 2.5, wireframe screen 2): its white page at the sketch's
// own size in mm, scaled to the screen with `scale` (CSS px per mm). The page shows the sketch's
// content through SketchScene (stage 3.1); with a drawing tool picked, SketchEditor lies on top
// and draws on it (stage 3.2); with the Select tool, SelectionEditor selects and edits (stage 3.3),
// and a text being edited gets a text box on top (stage 3.4).
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { DrawStyle } from '../drawing/presets';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { preloadTextFonts } from './measure';
import { selectableObjects } from './selection';
import { SelectionEditor } from './SelectionEditor';
import { SketchEditor } from './SketchEditor';
import { SketchSvg } from './SketchScene';
import { ExistingTextEditor } from './TextEditBox';
import type { ToolId } from './tools';

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  tool: ToolId;
  style: DrawStyle;
  activeLayerId: string | undefined;
  onMessage: (message: string | undefined) => void;
  onSelect: () => void;
  /** The selected objects (view state, kept by the workspace). */
  selectedObjects: readonly string[];
  onSelectObjects: (ids: string[]) => void;
}

export function SketchPage(props: Props) {
  const { sketch, store, scale, tool, style, activeLayerId, onMessage, onSelect } = props;
  const { widthMm: w, heightMm: h } = sketch;
  // The objects being dragged (the drag layer, plan choice 3).
  const [lifted, setLifted] = useState<ReadonlySet<string> | undefined>(undefined);
  // The text being edited in place. Dropped when another tool is picked or the object is gone.
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  if (editingId !== undefined && tool !== 'select') setEditingId(undefined);
  const editing =
    editingId === undefined ? undefined : selectableObjects(sketch).find((o) => o.id === editingId);
  const pageRef = useRef<HTMLDivElement>(null);
  // Text boxes are as wide as their text: have every font ready before one is picked.
  useEffect(preloadTextFonts, []);

  /**
   * A press on the page first finishes what is being typed elsewhere (a Properties field, an
   * existing text), because the editors prevent the browser's own focus change. SketchEditor
   * finishes its own new text.
   */
  const finishTyping = () => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && (editing || !pageRef.current?.contains(el))) el.blur();
  };
  return (
    <div
      ref={pageRef}
      className="sheet sketch-page"
      data-testid="paper"
      data-sketch-id={sketch.id}
      data-width-mm={w}
      data-height-mm={h}
      role="region"
      aria-label={t('sketch.page.label', { name: sketch.name, w: round(w), h: round(h) })}
      style={{ width: w * scale, height: h * scale, '--mm': `${scale}px` } as CSSProperties}
      onPointerDownCapture={(e) => {
        if (!(e.target instanceof HTMLTextAreaElement)) finishTyping();
      }}
      onPointerDown={onSelect}
    >
      <SketchSvg sketch={sketch} className="sketch-page__scene" lifted={lifted} omit={editing?.id} />
      {tool === 'select' ? (
        <SelectionEditor
          sketch={sketch}
          store={store}
          scale={scale}
          selected={props.selectedObjects}
          onSelected={props.onSelectObjects}
          lifted={lifted}
          onLift={setLifted}
          editingText={editing !== undefined}
          onEditText={setEditingId}
        />
      ) : (
        // Keyed by tool: switching tools drops a shape in progress.
        <SketchEditor
          key={tool}
          sketch={sketch}
          store={store}
          tool={tool}
          style={style}
          activeLayerId={activeLayerId}
          scale={scale}
          onMessage={onMessage}
        />
      )}
      {editing?.shape === 'text' && (
        <ExistingTextEditor
          key={editing.id}
          o={editing}
          sketchId={sketch.id}
          store={store}
          scale={scale}
          onClose={() => setEditingId(undefined)}
        />
      )}
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
