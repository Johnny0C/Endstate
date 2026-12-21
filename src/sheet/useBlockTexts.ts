import { useMemo } from 'react';
import { fontBox, measureText, useFontsVersion } from '../canvas/measure';
import { pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
import { layoutBlockTexts } from './textFit';

/** The texts of the blocks that do not fit; worked out again when a font has loaded. */
export function useCutTexts(project: Project) {
  const fonts = useFontsVersion();
  const { template, splitSizes, labels, blocks } = project.sheet;
  const { paper } = project;
  return useMemo(() => {
    void fonts; // The measured widths depend on it.
    return layoutBlockTexts({ template, splitSizes, labels, blocks }, pageSizeMm(paper), measureText, fontBox).filter(
      (x) => x.overflow,
    );
  }, [template, splitSizes, labels, blocks, paper, fonts]);
}
