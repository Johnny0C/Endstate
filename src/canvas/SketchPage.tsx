// One sketch opened full-size (plan stage 2.5, wireframe screen 2): its white page at the sketch's
// own size in mm, scaled to the screen with `scale` (CSS px per mm). The page shows the sketch's
// content through SketchScene (stage 3.1); with a drawing tool picked, SketchEditor lies on top
// and draws on it (stage 3.2).
import type { CSSProperties } from 'react';
import type { DrawStyle } from '../drawing/presets';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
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
}

export function SketchPage({ sketch, store, scale, tool, style, activeLayerId, onMessage, onSelect }: Props) {
  const { widthMm: w, heightMm: h } = sketch;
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
      <SketchSvg sketch={sketch} className="sketch-page__scene" />
      {tool !== 'select' && (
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
