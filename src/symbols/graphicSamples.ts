// Example points for every kind of graphic, shaped as in the standard's templates. For pictures without a
// sketch: tests and the comparison with the standard now, previews in the library later. On a page of 100 x 70.
import type { Pt } from './graphicGeometry';
import { graphicOf } from './graphics';

const AREA = [
  [15, 20],
  [50, 10],
  [88, 18],
  [92, 50],
  [60, 62],
  [18, 55],
];

const SAMPLES: Readonly<Record<string, readonly (readonly number[])[]>> = {
  area: AREA,
  areaUpTo6: AREA,
  arrow: [
    [92, 35],
    [8, 35],
  ],
  arrowFromLine: [
    [85, 35],
    [20, 10],
    [20, 60],
  ],
  arrowLine: [
    [92, 20],
    [50, 45],
    [8, 40],
  ],
  axis: [
    [94, 25],
    [50, 40],
    [6, 40],
    [80, 43],
  ],
  barWithRear: [
    [70, 10],
    [70, 60],
    [15, 35],
  ],
  bearing: [
    [10, 60],
    [85, 12],
  ],
  circle: [
    [50, 35],
    [78, 35],
  ],
  circleAndArrow: [
    [20, 22],
    [31, 22],
    [64, 30],
    [88, 62],
  ],
  circleTask: [
    [50, 35],
    [26, 28],
  ],
  contain: [
    [65, 8],
    [65, 62],
  ],
  corners: [
    [10, 20],
    [90, 20],
  ],
  corridor: [
    [8, 52],
    [48, 36],
    [92, 50],
    [90, 62],
  ],
  coverArrows: [
    [6, 42],
    [40, 30],
    [60, 30],
    [94, 42],
  ],
  decoy: [
    [50, 12],
    [10, 42],
    [90, 42],
  ],
  demonstration: [
    [10, 55],
    [70, 55],
    [70, 15],
    [10, 15],
  ],
  disrupt: [
    [30, 60],
    [30, 10],
    [92, 10],
  ],
  ellipse: [
    [50, 35],
    [85, 25],
    [55, 53],
  ],
  envelopment: [
    [8, 45],
    [55, 45],
    [88, 45],
    [70, 25],
  ],
  escort: [
    [50, 22],
    [10, 40],
    [90, 40],
  ],
  flightPath: [
    [10, 55],
    [50, 15],
    [90, 50],
  ],
  ford: [
    [10, 50],
    [90, 50],
    [50, 25],
  ],
  gap: [
    [38, 15],
    [38, 52],
    [62, 15],
    [62, 52],
  ],
  hook: [
    [10, 55],
    [70, 55],
    [70, 15],
  ],
  lane: [
    [10, 35],
    [90, 35],
    [50, 50],
  ],
  line: [
    [8, 45],
    [35, 22],
    [65, 45],
    [92, 25],
  ],
  opening: [
    [85, 12],
    [85, 58],
    [20, 35],
  ],
  pursuit: [
    [10, 20],
    [60, 20],
    [60, 55],
  ],
  radarSearch: [
    [50, 65],
    [50, 10],
    [30, 35],
  ],
  rangeCircles: [
    [50, 33],
    [60, 33],
    [72, 33],
    [84, 33],
  ],
  rangeSectors: [
    [50, 68],
    [50, 2],
    [35, 56],
    [59, 51],
    [24, 47],
    [66, 38],
    [27, 29],
    [71, 28],
    [21, 19],
    [80, 19],
  ],
  rectangle: [
    [10, 35],
    [90, 35],
    [50, 60],
  ],
  relief: [
    [10, 15],
    [70, 15],
    [70, 55],
    [10, 55],
  ],
  safeDistance: [
    [50, 35],
    [65, 35],
    [80, 35],
  ],
  sidestep: [
    [8, 20],
    [50, 35],
    [92, 50],
  ],
  span: [
    [10, 40],
    [90, 30],
  ],
  supportByFire: [
    [25, 55],
    [75, 55],
    [18, 12],
    [82, 12],
  ],
  tripWire: [
    [40, 35],
    [75, 35],
  ],
  turn: [
    [85, 60],
    [15, 12],
    [70, 22],
  ],
  turnedRectangle: [
    [50, 35],
    [85, 25],
    [55, 52],
  ],
  twoAreas: [
    [32, 22],
    [64, 24],
    [60, 48],
    [36, 46],
    [12, 8],
    [88, 10],
    [84, 62],
    [16, 60],
  ],
  twoArrowsFromPoint: [
    [12, 35],
    [88, 8],
    [88, 62],
  ],
};

/** With a steep piece, where the names of a boundary stand level (decision 56). */
const BOUNDARY = [
  [29, 62],
  [26, 8],
  [75, 12],
  [78, 62],
];

/** Two narrow lanes that cross, as in the template. */
const CROSSED_LANES = [
  [74, 3],
  [26, 67],
  [45.5, 31.6],
];
const BY_CODE: Readonly<Record<string, readonly (readonly number[])[]>> = {
  '110100': BOUNDARY,
  '271204': CROSSED_LANES,
};

/** Example points of a graphic; empty for a code that is no line or area. */
export const samplePoints = (entity: string): Pt[] =>
  (BY_CODE[entity] ?? SAMPLES[graphicOf(entity)?.rule ?? ''] ?? []).map(([x, y]) => ({
    x: x as number,
    y: y as number,
  }));
