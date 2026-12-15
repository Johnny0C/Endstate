// One sketch opened full-size (plan stage 2.5, wireframe screen 2): its white page at the sketch's
// own size in mm, scaled to the screen with `scale` (CSS px per mm). The page shows the sketch's
// content through SketchScene (stage 3.1); with a drawing tool picked, SketchEditor lies on top
// and draws on it (stage 3.2); with the Select tool, SelectionEditor selects and edits (stage 3.3).
import { useState, type CSSProperties } from 'react';
import type { DrawStyle } from '../drawing/presets';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { SelectionEditor } from './SelectionEditor';
import { SketchEditor } from './SketchEditor';
import { SketchSvg } from './SketchScene';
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
  return (
    <div
      className="sheet sketch-page"
      data-testid="paper"
      data-sketch-id={sketch.id}
      data-width-mm={w}
      data-height-mm={h}
      role="region"
      aria-label={t('sketch.page.label', { name: sketch.name, w: round(w), h: round(h) })}
      style={{ width: w * scale, height: h * scale, '--mm': `${scale}px` } as CSSProperties}
      onPointerDown={onSelect}
    >
      <SketchSvg sketch={sketch} className="sketch-page__scene" lifted={lifted} />
      {tool === 'select' ? (
        <SelectionEditor
          sketch={sketch}
          store={store}
          scale={scale}
          selected={props.selectedObjects}
          onSelected={props.onSelectObjects}
          lifted={lifted}
          onLift={setLifted}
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
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
