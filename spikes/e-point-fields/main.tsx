// Demo, not app code: the text fields of the Command and Control Points (APP-6(E) Ver 1, Table 8-4),
// as the app draws them today and with the proposed extra fields. It uses the app's own code list,
// rules, engine and drawing component; only FIELDS and addFields() below are new.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import data from '../../data/app6e-v1/codelist.json';
import { drawingBounds, SymbolGraphic } from '../../src/canvas/SymbolShape';
import { t } from '../../src/i18n/t';
import { indexCodeList, type CodeListData } from '../../src/symbols/codelist';
import { createSymbolEngine, type SymbolDrawing } from '../../src/symbols/engine';
import { milsymbolRenderer } from '../../src/symbols/milsymbolRenderer';
import { plainSidc, sidcToString } from '../../src/symbols/sidc';
import type { SvgPart } from '../../src/symbols/svgParts';
import { maxLength, textProblem } from '../../src/symbols/validate';

declare const __PICTURES__: Record<string, string[]>;

const list = indexCodeList(data as unknown as CodeListData);
const engine = createSymbolEngine(list, [milsymbolRenderer]);

// ---- The proposal: which fields each symbol has, read from its template in Table 8-4 ----
const AROUND = ['H', 'T', 'W', 'W1'];
const BOX: Record<string, string[]> = { '130100': ['H1', ...AROUND] };
for (const c of ['130200', '130300', '130800', '130900', '131100', '131200', '131400', '131500', '131600', '132200']) {
  BOX[c] = ['T1', ...AROUND];
}
for (const c of ['131001', '131002', '131003']) BOX[c] = AROUND;
const FIELDS: Record<string, string[]> = { ...BOX, 132300: ['H'] };
for (const c of ['130500', '130700', '131300', '131800', '131900', '132000', '132100']) FIELDS[c] = ['T'];

const WHERE: Record<string, string> = {
  H1: 'Inside the box: what kind of point this is',
  T1: 'Inside the box: purpose or servicing unit',
  H: 'Above the box',
  T: 'Right, at the top',
  W: 'Left: date and time, or the start',
  W1: 'Left, under W: the end of the period',
};

const pen = new OffscreenCanvas(1, 1).getContext('2d')!;
function textPart(text: string, x: number, y: number, anchor: string, size: number, fill: string, bold = false): SvgPart {
  return {
    tag: 'text',
    text,
    attrs: { x: `${x}`, y: `${y}`, textAnchor: anchor, fontSize: `${size}`, fill, ...(bold ? { fontWeight: 'bold' } : {}) },
  };
}

/** The drawing with the fields that milsymbol leaves out, placed as in the standard's template. */
function addFields(d: SymbolDrawing, code: string, f: Record<string, string>, enemy: boolean): SymbolDrawing {
  if (d.state !== 'drawn' || !BOX[code]) return d;
  const line = d.parts.find((p) => p.tag === 'path')?.attrs.stroke ?? 'black';
  const extra: SvgPart[] = [];
  const inside = (text: string, y: number) => {
    // At most as wide as the box, like the letters the library puts there.
    pen.font = 'bold 35px Arimo, Arial';
    const size = Math.min(35, (35 * 70) / pen.measureText(text).width);
    extra.push(textPart(text, 100, y + size * 0.36, 'middle', Math.round(size * 10) / 10, line, true));
  };
  if (f.H1) inside(f.H1, -30);
  if (f.T1) inside(f.T1, 18);
  if (f.W1) extra.push(textPart(f.W1, 50, 10, 'end', 40, line));
  if (enemy) extra.push(textPart('ENY', 150, 45, 'start', 40, line));
  // "W -" when a period follows.
  const parts = d.parts.map((p) => (p.tag === 'text' && f.W1 && f.W && p.text === f.W ? { ...p, text: `${p.text} -` } : p));
  return { ...d, parts: [...parts, ...extra] };
}

const EXAMPLES: [string, string, Record<string, string>][] = [
  ['Own kind of point', '130100', { H1: 'MED', T: '7' }],
  ['Checkpoint, as in the standard', '130300', { H: 'WEAPONS', T: '3', T1: 'UN', W: '080700ZMAY2008', W1: '120700ZMAY2008' }],
  ['Start point', '131600', { T: '1', T1: '43BDE' }],
  ['Decision point', '130700', { T: '3' }],
];

