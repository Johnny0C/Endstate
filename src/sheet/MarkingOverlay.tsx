// The classification marking on the sheet on screen (decision 67, stage 8.4): the same items as in
// the exports (export/marking.ts), drawn as SVG in mm over the paper. It takes no pointer events.
import { useMemo } from 'react';
import { fontBox, measureText, useFontsVersion } from '../canvas/measure';
import { t } from '../i18n/t';
import type { Project } from '../model/schema';
import { markingItems, markingText } from '../export/marking';
import { sheetMarkingPlace } from '../export/pictureLayout';
import { Item } from '../export/SheetPicture';

const NO_SKETCHES = new Map();

export function MarkingOverlay({ project }: { project: Project }) {
  const fonts = useFontsVersion();
  const text = markingText(project.classification);
  const { paper, mode } = project;
  const { template, pageSketch } = project.sheet;
  const items = useMemo(() => {
    void fonts; // The measured widths depend on it.
    if (!text) return [];
    return markingItems(
      text,
      sheetMarkingPlace({ paper, mode, sheet: { template, pageSketch } }),
      measureText,
      fontBox,
    );
  }, [text, paper, mode, template, pageSketch, fonts]);
  if (!text) return null;
  const { w, h } = sheetMarkingPlace({ paper, mode, sheet: { template, pageSketch } }).page;
  return (
    <svg
      className="sheet-marking"
      data-testid="sheet-marking"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={t('marking.onSheet', { text })}
    >
      {items.map((item, i) => (
        <Item key={i} item={item} sketches={NO_SKETCHES} />
      ))}
    </svg>
  );
}
