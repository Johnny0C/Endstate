// A sketch's content with the editors on top (plan 3, choice 1): used full-size (SketchPage) and in
// place on the sheet, inside a frame or the whole-page sketch (SheetView, stage 3.6). It fills its
// parent, which must have the sketch's size in mm times `scale`.
// - With a drawing tool picked, SketchEditor draws on it. On the sheet every sketch then has one, so
//   a press in a frame that is not being edited yet draws at once.
// - With a symbol picked in the library, SymbolPlacer places it, also by drag and drop.
// - With a line or area picked in the Tactical graphics panel, GraphicPlacer places its points.
// - With the Select tool, SelectionEditor selects and edits, but only in the sketch being edited
//   (`active`). Otherwise it is a static picture and the parent handles the pointer.
// - With the Select tool, resting on a symbol, line or area shows its card, in a static picture too (stage 4.5).
import { useEffect, useRef, useState } from 'react';
import type { DrawStyle } from '../drawing/presets';
import { useSymbolCard } from '../library/useSymbolCard';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { GraphicPlacer } from './GraphicPlacer';
import { preloadTextFonts } from './measure';
import type { NewGraphic, NewSymbol } from './objectOps';
import { selectableObjects } from './selection';
import { SelectionEditor } from './SelectionEditor';
import { SketchEditor } from './SketchEditor';
import { SketchSvg } from './SketchScene';
import { SymbolPlacer } from './SymbolPlacer';
import { ExistingTextEditor } from './TextEditBox';
import type { ToolId } from './tools';

/** What the workspace keeps about drawing: view state, shared by the full-size view and the sheet. */
export interface EditorState {
  tool: ToolId;
  style: DrawStyle;
  /** What the 'symbol' tool places. */
  symbol: NewSymbol;
  /** What the 'graphic' tool places, and how many of its points are placed. */
  graphic: NewGraphic;
  onGraphicProgress: (count: number) => void;
  /** A symbol dragged from the library was dropped on a sketch. */
  onDropped: (sketchId: string, objectId: string) => void;
  activeLayerOf: (sketch: Sketch) => string | undefined;
  /** The selected objects of the sketch being edited. */
  selectedObjects: readonly string[];
  onSelectObjects: (ids: string[]) => void;
}

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  editor: EditorState;
  /** This is the sketch being edited (always true full-size). */
  active: boolean;
  sceneClass: string;
}

export function SketchCanvas({ sketch, store, scale, editor, active, sceneClass }: Props) {
  const { tool, style } = editor;
  // The objects being dragged (the drag layer, plan choice 3).
  const [lifted, setLifted] = useState<ReadonlySet<string> | undefined>(undefined);
  // The text being edited in place. Dropped when another tool is picked or the object is gone.
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  // Goes up when another sketch takes over: a polyline in progress here is then dropped.
  const [epoch, setEpoch] = useState(0);
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active) {
      setEpoch(epoch + 1);
      setLifted(undefined);
    }
  }
  if (editingId !== undefined && (tool !== 'select' || !active)) setEditingId(undefined);
  const editing =
    editingId === undefined ? undefined : selectableObjects(sketch).find((o) => o.id === editingId);
  const ref = useRef<HTMLDivElement>(null);
  const interactive = active || tool !== 'select';
  // Text boxes are as wide as their text: have every font ready before one is picked.
  useEffect(() => {
    if (interactive) preloadTextFonts();
  }, [interactive]);

  const symbolCard = useSymbolCard(sketch, scale, tool === 'select' && !lifted);

  /**
   * A press here first finishes what is being typed elsewhere (a Properties field, a block's text,
   * an existing text), because the editors prevent the browser's own focus change. SketchEditor
   * finishes its own new text.
   */
  const finishTyping = () => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && (editing || !ref.current?.contains(el))) el.blur();
  };
  return (
    <div
      ref={ref}
      className="sketch-canvas"
      // Empty: keeps the frame's "double-click to edit" tooltip away from the card.
      title={symbolCard.overSymbol ? '' : undefined}
      {...symbolCard.handlers}
      onPointerDownCapture={(e) => {
        symbolCard.onPress();
        if (interactive && !(e.target instanceof HTMLTextAreaElement)) finishTyping();
      }}
    >
      {symbolCard.card}
      <SketchSvg sketch={sketch} className={sceneClass} lifted={lifted} omit={editing?.id} />
      {tool === 'symbol' ? (
        <SymbolPlacer
          sketch={sketch}
          store={store}
          symbol={editor.symbol}
          activeLayerId={editor.activeLayerOf(sketch)}
          onDropped={(id) => editor.onDropped(sketch.id, id)}
        />
      ) : tool === 'graphic' ? (
        // Keyed: another graphic or another sketch drops the points in progress.
        <GraphicPlacer
          key={`${editor.graphic.sidc.entity}:${epoch}`}
          sketch={sketch}
          store={store}
          graphic={editor.graphic}
          activeLayerId={editor.activeLayerOf(sketch)}
          scale={scale}
          onProgress={editor.onGraphicProgress}
        />
      ) : tool !== 'select' ? (
        // Keyed by tool: switching tools drops a shape in progress.
        <SketchEditor
          key={`${tool}:${epoch}`}
          sketch={sketch}
          store={store}
          tool={tool}
          style={style}
          activeLayerId={editor.activeLayerOf(sketch)}
          scale={scale}
        />
      ) : (
        active && (
          <SelectionEditor
            sketch={sketch}
            store={store}
            scale={scale}
            selected={editor.selectedObjects}
            onSelected={editor.onSelectObjects}
            lifted={lifted}
            onLift={setLifted}
            editingText={editing !== undefined}
            onEditText={setEditingId}
          />
        )
      )}
      {editing?.kind === 'drawing' && editing.shape === 'text' && (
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
