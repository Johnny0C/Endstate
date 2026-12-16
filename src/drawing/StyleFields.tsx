// The style fields of the Properties panel (plan 3, stage 3.4; master prompt §6.3–6.6): line or
// border, fill, arrowheads, text and text background. It shows a StyleSummary and reports changes as
// StylePatches; it does not know whether they go to the selection or to the style for new objects.
// Dragging in the colour picker or on a transparency slider reports live changes (`live`), and
// `onEnd` when the drag is over, so the whole drag is one undo step.
import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import type {
  Common,
  PaintPatch,
  PaintSummary,
  StrokePatch,
  StrokeSummary,
  StylePatch,
  StyleSummary,
} from '../canvas/styling';
import { MAX_BEND } from '../canvas/arc';
import { t } from '../i18n/t';
import { CUSTOM_MAX_MM } from '../model/paper';
import { CommitField } from '../shell/CommitField';
import { COLOR_PRESETS, FONT_FAMILIES, type ArrowKind, type Dash, type FontFamily } from './presets';

const ARROWS: readonly (readonly [ArrowKind, string])[] = [
  ['none', t('style.arrow.none')],
  ['open', t('style.arrow.open')],
  ['filled', t('style.arrow.filled')],
];
const DASHES: readonly (readonly [Dash, string])[] = [
  ['solid', t('style.dash.solid')],
  ['dashed', t('style.dash.dashed')],
  ['dotted', t('style.dash.dotted')],
];

interface Props {
  summary: StyleSummary;
  onPatch: (patch: StylePatch, live: boolean) => void;
  onEnd: () => void;
  /** The text box's own width is set on existing text only. */
  showBoxWidth: boolean;
}

