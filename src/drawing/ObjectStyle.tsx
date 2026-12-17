// The drawing part of the Properties panel, full-size and on the sheet (plan 3, stage 3.4): the
// style of the selected objects, or, with a drawing tool picked, the style of new objects.
// Changes to the selection go to the store, one undo step each; the style for new objects is view
// state and not undoable.
import type { ReactNode } from 'react';
import { measureText, useFontsVersion } from '../canvas/measure';
import { replaceObjects } from '../canvas/objectOps';
import { isDrawing, selectableObjects, turnTogether } from '../canvas/selection';
import { patchDrawStyle, restyled, sampleOf, summarize, type StylePatch } from '../canvas/styling';
import type { ToolId } from '../canvas/tools';
import { canTurn, storedAngle } from '../canvas/turn';
import { t } from '../i18n/t';
import type { Sketch, SketchObject } from '../model/schema';
import type { ProjectStore } from '../project/store';
import type { DrawStyle } from './presets';
import { NumberInput, StyleFields } from './StyleFields';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;

export interface DrawingPanel {
  /** The sketch being edited; undefined on the sheet when a tool is picked before any sketch is. */
  sketch: Sketch | undefined;
  tool: ToolId;
  style: DrawStyle;
  onStyle: (change: (style: DrawStyle) => DrawStyle) => void;
  selectedIds: readonly string[];
}

/** `children` (the sketch's own properties) are shown when no object is selected. */
export function ObjectStyle({
  store,
  drawing,
  children,
}: {
  store: ProjectStore;
  drawing: DrawingPanel;
  children: ReactNode;
}) {
  useFontsVersion(); // The text box width depends on the loaded fonts.
  const { sketch, tool, style, onStyle, selectedIds } = drawing;

  if (tool === 'symbol' || tool === 'graphic') return <p className="panel-note">{t('style.symbols')}</p>;
  if (tool !== 'select') {
    const sample = sampleOf(tool, style, measureText);
    if (!sample) return null;
    const summary = summarize([sample], measureText);
    // A filled area always keeps its fill.
    if (tool === 'area' && summary.fill) summary.fill.removable = false;
    return (
      <div className="props">
        <p className="panel-line" data-testid="style-target">
          <strong>{t('style.newObjects', { tool: t(`tool.${tool}`) })}</strong>
        </p>
        <StyleFields
          key={tool}
          summary={summary}
          onPatch={(patch) => onStyle((s) => patchDrawStyle(tool, s, patch, measureText))}
          onEnd={() => {}}
          showBoxWidth={false}
        />
      </div>
    );
  }

  const ids = new Set(selectedIds);
  const pickAll = (s: Sketch) => selectableObjects(s).filter((o) => ids.has(o.id));
  // Symbols in the selection keep the standard's colours (decision 13): only the drawings are styled.
  const pick = (s: Sketch): Drawing[] => pickAll(s).filter(isDrawing);
  const all = sketch && ids.size ? pickAll(sketch) : [];
  const objects = all.filter(isDrawing);
  if (all.length > 0 && objects.length === 0) return <p className="panel-note">{t('style.symbols')}</p>;
  if (!sketch || objects.length === 0) {
    return (
      <>
        {children}
        <p className="panel-note">{t('style.hint')}</p>
      </>
    );
  }
  const patchSelection = (patch: StylePatch, live: boolean) => {
    // The store's objects, not the rendered ones: live changes can come faster than renders.
    const now = store.getState().sketches.find((s) => s.id === sketch.id);
    if (!now) return;
    const recipe = replaceObjects(sketch.id, restyled(pick(now), patch, measureText));
    if (live) store.preview(recipe);
    else store.commit(recipe);
  };
  const only = objects.length === 1 ? objects[0] : undefined;
  // One that stores its angle shows it; anything else is turned from how it is now.
  const angle = only && storedAngle(only);
  const turnBy = (deg: number) => {
    const now = store.getState().sketches.find((s) => s.id === sketch.id);
    if (now && deg) store.commit(replaceObjects(sketch.id, turnTogether(pick(now), deg, measureText)));
  };
  return (
    <div className="props">
      <p className="panel-line" data-testid="style-target">
        <strong>{only ? shapeName(only) : t('select.many', { n: objects.length })}</strong>
      </p>
      {all.length > objects.length && <p className="panel-note">{t('style.symbols')}</p>}
      <StyleFields
        // A new selection starts with fresh fields (no half-typed values or old messages).
        key={objects.map((o) => o.id).join()}
        summary={summarize(objects, measureText)}
        onPatch={patchSelection}
        onEnd={() => store.endGesture()}
        showBoxWidth
      />
      {all.length === objects.length && canTurn(objects) && (
        <NumberInput
          key={`turn ${objects.map((o) => o.id).join()}`}
          name={t(angle === undefined ? 'style.turnBy' : 'style.angle')}
          value={angle ?? 0}
          min={-360}
          max={360}
          onCommit={(v) => turnBy(v - (angle ?? 0))}
        />
      )}
    </div>
  );
}

const shapeName = (o: Drawing) => t(o.shape === 'ellipse' && o.rx === o.ry ? 'tool.circle' : `tool.${o.shape}`);
