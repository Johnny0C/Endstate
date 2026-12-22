// The Tactical graphics panel (plan 5, stage 5.4): find a line or area in the tree or by searching, fill in
// its fields, then draw it on a sketch point by point ("Draw on sketch", or a double-click on a tile).
// Picking another one keeps the fields that still apply. Its look is that of the symbol library.
import { useCallback, useState } from 'react';
import type { NewGraphic } from '../canvas/objectOps';
import { t } from '../i18n/t';
import { LibraryBrowser, type LibraryView } from '../library/LibraryBrowser';
import { DroppedNote, SymbolForm, type ConfigChange } from '../library/SymbolForm';
import { GraphicInfo } from '../library/SymbolInfo';
import type { CodeList, Entity } from '../symbols/codelist';
import type { GraphicDrawing } from '../symbols/graphicEngine';
import { samplePoints } from '../symbols/graphicSamples';
import { canBeSmooth, canBeTactical, canTextTop, graphicOf, startsSmooth } from '../symbols/graphics';
import { DEFAULT_LABEL_MM } from '../symbols/graphicUnits';
import { entryKey, type Abbreviation, type LibraryEntry } from '../symbols/search';
import { plainSidc, sidcToString } from '../symbols/sidc';
import { useGraphicEngine } from '../symbols/useGraphicEngine';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import {
  allowedValues,
  changeConfig,
  fitToEntity,
  withoutName,
  type SymbolConfig,
  type SymbolIssue,
} from '../symbols/validate';
import { Favorites, SaveFavorite } from '../library/Favorites';
import { graphicFavorites } from './favorites';
import { LabelSize, SmoothSwitch, TacticalSwitch, TextTopSwitch } from './GraphicFields';
import { GraphicPreview } from './GraphicPreview';
import { graphicName, graphicTextName } from './names';

interface Props {
  graphic: NewGraphic;
  onGraphic: (graphic: NewGraphic) => void;
  /** The search text and the open categories. */
  view: LibraryView;
  onView: (view: LibraryView) => void;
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
  return <Picker {...props} list={symbols.list} abbreviations={symbols.abbreviations} />;
}

/** The code with an echelon where the standard calls it mandatory: the first one, if there is none yet. */
function withNeededEchelon(list: CodeList, sidc: NewGraphic['sidc']): NewGraphic['sidc'] {
  if (!graphicOf(sidc.entity)?.needsEchelon || sidc.amplifier !== '00') return sidc;
  const first = allowedValues(list, 'amplifier', '25', sidc.entity).find((v) => v.code !== '00');
  return first ? { ...sidc, amplifier: first.code } : sidc;
}

const labelOf = (name: string) => t('graphics.field', { name });

