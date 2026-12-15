// One sketch opened full-size (plan stage 2.5, wireframe screen 2): its white page at the sketch's
// own size in mm, scaled to the screen with `scale` (CSS px per mm). SketchCanvas draws the content
// and holds the editors.
import type { CSSProperties } from 'react';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { SketchCanvas, type EditorState } from './SketchCanvas';

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  /** CSS px per mm. */
  scale: number;
  editor: EditorState;
  onSelect: () => void;
}

export function SketchPage({ sketch, store, scale, editor, onSelect }: Props) {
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
      <SketchCanvas
        sketch={sketch}
        store={store}
        scale={scale}
        editor={editor}
        active
        sceneClass="sketch-page__scene"
      />
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
