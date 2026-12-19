// A stored symbol as SVG in the sketch's mm (plan 4, stage 4.2). `sizeMm` is the standard's basic
// symbol size L, so labels never change the scale, and the symbol's true point is at x, y.
// - Not drawable (decision 12): a grey dashed box with the code, the official name and "Symbol not
//   available". It is made to look like nothing in APP-6.
// - Not allowed by the standard: drawn as stored, with an orange dashed outline and a "!" mark.
import { createElement, memo, useContext } from 'react';
import { t } from '../i18n/t';
import type { SketchObject } from '../model/schema';
import { UNITS_PER_L, type SymbolDrawing } from '../symbols/engine';
import type { SvgPart } from '../symbols/svgParts';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import type { SymbolIssue } from '../symbols/validate';
import type { Box } from './geometry';
import { ExportMode } from './exportMode';
import { measureText } from './measure';
import { PT_TO_MM, wrapWords } from './render';

type SymbolObject = Extract<SketchObject, { kind: 'symbol' }>;

const FONT = '"Arimo", sans-serif';

export function SvgParts({ parts }: { parts: readonly SvgPart[] }) {
  return parts.map((p, i) =>
    p.tag === 'g' ? (
      <g key={i} {...p.attrs}>
        <SvgParts parts={p.children} />
      </g>
    ) : p.tag === 'text' ? (
      <text key={i} {...p.attrs} fontFamily={FONT} style={{ whiteSpace: 'pre' }}>
        {p.text}
      </text>
    ) : (
      createElement(p.tag, { key: i, ...p.attrs })
    ),
  );
}

// The placeholder box, in drawing units, centred on the symbol's point.
export const BOX = { w: 190, h: 120 };
const NAME_SIZE = 15;
const NAME_LINES = 3;

/** The name in at most three lines; the rest is cut off with "…". */
function nameLines(name: string): string[] {
  const width = (s: string) =>
    measureText(s, { family: 'Arimo', sizePt: NAME_SIZE / PT_TO_MM, bold: false, italic: false });
  const fit = (s: string) => {
    if (width(s) <= BOX.w - 14) return s;
    let cut = s;
    while (cut && width(`${cut}…`) > BOX.w - 14) cut = cut.slice(0, -1);
    return `${cut}…`;
  };
  const lines = wrapWords(name, BOX.w - 14, width);
  if (lines.length <= NAME_LINES) return lines.map(fit);
  return [...lines.slice(0, NAME_LINES - 1), `${lines[NAME_LINES - 1]}…`].map(fit);
}

/** The grey box for what cannot be drawn, in drawing units, centred on 0, 0. */
export function Placeholder({ code, name, note }: { code: string; name: string; note: string }) {
  const lines = nameLines(name);
  return (
    <>
      <rect
        x={-BOX.w / 2}
        y={-BOX.h / 2}
        width={BOX.w}
        height={BOX.h}
        fill="#F3F4F6"
        stroke="#6B7280"
        strokeWidth={2.5}
        strokeDasharray="9,6"
      />
      <g fontFamily={FONT} textAnchor="middle" fill="#374151">
        <text y={-36} fontSize={20} fontWeight={700}>
          {code}
        </text>
        {lines.map((line, i) => (
          <text key={i} y={-14 + i * 18 + (NAME_LINES - lines.length) * 9} fontSize={NAME_SIZE}>
            {line}
          </text>
        ))}
        <text y={49} fontSize={14} fontStyle="italic">
          {note}
        </text>
      </g>
    </>
  );
}

/**
 * A drawing in drawing units with the symbol's point at 0, 0. Also for previews outside a sketch.
 * Memoised: the engine gives equal symbols the same drawing, so a resize does not build the parts again.
 */
export const SymbolGraphic = memo(function SymbolGraphic({ drawing }: { drawing: SymbolDrawing }) {
  if (drawing.state === 'placeholder') {
    return (
      <Placeholder
        code={drawing.code}
        name={drawing.name ?? t('symbol.placeholder.noName')}
        note={t('symbol.placeholder.label')}
      />
    );
  }
  return (
    <g transform={`translate(${-drawing.anchor.x} ${-drawing.anchor.y})`}>
      <SvgParts parts={drawing.parts} />
    </g>
  );
});

/** Everything drawn, in drawing units around the symbol's point. */
export function drawingBounds(drawing: SymbolDrawing) {
  if (drawing.state === 'placeholder') return { x: -BOX.w / 2, y: -BOX.h / 2, ...BOX };
  const { bounds: b, anchor } = drawing;
  return { x: b.x - anchor.x, y: b.y - anchor.y, w: b.w, h: b.h };
}

/** The angle a symbol is drawn at: turned only where the standard allows it (decision 31). */
export const turnOf = (o: { rotation?: number | undefined }, drawing: SymbolDrawing): number =>
  drawing.issues.some((i) => i.field === 'rotation') ? 0 : (o.rotation ?? 0);

/** The mark on something that the standard does not allow, around its box in drawing units. */
export function InvalidMark({ bounds: b, issues }: { bounds: Box; issues: readonly SymbolIssue[] }) {
  const x = b.x - 8;
  const y = b.y - 8;
  return (
    <g data-testid="symbol-invalid">
      <title>{issues.map((i) => t(i.message, i.params)).join('\n')}</title>
      <rect
        x={x}
        y={y}
        width={b.w + 16}
        height={b.h + 16}
        fill="none"
        stroke="#D97706"
        strokeWidth={4}
        strokeDasharray="4,6"
      />
      <circle cx={x} cy={y} r={14} fill="#D97706" />
      <text
        x={x}
        y={y + 8}
        fontFamily={FONT}
        fontSize={23}
        fontWeight={700}
        textAnchor="middle"
        fill="#FFFFFF"
      >
        !
      </text>
    </g>
  );
}

export const SymbolShape = memo(function SymbolShape({ o }: { o: SymbolObject }) {
  const symbols = useSymbolEngine();
  const exporting = useContext(ExportMode);
  const common = {
    'data-object-id': o.id,
    'data-shape': 'symbol',
    transform: `translate(${o.x} ${o.y}) scale(${o.sizeMm / UNITS_PER_L})`,
  };
  if (symbols.status === 'loading') return <g {...common} data-symbol-state="loading" />;
  if (symbols.status === 'failed') {
    return (
      <g {...common} data-symbol-state="failed">
        <Placeholder
          code={`${o.sidc.symbolSet} ${o.sidc.entity}`}
          name={t('symbol.placeholder.loadFailed')}
          note={t('symbol.placeholder.label')}
        />
      </g>
    );
  }
  const drawing = symbols.engine.drawing(o);
  const turn = turnOf(o, drawing);
  return (
    <g {...common} data-symbol-state={drawing.state}>
      <g transform={turn ? `rotate(${turn})` : undefined}>
        <SymbolGraphic drawing={drawing} />
      </g>
      {drawing.issues.length > 0 && !exporting && <InvalidMark bounds={drawingBounds(drawing)} issues={drawing.issues} />}
    </g>
  );
});
