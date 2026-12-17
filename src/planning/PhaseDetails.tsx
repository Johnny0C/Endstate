// Properties of the selected phase, and the phases of a sketch (phase 6, stage 6.1). The link between
// the two is stored once, on the sketch, and can be set from both sides.
import { COLOR_PRESETS } from '../drawing/presets';
import { t } from '../i18n/t';
import type { Phase, Project, Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { linkSketch, patchPhase, type PhasePatch } from './ops';
import { PeriodFields } from './PeriodFields';

export function PhaseDetails({ project, store, phase }: { project: Project; store: ProjectStore; phase: Phase }) {
  const patch = (change: PhasePatch) => store.commit(patchPhase(phase.id, change));
  return (
    <div className="props" data-testid="phase-details">
      <label className="props__field">
        <span>{t('phases.name')}</span>
        <CommitField
          className="input"
          label={t('phases.name')}
          value={phase.name}
          allowEmpty={false}
          onCommit={(name) => patch({ name })}
        />
      </label>
      <label className="props__field">
        <span>{t('phases.description')}</span>
        <CommitField
          className="input plan-text"
          label={t('phases.description')}
          value={phase.description ?? ''}
          multiline
          onCommit={(description) => patch({ description })}
        />
      </label>
      <PeriodFields value={{ start: phase.start, end: phase.end }} onCommit={patch} />
      <div className="props__field">
        <span>{t('phases.color')}</span>
        <div className="swatches" role="group" aria-label={t('phases.color')} title={t('phases.colorHint')}>
          <button
            type="button"
            className="swatch swatch--none"
            aria-label={t('phases.swatch', { color: t('style.none') })}
            title={t('style.none')}
            aria-pressed={phase.color === undefined}
            onClick={() => patch({ color: undefined })}
          />
          {COLOR_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              className="swatch"
              aria-label={t('phases.swatch', { color: t(`color.${p.key}`) })}
              title={t(`color.${p.key}`)}
              aria-pressed={phase.color === p.color}
              style={{ background: p.color }}
              onClick={() => patch({ color: p.color })}
            />
          ))}
        </div>
      </div>
      <Links
        title={t('phases.sketches')}
        empty={t('panel.sketches.empty')}
        items={project.sketches.map((s) => ({ id: s.id, name: s.name, on: s.phaseIds.includes(phase.id) }))}
        onLink={(sketchId, on) => store.commit(linkSketch(sketchId, phase.id, on))}
      />
    </div>
  );
}

/** In the properties of a sketch: the phases it belongs to. */
export function SketchPhases({ project, store, sketch }: { project: Project; store: ProjectStore; sketch: Sketch }) {
  return (
    <Links
      title={t('phases.ofSketch')}
      empty={t('phases.empty')}
      items={project.phases.map((p) => ({ id: p.id, name: p.name, on: sketch.phaseIds.includes(p.id) }))}
      onLink={(phaseId, on) => store.commit(linkSketch(sketch.id, phaseId, on))}
    />
  );
}

function Links({
  title,
  empty,
  items,
  onLink,
}: {
  title: string;
  empty: string;
  items: readonly { id: string; name: string; on: boolean }[];
  onLink: (id: string, on: boolean) => void;
}) {
  return (
    <div className="props__field" role="group" aria-label={title}>
      <span>{title}</span>
      {items.length === 0 && <p className="panel-note">{empty}</p>}
      {items.map((x) => (
        <label key={x.id} className="props__check plan-link">
          <input type="checkbox" checked={x.on} onChange={(e) => onLink(x.id, e.target.checked)} />
          <span>{x.name || t('panel.sketches.unnamed')}</span>
        </label>
      ))}
    </div>
  );
}
