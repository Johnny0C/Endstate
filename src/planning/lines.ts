// Where the phase lines stand (decision 60, stage R2). Pure. A line marks the END of its phase; the
// first phase starts at the left edge. Positions are shares of the Tijdlijn's width (0 = left, 1 =
// right), in the order of the Phases list, and always strictly rising.
//
// Phases from before R2 have no stored `lineAt`: they are spread evenly between their neighbours,
// and recipes that change the lines store every position, so nothing moves by itself later.
import type { Phase } from '../model/schema';

type Lined = Pick<Phase, 'lineAt'>;

/**
 * The position of every line, in list order. A stored position that does not come after the one
 * before it counts as missing. Missing ones are spread evenly up to the next stored one, or to the
 * right edge: one new phase alone stands in the middle, one after others halfway to the edge.
 */
export function linePositions(phases: readonly Lined[]): number[] {
  const out: number[] = [];
  let prev = 0;
  let i = 0;
  while (i < phases.length) {
    const own = phases[i]?.lineAt;
    if (own !== undefined && own > prev && own <= 1) {
      out.push(own);
      prev = own;
      i++;
      continue;
    }
    // A run of missing ones, up to the next stored one that can follow `prev`.
    let j = i;
    while (j < phases.length) {
      const at = phases[j]?.lineAt;
      if (j > i && at !== undefined && at > prev && at <= 1) break;
      j++;
    }
    const bound = j < phases.length ? (phases[j]?.lineAt ?? 1) : 1;
    const run = j - i;
    for (let k = 1; k <= run; k++) out.push(prev + ((bound - prev) * k) / (run + 1));
    prev = out[out.length - 1] ?? prev;
    i = j;
  }
  return out;
}

/** Where a new line goes after `positions`: halfway to the right edge, or the middle for the first. */
export function newLineAt(positions: readonly number[]): number {
  const last = positions[positions.length - 1];
  return last === undefined ? 0.5 : last + (1 - last) / 2;
}

/**
 * Keeps line `index` at least `gap` away from its neighbours and from the left edge; the last one may
 * reach the right edge. Lines never pass each other. Without room it stays where it is.
 */
export function clampLine(positions: readonly number[], index: number, at: number, gap: number): number {
  const lo = (positions[index - 1] ?? 0) + gap;
  const next = positions[index + 1];
  const hi = next === undefined ? 1 : next - gap;
  const current = positions[index] ?? at;
  if (lo > hi) return current;
  return Math.min(hi, Math.max(lo, at));
}

/** The columns between the lines: the first starts at 0, each ends at its phase's line. */
export function phaseColumns(positions: readonly number[]): { from: number; to: number }[] {
  return positions.map((to, i) => ({ from: positions[i - 1] ?? 0, to }));
}
