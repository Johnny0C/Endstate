// New-project dialog (wireframe screen 4, plan stage 2.3): title, type, paper, orientation.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';
import { ISO_MM, ISO_SIZES_DIALOG_ORDER, pageSizeMm, type IsoSize, type Paper } from '../model/paper';
import type { ProjectMode } from '../model/schema';
import { templateFor } from './factory';
import {
  initialForm,
  paperFromForm,
  withMode,
  withOrientation,
  withPaper,
  type NewProjectForm as FormState,
} from './newProjectForm';
import { PaperPreview } from './PaperPreview';

export interface NewProjectRequest {
  title: string;
  mode: ProjectMode;
  paper: Paper;
}

interface Props {
  open: boolean;
  onCreate: (request: NewProjectRequest) => Promise<void>;
  onCancel: () => void;
}

export function NewProjectDialog({ open, onCreate, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog dialog--wide" aria-labelledby="new-project-title" onClose={onCancel}>
      {/* Mounted only while open, so every opening starts from a fresh form. */}
      {open && <NewProjectForm onCreate={onCreate} onCancel={onCancel} />}
    </dialog>
  );
}

const MODES: ProjectMode[] = ['planningSheet', 'blankCanvas'];
const [FIRST, SECOND, ...OTHER_ISO] = ISO_SIZES_DIALOG_ORDER as [IsoSize, IsoSize, ...IsoSize[]];

const isoOption = (size: IsoSize) => (
  <option key={size} value={size}>
    {t('newProject.paper.iso', { size, w: ISO_MM[size].w, h: ISO_MM[size].h })}
  </option>
);

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function NewProjectForm({ onCreate, onCancel }: Omit<Props, 'open'>) {
  const id = useId();
  const [form, setForm] = useState<FormState>(initialForm);
  const [showErrors, setShowErrors] = useState({ width: false, height: false });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const widthRef = useRef<HTMLInputElement>(null);
  const heightRef = useRef<HTMLInputElement>(null);

  const result = paperFromForm(form);
  const errors = result.ok ? {} : result.errors;
  const widthError = showErrors.width ? errors.width : undefined;
  const heightError = showErrors.height ? errors.height : undefined;
  const page = result.ok ? pageSizeMm(result.paper) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!result.ok) {
      setShowErrors({ width: true, height: true });
      (errors.width ? widthRef : heightRef).current?.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await onCreate({ title: form.title, mode: form.mode, paper: result.paper });
    } catch (err) {
      setFailure(t('home.createError', { error: err instanceof Error ? err.message : String(err) }));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <div className="dialog__header">
        <h2 id="new-project-title" className="dialog__title">
          {t('newProject.title')}
        </h2>
      </div>
      <div className="dialog__body new-project">
        <label className="field">
          <span className="field__label">{t('newProject.titleLabel')}</span>
          <input
            className="input"
            value={form.title}
            maxLength={200}
            placeholder={t('project.defaultTitle')}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            autoFocus
          />
        </label>

        <fieldset className="field">
          <legend className="field__label">{t('newProject.type')}</legend>
          <div className="choice-cards">
            {MODES.map((mode) => (
              <label key={mode} className={`choice-card${form.mode === mode ? ' choice-card--on' : ''}`}>
                <input
                  type="radio"
                  name={`${id}-mode`}
                  value={mode}
                  checked={form.mode === mode}
                  onChange={() => setForm(withMode(form, mode))}
                />
                <span className="choice-card__text">
                  <strong>{t(`project.mode.${mode}`)}</strong>
                  <span className="choice-card__desc">{t(`newProject.${mode}.desc`)}</span>
                </span>
                <span className="choice-card__thumb" aria-hidden="true">
                  <PaperPreview widthMm={297} heightMm={210} maxPx={72} template={templateFor(mode)} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="new-project__paper">
          <div className="new-project__paper-fields">
            <label className="field">
              <span className="field__label">{t('newProject.paper')}</span>
              <select
                className="input"
                value={form.paper}
                onChange={(e) => setForm(withPaper(form, e.target.value as IsoSize | 'custom'))}
              >
                {isoOption(FIRST)}
                {isoOption(SECOND)}
                <optgroup label={t('newProject.paper.otherIso')}>{OTHER_ISO.map(isoOption)}</optgroup>
                <optgroup label={t('newProject.paper.customGroup')}>
                  <option value="custom">{t('newProject.paper.custom')}</option>
                </optgroup>
              </select>
            </label>

            {form.paper !== 'custom' ? (
              <fieldset className="field">
                <legend className="field__label">{t('newProject.orientation')}</legend>
                <div className="radio-row">
                  {(['portrait', 'landscape'] as const).map((o) => (
                    <label key={o} className="radio">
                      <input
                        type="radio"
                        name={`${id}-orientation`}
                        value={o}
                        checked={form.orientation === o}
                        onChange={() => setForm(withOrientation(form, o))}
                      />
                      {t(`newProject.${o}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <fieldset className="field">
                <legend className="field__label">{t('newProject.customSize')}</legend>
                <div className="custom-size">
                  <label className="custom-size__side">
                    <span>{t('newProject.width')}</span>
                    <input
                      ref={widthRef}
                      className="input input--num"
                      inputMode="decimal"
                      value={form.widthMm}
                      aria-invalid={widthError ? true : undefined}
                      aria-describedby={widthError ? `${id}-werr` : undefined}
                      onChange={(e) => setForm({ ...form, widthMm: e.target.value })}
                      onBlur={() => setShowErrors((s) => ({ ...s, width: true }))}
                    />
                  </label>
                  <span aria-hidden="true">×</span>
                  <label className="custom-size__side">
                    <span>{t('newProject.height')}</span>
                    <input
                      ref={heightRef}
                      className="input input--num"
                      inputMode="decimal"
                      value={form.heightMm}
                      aria-invalid={heightError ? true : undefined}
                      aria-describedby={heightError ? `${id}-herr` : undefined}
                      onChange={(e) => setForm({ ...form, heightMm: e.target.value })}
                      onBlur={() => setShowErrors((s) => ({ ...s, height: true }))}
                    />
                  </label>
                  <span>mm</span>
                </div>
                {widthError && (
                  <p id={`${id}-werr`} className="field__error" role="alert">
                    {t('newProject.widthError', { message: t(widthError) })}
                  </p>
                )}
                {heightError && (
                  <p id={`${id}-herr`} className="field__error" role="alert">
                    {t('newProject.heightError', { message: t(heightError) })}
                  </p>
                )}
              </fieldset>
            )}
            <p className="note note--small">{t('newProject.printNote')}</p>
          </div>
          <div className="new-project__preview">
            {page && (
              <>
                <PaperPreview widthMm={page.w} heightMm={page.h} maxPx={140} />
                <span className="note note--small">{t('newProject.size', { w: page.w, h: page.h })}</span>
              </>
            )}
          </div>
        </div>
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn" onClick={onCancel}>
          {t('newProject.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {t('newProject.create')}
        </button>
      </div>
    </form>
  );
}
