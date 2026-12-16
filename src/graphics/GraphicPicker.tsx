// Picking the line or area to draw (plan 5, stage 5.3): a simple list with a filter, identity, status and,
// where the template has one, the echelon. Stage 5.4 replaces this with the Tactical graphics panel.
import { useLayoutEffect, useRef, useState } from 'react';
import type { NewGraphic } from '../canvas/objectOps';
import { t } from '../i18n/t';
import type { CodeList, Entity } from '../symbols/codelist';
import { graphicOf, takesEchelon } from '../symbols/graphics';
import { plainSidc } from '../symbols/sidc';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { allowedValues, isGraphic } from '../symbols/validate';

interface Props {
  graphic: NewGraphic;
  onGraphic: (graphic: NewGraphic) => void;
  /** The 'graphic' tool is on. */
  placing: boolean;
  onPlacing: (on: boolean) => void;
}

export function GraphicPicker(props: Props) {
  const symbols = useSymbolEngine();
  if (symbols.status === 'loading') return <p className="panel-note">{t('library.loading')}</p>;
  if (symbols.status === 'failed') {
    return <p className="panel-note panel-note--warn">{t('symbol.placeholder.loadFailed')}</p>;
  }
  return <Picker {...props} list={symbols.list} />;
}

/** A name with its parent's, where it needs one to be understood. */
function nameOf(list: CodeList, e: Entity): string {
  const parent = e.parent ? list.entity('25', e.parent) : undefined;
  return parent && isGraphic(parent) ? `${parent.name} › ${e.name}` : e.name;
}

function Picker({ graphic, onGraphic, placing, onPlacing, list }: Props & { list: CodeList }) {
  const [filter, setFilter] = useState('');
  const { sidc } = graphic;
  const all = list.data.symbolSets
    .find((s) => s.code === '25')
    ?.entities.filter((e) => isGraphic(e) && graphicOf(e.code))
    .map((e) => ({ code: e.code, name: nameOf(list, e) })) ?? [];
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((g) => words.every((w) => `${g.name} ${g.code}`.toLowerCase().includes(w)));
  // A list whose picked entry is filtered away would mark its first one, and a click on that one would
  // then change nothing. So nothing is marked.
  const listRef = useRef<HTMLSelectElement>(null);
  const hidden = !found.some((g) => g.code === sidc.entity);
  useLayoutEffect(() => {
    if (hidden && listRef.current) listRef.current.selectedIndex = -1;
  });

  const change = (part: Partial<NewGraphic['sidc']>) => onGraphic({ ...graphic, sidc: { ...sidc, ...part } });
  const pick = (code: string) => {
    const next = plainSidc('25', code);
    next.standardIdentity = sidc.standardIdentity;
    next.status = sidc.status;
    if (takesEchelon(code)) next.amplifier = sidc.amplifier;
    // Where the standard calls the echelon mandatory, start with one.
    if (graphicOf(code)?.needsEchelon && next.amplifier === '00') {
      next.amplifier = allowedValues(list, 'amplifier', '25', code).find((v) => v.code !== '00')?.code ?? '00';
    }
    onGraphic({ sidc: next, modifiers: {} });
  };
  const choice = (label: string, field: 'standardIdentity' | 'status' | 'amplifier') => (
    <label className="props__field">
      <span>{label}</span>
      <select
        className="input"
        aria-label={t('graphics.field', { name: label })}
        value={sidc[field]}
        onChange={(e) => change({ [field]: e.target.value })}
      >
        {allowedValues(list, field, '25', sidc.entity)
          // Lines and areas are present or planned (Table 1-5).
          .filter((v) => field !== 'status' || v.code === '0' || v.code === '1')
          .map((v) => (
            <option key={v.code} value={v.code}>
              {v.name}
            </option>
          ))}
      </select>
    </label>
  );

  return (
    <div className="props" data-testid="graphic-picker">
      <label className="props__field">
        <span>{t('graphics.filter')}</span>
        <input className="input" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      <select
        ref={listRef}
        className="input graphic-picker__list"
        aria-label={t('graphics.list')}
        size={8}
        value={sidc.entity}
        onChange={(e) => pick(e.target.value)}
      >
        {found.map((g) => (
          <option key={g.code} value={g.code}>
            {g.name}
          </option>
        ))}
      </select>
      <p className="panel-line" data-testid="graphic-picked">
        {all.find((g) => g.code === sidc.entity)?.name}
      </p>
      {choice(t('builder.identity'), 'standardIdentity')}
      {choice(t('builder.status'), 'status')}
      {takesEchelon(sidc.entity) && choice(t('builder.amplifier.echelon'), 'amplifier')}
      <button
        type="button"
        className={`btn ${placing ? 'btn--primary' : ''}`}
        aria-pressed={placing}
        onClick={() => onPlacing(!placing)}
      >
        {t(placing ? 'graphics.stop' : 'graphics.draw')}
      </button>
    </div>
  );
}
