// The restricted target and no strike signs (1.2.5, figures 1-5 and 1-6), which milsymbol does not draw. They
// stand at the top right of the octagon, over the frame, in a fixed place for every frame.
import { targetSigns } from './corrections';
import type { Picture } from './engine';
import type { SvgPart } from './svgParts';

/**
 * What a context stands for: a sign, and whether it is an exercise or simulation too (Table A-2, contexts 5
 * to 8). The library knows only reality, exercise and simulation, so it gets that part.
 */
const CONTEXTS: Readonly<Record<string, { sign: '3' | '4'; library: string }>> = {
  '3': { sign: '3', library: '0' },
  '4': { sign: '4', library: '0' },
  '5': { sign: '3', library: '1' },
  '6': { sign: '4', library: '1' },
  '7': { sign: '3', library: '2' },
  '8': { sign: '4', library: '2' },
};
export const targetContext = (context: string) => CONTEXTS[context];

const PARTS = Object.fromEntries(
  Object.entries(targetSigns).map(([sign, { parts }]) => [
    sign,
    parts.map((p): SvgPart => {
      const look = {
        fill: p.fill ? (p.color ?? 'black') : 'none',
        ...(p.stroke ? { stroke: p.color ?? 'black', strokeWidth: String(p.stroke), strokeLinejoin: 'round' } : {}),
      };
      if ('d' in p) return { tag: 'path', attrs: { d: p.d, ...look } };
      if ('text' in p) throw new Error('A target sign has no text');
      const [cx, cy, r] = p.circle.map(String) as [string, string, string];
      return { tag: 'circle', attrs: { cx, cy, r, ...look } };
    }),
  ]),
) as Record<'3' | '4', SvgPart[]>;
/** The space both signs take, lines included. */
const BOX = { x1: 124, y1: 26, x2: 175, y2: 71 };

/** The symbol with its sign on top. */
export function withTargetSign(picture: Picture, sign: '3' | '4'): Picture {
  const { x, y, w, h } = picture.bounds;
  const [x1, y1] = [Math.min(x, BOX.x1), Math.min(y, BOX.y1)];
  return {
    ...picture,
    parts: [...picture.parts, ...PARTS[sign]],
    bounds: { x: x1, y: y1, w: Math.max(x + w, BOX.x2) - x1, h: Math.max(y + h, BOX.y2) - y1 },
  };
}
