import { useMemo } from 'react';
import { measureText, useFontsVersion } from '../canvas/measure';
import type { Project } from '../model/schema';
import type { BlockNode } from '../model/template';
import type { Rect } from './layout';
import { layoutTaskTable, tableRect } from './taskLayout';

/** The table of tasks as it is drawn in its block; laid out again when a font has loaded. */
export function useTaskTable(project: Project, block: BlockNode, rect: Rect) {
  const fonts = useFontsVersion();
  const { tasks, phases } = project;
  const { labels } = project.sheet;
  const area = tableRect(block, rect);
  const { w, h } = area;
  const table = useMemo(() => {
    void fonts; // The measured widths depend on it.
    return layoutTaskTable(tasks, phases, labels, { w, h }, measureText);
  }, [tasks, phases, labels, w, h, fonts]);
  return { area, table };
}