export function StyleFields({ summary, onPatch, onEnd, showBoxWidth }: Props) {
  const { stroke, fill, arrows, bend, text } = summary;
  const strokeName = t(summary.strokeIsBorder ? 'style.border' : 'style.line');
  const set = (patch: StylePatch) => onPatch(patch, false);
  return (
    <div className="style-fields" data-testid="style-fields">
      {stroke && (
        <Group title={strokeName}>
          <StrokeFields
            name={strokeName}
            value={stroke}
            onPatch={(p, live) => onPatch({ stroke: p }, live)}
            onEnd={onEnd}
            whyKept={summary.strokeIsBorder ? t('style.keepOne') : undefined}
          />
        </Group>
      )}
      {arrows && (
        <Group title={t('style.arrows')}>
          <div className="style-row">
            <Choice
              label={t('style.arrowStart')}
              value={arrows.start}
              options={ARROWS}
              onPick={(start) => set({ arrows: { start } })}
            />
            <Choice
              label={t('style.arrowEnd')}
              value={arrows.end}
              options={ARROWS}
              onPick={(end) => set({ arrows: { end } })}
            />
          </div>
        </Group>
      )}
      {bend !== undefined && (
        <NumberInput
          name={t('style.bend')}
          value={bend}
          min={-MAX_BEND}
          max={MAX_BEND}
          onCommit={(v) => set({ bend: Math.round(v) })}
        />
      )}
      {fill && (
        <Group title={t('style.fill')}>
          <PaintFields
            name={t('style.fill')}
            value={fill}
            onPatch={(p, live) => onPatch({ fill: p }, live)}
            onEnd={onEnd}
            whyKept={t('style.keepOne')}
          />
        </Group>
      )}
      {text && (
        <>
          <Group title={t('style.text')}>
            <div className="style-row">
              <Choice<FontFamily>
                label={t('style.font')}
                value={text.family}
                options={FONT_FAMILIES.map((f) => [f.family, f.label] as const)}
                onPick={(family) => set({ font: { family } })}
              />
              <NumberInput
                name={t('style.fontSize')}
                value={text.sizePt}
                min={1}
                max={500}
                onCommit={(sizePt) => set({ font: { sizePt } })}
              />
            </div>
            <div className="style-row">
              <div className="style-buttons" role="group" aria-label={t('style.format')}>
                {(['bold', 'italic', 'underline'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn style-btn style-btn--${k} ${text[k] === true ? 'style-btn--on' : ''}`}
                    aria-label={t(`style.${k}`)}
                    title={t(`style.${k}`)}
                    aria-pressed={text[k]}
                    onClick={() => set({ font: { [k]: text[k] !== true } })}
                  >
                    {t(`style.${k}.short`)}
                  </button>
                ))}
              </div>
              <div className="style-buttons" role="group" aria-label={t('style.align')}>
                {(['left', 'center', 'right'] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    className={`btn style-btn ${text.align === align ? 'style-btn--on' : ''}`}
                    aria-label={t(`style.align.${align}`)}
                    title={t(`style.align.${align}`)}
                    aria-pressed={text.align === align}
                    onClick={() => set({ font: { align } })}
                  >
                    <AlignIcon align={align} />
                  </button>
                ))}
              </div>
            </div>
            <PaintFields
              name={t('style.text')}
              value={text.color}
              onPatch={(p, live) => onPatch({ textColor: p }, live)}
              onEnd={onEnd}
            />
          </Group>
          <Group title={t('style.background')}>
            <PaintFields
              name={t('style.background')}
              value={text.boxFill}
              onPatch={(p, live) => onPatch({ boxFill: p }, live)}
              onEnd={onEnd}
            />
            {showBoxWidth && (
              <NumberInput
                name={t('style.boxWidth')}
                value={text.boxWidth === 'auto' ? undefined : text.boxWidth}
                min={5}
                max={CUSTOM_MAX_MM}
                placeholder={t('style.boxWidth.auto')}
                onCommit={(boxWidth) => set({ boxWidth })}
                onClear={() => set({ boxWidth: 'auto' })}
              />
            )}
          </Group>
          <Group title={t('style.backgroundBorder')}>
            <StrokeFields
              name={t('style.backgroundBorder')}
              value={text.boxStroke}
              onPatch={(p, live) => onPatch({ boxStroke: p }, live)}
              onEnd={onEnd}
            />
          </Group>
        </>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="style-group">
      <legend className="style-group__title">{title}</legend>
      {children}
    </fieldset>
  );
}

interface PaintProps<P, S> {
  /** What is painted ("Line", "Fill", …), used in the fields' accessible names. */
  name: string;
  value: S;
  onPatch: (patch: P, live: boolean) => void;
  onEnd: () => void;
  /** Why "None" cannot be picked; without it, "None" is left out when it is not allowed. */
  whyKept?: string | undefined;
}

/** Presets, "None" where it makes sense, the custom colour picker, and the transparency slider. */
function PaintFields({ name, value, onPatch, onEnd, whyKept }: PaintProps<PaintPatch, PaintSummary>) {
  const { color, transparency, removable } = value;
  const hex = color.startsWith('#');
  const isCustom = hex && !COLOR_PRESETS.some((p) => p.color === color);
  return (
    <>
      <div className="swatches" role="group" aria-label={t('style.color', { name })}>
        {(removable || whyKept !== undefined) && (
          <button
            type="button"
            className="swatch swatch--none"
            aria-label={t('style.swatch', { name, color: t('style.none') })}
            title={removable ? t('style.none') : whyKept}
            aria-pressed={color === 'none'}
            disabled={!removable}
            onClick={() => onPatch({ color: 'none' }, false)}
          />
        )}
        {COLOR_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            className="swatch"
            aria-label={t('style.swatch', { name, color: t(`color.${p.key}`) })}
            title={t(`color.${p.key}`)}
            aria-pressed={color === p.color}
            style={{ background: p.color }}
            onClick={() => onPatch({ color: p.color }, false)}
          />
        ))}
        <LiveInput
          type="color"
          className={`swatch swatch--custom ${isCustom ? 'swatch--on' : ''}`}
          aria-label={t('style.swatch', { name, color: t('style.custom') })}
          title={t('style.custom')}
          value={hex ? color.toLowerCase() : '#000000'}
          onLive={(v) => onPatch({ color: v.toUpperCase() }, true)}
          onEnd={onEnd}
        />
      </div>
      {color === 'mixed' && <p className="panel-note">{t('style.mixedColors')}</p>}
      {transparency !== undefined && (
        <label className="style-slider">
          <span>{t('style.transparency')}</span>
          <LiveInput
            type="range"
            min={0}
            max={100}
            step={5}
            aria-label={t('style.transparencyOf', { name })}
            value={transparency === 'mixed' ? 0 : transparency}
            onLive={(v) => onPatch({ transparency: Number(v) }, true)}
            onEnd={onEnd}
          />
          <output>{transparency === 'mixed' ? t('style.mixed') : `${transparency} %`}</output>
        </label>
      )}
    </>
  );
}

function StrokeFields(props: PaintProps<StrokePatch, StrokeSummary>) {
  const { name, value, onPatch } = props;
  return (
    <>
      <PaintFields {...props} />
      {value.widthMm !== undefined && value.dash !== undefined && (
        <div className="style-row">
          <NumberInput
            name={t('style.width')}
            label={t('style.widthOf', { name })}
            value={value.widthMm}
            min={0.05}
            max={50}
            onCommit={(widthMm) => onPatch({ widthMm }, false)}
          />
          <Choice
            name={t('style.dash')}
            label={t('style.dashOf', { name })}
            value={value.dash}
            options={DASHES}
            onPick={(dash) => onPatch({ dash }, false)}
          />
        </div>
      )}
    </>
  );
}

/** A drop-down; a mixed value shows as "Mixed", which cannot be picked. */
function Choice<T extends string>({
  label,
  name = label,
  value,
  options,
  onPick,
}: {
  /** Accessible name; `name` is the (shorter) text shown. */
  label: string;
  name?: string;
  value: Common<T>;
  options: readonly (readonly [T, string])[];
  onPick: (value: T) => void;
}) {
  return (
    <label className="props__field">
      <span>{name}</span>
      <select className="input" aria-label={label} value={value} onChange={(e) => onPick(e.target.value as T)}>
        {value === 'mixed' && (
          <option value="mixed" disabled>
            {t('style.mixed')}
          </option>
        )}
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A number within limits, with a decimal point or comma. A bad entry is refused, with a message. */
export function NumberInput({
  name,
  label = name,
  value,
  min,
  max,
  placeholder,
  onCommit,
  onClear,
}: {
  name: string;
  label?: string;
  value: Common<number> | undefined;
  min: number;
  max: number;
  placeholder?: string;
  onCommit: (v: number) => void;
  /** Called when the field is emptied; without it, emptying changes nothing. */
  onClear?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <label className="props__field">
      <span>{name}</span>
      <CommitField
        className="input"
        label={label}
        value={typeof value === 'number' ? String(Math.round(value * 100) / 100) : ''}
        placeholder={value === 'mixed' ? t('style.mixed') : placeholder}
        onCommit={(text) => {
          setError(null);
          if (text === '') {
            onClear?.();
            return;
          }
          const v = Number(text.replace(',', '.'));
          if (!Number.isFinite(v) || v < min || v > max) setError(t('style.numberError', { min, max }));
          else onCommit(Math.round(v * 100) / 100);
        }}
      />
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

/**
 * An input that reports each value while it is dragged (the `input` event) and the end of the drag
 * (the browser's own `change` event, which React does not pass on separately).
 */
export function LiveInput({
  onLive,
  onEnd,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  onLive: (value: string) => void;
  onEnd: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const live = useRef(false);
  const end = useRef(onEnd);
  useLayoutEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    const el = ref.current;
    const done = () => {
      if (!live.current) return;
      live.current = false;
      end.current();
    };
    el?.addEventListener('change', done);
    return () => {
      el?.removeEventListener('change', done);
      done();
    };
  }, []);
  return (
    <input
      ref={ref}
      {...rest}
      onChange={(e) => {
        live.current = true;
        onLive(e.target.value);
      }}
    />
  );
}

function AlignIcon({ align }: { align: 'left' | 'center' | 'right' }) {
  const x = (w: number) => (align === 'left' ? 1 : align === 'right' ? 13 - w : 7 - w / 2);
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden>
      {[12, 7, 10].map((w, i) => (
        <rect key={i} x={x(w)} y={1 + i * 4} width={w} height={1.5} fill="currentColor" />
      ))}
    </svg>
  );
}
