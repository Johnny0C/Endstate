// Which icons get another size or place, and by how much (decision 36).
// Boxes are in drawing units: the octagon is 100 wide and centred on 100, 100.

/** From here on, the owner's verdict decides whether the shape is right (the page flags these). */
const FLAG = 0.25;
const SIZE = 0.15;
const SHIFT = 0.1;
/** Width to height may differ this much from the standard; beyond it, see fitOf. */
const PROPORTIONS = 1.25;
/** The octagon's main sector is 40 high (80 to 120); lines may touch its edges. */
const MAIN = [78, 122];

const round = (x, digits) => Number(x.toFixed(digits));

/** Whether our icon is much taller or wider than the standard's, at the same size. */
export function otherProportions({ standard, ours }) {
  if (!standard || !ours) return false;
  const ratio = standard.w / standard.h / (ours.w / ours.h);
  return Math.max(ratio, 1 / ratio) > PROPORTIONS;
}

/** The correction for a library icon from its score, or undefined when it needs none or may have none. */
export function fitOf({ method, difference, size, shift, standard, ours }, verdict) {
  if (method !== 'octagon' || !standard || verdict === 'different' || verdict === 'unsure') return undefined;
  if (verdict !== 'same' && difference >= FLAG) return undefined;
  if (Math.abs(size - 1) <= SIZE && shift <= SHIFT) return undefined;
  // Both at the same length of the longest side. With other proportions the short side would then stick
  // out: an icon that must grow only grows until it fills the standard's box in one direction.
  let scale = 1 / size;
  if (scale > 1 && otherProportions({ standard, ours })) {
    scale = Math.min(standard.w / ours.w, standard.h / ours.h);
    if (scale <= 1 + SIZE) return undefined;
  }
  const place = (at, length) => standard[at] + standard[length] / 2 - 100 - (ours[at] + ours[length] / 2 - 100) * scale;
  const main = standard.y >= MAIN[0] && standard.y + standard.h <= MAIN[1];
  return {
    scale: round(scale, 3),
    dx: round(place('x', 'w'), 1) + 0,
    dy: round(place('y', 'h'), 1) + 0,
    ...(main ? { main } : {}),
  };
}

/** A part without its colours, to recognise the frame: civilian symbols have another fill. */
export function shapeOf(part) {
  const shape = (p) => ({ tag: p.tag, text: p.text, d: p.attrs.d, r: p.attrs.r, children: p.children?.map(shape) });
  return JSON.stringify(shape(part));
}

/**
 * Whether an icon has lines that follow the frame, and so differs between the frames. One factor
 * cannot correct those. `draw(standardIdentity, empty)` gives the library's picture, or its empty frame.
 */
export function frameDependent(draw) {
  const shapes = (si, empty) => draw(si, empty).parts.map(shapeOf);
  const icon = (si) => {
    const frame = shapes(si, true);
    return shapes(si, false)
      .filter((p) => !frame.includes(p))
      .join();
  };
  return new Set(['0', '3', '4', '6'].map(icon)).size > 1;
}

/** The data file, one icon per line. */
export function serialiseFits(library, fits) {
  const about =
    "Land icons that milsymbol draws with the right shape but at another size or place than APP-6(E) Ver 1 (decision 36). " +
    'Measured by npm run compare -- --build; do not edit by hand. Scaled around 100, 100 (the middle of the octagon, L = 100), then moved by dx, dy. ' +
    'main: the icon stays in the main sector, so it keeps its size next to modifiers.';
  const lines = Object.entries(fits)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, fit]) => `  ${JSON.stringify(key)}: ${JSON.stringify(fit)}`);
  return `{\n "about": ${JSON.stringify(about)},\n "library": ${JSON.stringify(library)},\n "fits": {\n${lines.join(',\n')}\n }\n}\n`;
}