function Picker({
  graphic,
  onGraphic,
  view,
  onView,
  placing,
  onPlacing,
  list,
  abbreviations,
}: Props & { list: CodeList; abbreviations: readonly Abbreviation[] }) {
  const { sidc } = graphic;
  const { standardIdentity } = sidc;
  const entity = list.entity('25', sidc.entity);
  const graphics = useGraphicEngine();
  /** Undefined until the drawings are loaded. */
  const drawingOf = (g: Pick<NewGraphic, 'sidc' | 'modifiers' | 'smooth'>): GraphicDrawing | undefined =>
    graphics.status === 'ready'
      ? graphics.engine.drawing({ ...g, points: samplePoints(g.sidc.entity) })
      : undefined;
  const [moreOpen, setMoreOpen] = useState(false);
  const [typing, setTyping] = useState<{ change: ConfigChange } | null>(null);
  // What the last change left out, until the graphic changes again.
  const [lost, setLost] = useState<{ from: NewGraphic; issues: SymbolIssue[] } | null>(null);
  // Fields with a text that was not applied start afresh when everything is cleared.
  const [formNo, setFormNo] = useState(0);

  const replace = (next: NewGraphic) => {
    onGraphic(next);
    setFormNo((n) => n + 1);
  };
  const set = (next: NewGraphic, { config, dropped }: { config: SymbolConfig; dropped: SymbolIssue[] }) => {
    const changed = { ...next, sidc: withNeededEchelon(list, config.sidc), modifiers: config.modifiers };
    setLost({ from: changed, issues: dropped });
    onGraphic(changed);
  };
  const pick = ({ entity: { code } }: LibraryEntry) => {
    if (code === sidc.entity) return;
    const unnamed = withoutName(graphic, ['T', 'T1']);
    set({ ...graphic, tactical: undefined, smooth: startsSmooth(code) }, fitToEntity(list, unnamed, '25', code));
  };
  const picture = useCallback(
    ({ entity: { code } }: LibraryEntry) => (
      <GraphicPreview
        graphic={{
          sidc: withNeededEchelon(list, { ...plainSidc('25', code), standardIdentity }),
          modifiers: {},
          smooth: startsSmooth(code),
        }}
      />
    ),
    [list, standardIdentity],
  );
  const info = (e: Entity) => (
    <GraphicInfo
      list={list}
      entity={e}
      drawing={drawingOf({ sidc: withNeededEchelon(list, plainSidc('25', e.code)), modifiers: {}, smooth: startsSmooth(e.code) })}
    />
  );

  const cleared = withNeededEchelon(list, { ...plainSidc('25', sidc.entity), standardIdentity });
  const isClear =
    sidcToString(cleared) === sidcToString(sidc) &&
    Object.keys(graphic.modifiers).length === 0 &&
    !graphic.tactical &&
    !!graphic.smooth === startsSmooth(sidc.entity);
  const drawing = drawingOf(graphic);
  const shown = typing ? typing.change(graphic) : graphic;
  return (
    <div className="props" data-testid="graphic-picker">
      <label className="props__field">
        <span>{t('builder.identity')}</span>
        <select
          className="input"
          aria-label={labelOf(t('builder.identity'))}
          value={standardIdentity}
          onChange={(e) => onGraphic({ ...graphic, sidc: { ...sidc, standardIdentity: e.target.value } })}
        >
          {allowedValues(list, 'standardIdentity', '25', sidc.entity).map((v) => (
            <option key={v.code} value={v.code}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <Favorites
        kind={graphicFavorites}
        list={list}
        picture={(g) => <GraphicPreview graphic={g} />}
        item={graphic}
        onPick={replace}
        onPlace={() => onPlacing(true)}
        open={view.favoritesOpen}
        onOpen={(favoritesOpen) => onView({ ...view, favoritesOpen })}
      />
      <LibraryBrowser
        kind="graphics"
        list={list}
        abbreviations={abbreviations}
        picture={picture}
        info={(e) => info(e.entity)}
        pickedKey={entryKey('25', sidc.entity)}
        view={view}
        onView={onView}
        onPick={pick}
        onPlace={() => onPlacing(true)}
      />
      <p className="panel-line" data-testid="graphic-picked">
        <strong>{graphicName(list, sidc.entity)}</strong>
      </p>
      <div className="symbol-tile symbol-tile--still" data-testid="graphic-preview">
        <GraphicPreview
          graphic={{ sidc: shown.sidc, modifiers: shown.modifiers, tactical: graphic.tactical, smooth: graphic.smooth, textTop: graphic.textTop }}
        />
      </div>
      {drawing?.state === 'placeholder' ? (
        <p className="panel-note panel-note--warn">{t(drawing.reason)}</p>
      ) : (
        !entity?.render.checked && <p className="panel-note">{t('library.unchecked')}</p>
      )}
      <button
        type="button"
        className={`btn ${placing ? 'tool-bar__tool--active' : ''}`}
        aria-pressed={placing}
        onClick={() => onPlacing(!placing)}
      >
        {t(placing ? 'graphics.stop' : 'graphics.draw')}
      </button>
      <SaveFavorite
        kind={graphicFavorites}
        list={list}
        item={graphic}
        onSaved={() => onView({ ...view, favoritesOpen: true })}
      />
      {lost?.from === graphic && <DroppedNote dropped={lost.issues} />}
      {entity && (
        <details className="symbol-about" data-testid="graphic-about">
          <summary>{t('graphics.about')}</summary>
          {info(entity)}
        </details>
      )}
      {canBeTactical(sidc.entity) && (
        <TacticalSwitch
          checked={graphic.tactical ?? false}
          label={labelOf(t('graphics.tactical'))}
          onChange={(tactical) => onGraphic({ ...graphic, tactical })}
        />
      )}
      {canTextTop(sidc.entity) && (
        <TextTopSwitch
          label={labelOf(t('graphics.textTop'))}
          checked={graphic.textTop ?? false}
          onChange={(textTop) => onGraphic({ ...graphic, textTop })}
        />
      )}
      {canBeSmooth(sidc.entity) && (
        <SmoothSwitch
          label={labelOf(t('graphics.smooth'))}
          checked={graphic.smooth ?? false}
          onChange={(smooth) => onGraphic({ ...graphic, smooth })}
        />
      )}
      <LabelSize
        label={labelOf(t('graphics.labelSize'))}
        value={graphic.labelMm ?? DEFAULT_LABEL_MM}
        onChange={(labelMm) => onGraphic({ ...graphic, labelMm })}
      />
      <SymbolForm
        key={`${sidc.entity}:${formNo}`}
        list={list}
        configs={[graphic]}
        undrawn={[]}
        placed={false}
        labelOf={labelOf}
        textName={graphicTextName}
        onChange={(f) => set(graphic, changeConfig(list, graphic, f(graphic)))}
        onType={(f) => setTyping(f ? { change: f } : null)}
        moreOpen={moreOpen}
        onMoreOpen={setMoreOpen}
      />
      <button
        type="button"
        className="btn btn--small"
        disabled={isClear}
        onClick={() => {
          replace({ ...graphic, sidc: cleared, modifiers: {}, tactical: undefined, smooth: startsSmooth(sidc.entity) });
        }}
      >
        {t('builder.clear')}
      </button>
    </div>
  );
}