function Drawing({ title, d, note, testId }: { title: string; d: SymbolDrawing; note: string; testId: string }) {
  const b = drawingBounds(d);
  // The same wide window for both, so that they can be compared.
  const left = Math.min(b.x, -330) - 20;
  const right = Math.max(b.x + b.w, 330) + 20;
  return (
    <figure data-testid={testId}>
      <figcaption>{title}</figcaption>
      <svg viewBox={`${left} -250 ${right - left} 280`} role="img" aria-label={title}>
        <SymbolGraphic drawing={d} />
      </svg>
      <p>{note}</p>
    </figure>
  );
}

function Demo() {
  const [code, setCode] = useState('130100');
  const [texts, setTexts] = useState<Record<string, string>>({ H1: 'MED', T: '7' });
  const [enemy, setEnemy] = useState(false);
  const entity = list.entity('25', code)!;
  const ids = FIELDS[code] ?? [];
  const used = Object.fromEntries(ids.filter((id) => texts[id]).map((id) => [id, texts[id] as string]));
  const problems = new Map(ids.filter((id) => used[id]).map((id) => [id, textProblem(list.textField(id)!, used[id]!)]));
  const valid = Object.fromEntries(Object.entries(used).filter(([id]) => !problems.get(id)));
  const sidc = { ...plainSidc('25', code), standardIdentity: enemy ? ('6' as const) : ('3' as const) };
  const config = { sidc, modifiers: valid };
  const today = engine.drawing(config);
  const missing = engine
    .undrawn(config)
    .filter((f) => f.startsWith('text:'))
    .map((f) => f.slice(5));
  if (enemy && BOX[code]) missing.push('N');
  const pictures = __PICTURES__[code] ?? [];
  const points = list.data.symbolSets
    .find((s) => s.code === '25')!
    .entities.filter((e) => e.code.startsWith('13') && !e.trainingOnly && e.render.engine === 'milsymbol' && e.geometry?.kind === 'point');
  return (
    <>
      <header>
        <h1>Command and Control Points: how the fields work</h1>
        <p>A demo of the proposal, not part of the app yet. Pick a point, fill in its fields and compare.</p>
      </header>
      <main>
        <section className="form">
          <label>
            Point
            <select value={code} onChange={(e) => setCode(e.target.value)}>
              {points.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </label>
          <div className="examples">
            {EXAMPLES.map(([label, c, f]) => (
              <button key={label} type="button" onClick={() => (setCode(c), setTexts(f), setEnemy(false))}>
                {label}
              </button>
            ))}
          </div>
          {ids.length === 0 && <p className="hint">The standard’s template has no fields for this point.</p>}
          {ids.map((id) => {
            const field = list.textField(id)!;
            const problem = problems.get(id);
            return (
              <label key={id}>
                <span>
                  <b>{id}</b> {BOX[code] ? WHERE[id] : field.name}
                  <small> · max. {maxLength(field)}</small>
                </span>
                <input
                  data-field={id}
                  value={texts[id] ?? ''}
                  placeholder={field.example ?? ''}
                  onChange={(e) => setTexts({ ...texts, [id]: e.target.value })}
                  aria-invalid={!!problem}
                />
                {problem && <span className="error">{t(problem.message, problem.params)} Not drawn until it is right.</span>}
              </label>
            );
          })}
          <label className="check">
            <input type="checkbox" checked={enemy} onChange={(e) => setEnemy(e.target.checked)} /> Hostile
            {BOX[code] ? ' (N: shows “ENY”)' : ''}
          </label>
          <div className="stored">
            <h2>What is stored</h2>
            <code>{sidcToString(sidc)}</code>
            <code>{JSON.stringify(valid)}</code>
            <p>Codes and texts only, never a picture. The type of point and the identity are in the number; the fields are stored beside it.</p>
          </div>
        </section>
        <section className="drawings">
          <Drawing
            testId="today"
            title="The app today"
            d={today}
            note={missing.length ? `Not drawn: ${missing.join(', ')}` : 'Every field used is drawn.'}
          />
          <Drawing testId="proposal" title="With the proposal" d={addFields(today, code, valid, enemy)} note="Every field in the template is drawn." />
          <figure>
            <figcaption>The standard: {entity.name}, template and example</figcaption>
            <div className="pictures">
              {pictures.map((p) => (
                <img key={p} src={p} alt="" />
              ))}
              {pictures.length === 0 && <p>No picture on this computer.</p>}
            </div>
            <p>Letters in a small box are places for fields. “Anchor point” is not part of the symbol.</p>
          </figure>
        </section>
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Demo />);
