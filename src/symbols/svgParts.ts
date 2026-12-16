// A library's SVG text turned into plain data (plan 4, choice 2). Only known shapes with known
// attributes and harmless values get through; anything else throws, and the symbol then becomes a
// placeholder rather than a drawing with a part missing. The data is rendered as React elements, so
// the user's text in labels can never become markup.

/** SVG presentation attributes under their React names. */
export type PartAttrs = Readonly<Record<string, string>>;
export type SvgPart =
  | { tag: 'path' | 'circle'; attrs: PartAttrs }
  | { tag: 'text'; attrs: PartAttrs; text: string }
  | { tag: 'g'; attrs: PartAttrs; children: SvgPart[] };

export interface ParsedSvg {
  viewBox: { x: number; y: number; w: number; h: number };
  parts: SvgPart[];
}

const N = String.raw`-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?`;
const NUMBER = new RegExp(`^${N}$`);
const COLOR =
  /^(none|black|white|#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const PATH = /^[MLHVCSQTAZ\d\s,.+e-]*$/i;
const TRANSFORM = new RegExp(`^(?:\\s*(?:translate|rotate|scale)\\(\\s*${N}(?:[\\s,]+${N})*\\s*\\))+\\s*$`);

type Rule = readonly [name: string, allowed: RegExp];
const PAINT: Readonly<Record<string, Rule>> = {
  fill: ['fill', COLOR],
  'fill-opacity': ['fillOpacity', NUMBER],
  stroke: ['stroke', COLOR],
  'stroke-width': ['strokeWidth', NUMBER],
  'stroke-dasharray': ['strokeDasharray', new RegExp(`^${N}(?:[\\s,]+${N})*$`)],
  transform: ['transform', TRANSFORM],
};
const POINTS = new RegExp(`^\\s*${N}(?:[\\s,]+${N})*\\s*$`);
const RULES: Readonly<Record<SvgPart['tag'] | 'line' | 'polyline' | 'polygon', Readonly<Record<string, Rule>>>> = {
  // These three become a path.
  line: { ...PAINT, x1: ['x1', NUMBER], y1: ['y1', NUMBER], x2: ['x2', NUMBER], y2: ['y2', NUMBER] },
  polyline: { ...PAINT, points: ['points', POINTS] },
  polygon: { ...PAINT, points: ['points', POINTS] },
  g: PAINT,
  path: { ...PAINT, d: ['d', PATH] },
  circle: { ...PAINT, cx: ['cx', NUMBER], cy: ['cy', NUMBER], r: ['r', NUMBER] },
  text: {
    ...PAINT,
    x: ['x', NUMBER],
    y: ['y', NUMBER],
    'text-anchor': ['textAnchor', /^(start|middle|end)$/],
    'font-size': ['fontSize', NUMBER],
    'font-weight': ['fontWeight', /^(normal|bold|\d{3})$/],
    'dominant-baseline': ['dominantBaseline', /^(middle|central|auto)$/],
  },
};
/** Left out on purpose: classes and ids mean nothing here, the app sets its own bundled font, and the
    shape of line ends and corners makes no difference that matters. */
const DROPPED = new Set(['class', 'font-family', 'id', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit']);

const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (whole, dec?: string, hex?: string, name?: string) =>
    name ? (ENTITIES[name] ?? whole) : String.fromCodePoint(dec ? Number(dec) : parseInt(hex as string, 16)),
  );

function readAttrs(source: string): [string, string][] {
  return [...source.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [
    m[1] as string,
    decode(m[2] as string),
  ]);
}

function checkedAttrs(tag: keyof typeof RULES, source: string): PartAttrs {
  const out: Record<string, string> = {};
  for (const [name, value] of readAttrs(source)) {
    if (DROPPED.has(name)) continue;
    const rule = Object.hasOwn(RULES[tag], name) ? RULES[tag][name] : undefined;
    if (!rule?.[1].test(value)) throw new Error(`Unexpected SVG: ${tag} ${name}="${value}"`);
    out[rule[0]] = value;
  }
  return out;
}

const isTag = (name: string): name is keyof typeof RULES => Object.hasOwn(RULES, name);

/** `line`, `polyline` and `polygon` as a path; the other shapes as they are. */
function asPath(tag: 'line' | 'polyline' | 'polygon', { x1, y1, x2, y2, points, ...paint }: PartAttrs): PartAttrs {
  const d = tag === 'line' ? `M${x1 ?? 0},${y1 ?? 0}L${x2 ?? 0},${y2 ?? 0}` : `M${points ?? ''}${tag === 'polygon' ? 'Z' : ''}`;
  return { ...paint, d };
}

/** Parses one `<svg>`. Throws on anything that is not on the allow-list. */
export function parseSvg(svg: string): ParsedSvg {
  const token = /<(\/?)([a-z][\w-]*)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/giy;
  const root: SvgPart[] = [];
  const open: { tag: string; into: SvgPart[] }[] = [];
  let viewBox: ParsedSvg['viewBox'] | undefined;
  let text: Extract<SvgPart, { tag: 'text' }> | undefined;
  while (token.lastIndex < svg.length) {
    const at = token.lastIndex;
    const m = token.exec(svg);
    if (!m) throw new Error(`Unexpected SVG at ${at}: ${svg.slice(at, at + 40)}`);
    const [, close, tag, attrs = '', selfClosed, chars] = m;
    if (chars !== undefined) {
      if (text) text.text += decode(chars);
      else if (chars.trim()) throw new Error('Unexpected text in SVG');
      continue;
    }
    if (close) {
      if (open.pop()?.tag !== tag) throw new Error(`Unexpected </${tag}> in SVG`);
      text = undefined;
      continue;
    }
    if (tag === 'svg' && !viewBox) {
      const box = readAttrs(attrs)
        .find(([name]) => name === 'viewBox')?.[1]
        .split(/[\s,]+/)
        .map(Number);
      if (box?.length !== 4 || !box.every(Number.isFinite)) throw new Error('SVG without a usable viewBox');
      const [x, y, w, h] = box as [number, number, number, number];
      viewBox = { x, y, w, h };
      open.push({ tag, into: root });
      continue;
    }
    const parent = open.at(-1);
    if (!tag || !isTag(tag) || !parent || text) throw new Error(`Unexpected <${tag}> in SVG`);
    const checked = checkedAttrs(tag, attrs);
    const part: SvgPart =
      tag === 'g'
        ? { tag, attrs: checked, children: [] }
        : tag === 'text'
          ? { tag, attrs: checked, text: '' }
          : tag === 'path' || tag === 'circle'
            ? { tag, attrs: checked }
            : { tag: 'path', attrs: asPath(tag, checked) };
    parent.into.push(part);
    if (selfClosed) continue;
    open.push({ tag, into: part.tag === 'g' ? part.children : [] });
    if (part.tag === 'text') text = part;
  }
  if (!viewBox || open.length) throw new Error('Incomplete SVG');
  return { viewBox, parts: root };
}
