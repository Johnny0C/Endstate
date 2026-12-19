// Save as template (Project menu, stage 7.5): a name, what is kept and what is not, and after
// saving a confirmation that says where to find it.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';

interface Props {
  /** The suggested name while open (the project's title); undefined when closed. */
  name: string | undefined;
  /** Saves the template: resolves to an error to show, or undefined when it worked. */
  onSave: (name: string) => Promise<string | undefined>;
  onClose: () => void;
}

export function SaveTemplateDialog({ name, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = name !== undefined;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="save-template-title" onClose={onClose}>
      {open && <SaveTemplateForm name={name} onSave={onSave} onClose={onClose} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function SaveTemplateForm({ name, onSave, onClose }: Props & { name: string }) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => input.current?.select(), []);
  useEffect(() => {
    if (saved !== undefined) close.current?.focus();
  }, [saved]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = value.trim();
    if (!next) {
      setError(t('templates.rename.empty'));
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError(undefined);
    const problem = await onSave(next);
    setBusy(false);
    if (problem) setError(problem);
    else setSaved(next);
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="save-template-form">
      <div className="dialog__header">
        <h2 id="save-template-title" className="dialog__title">
          {t('saveTemplate.title')}
        </h2>
      </div>
      {saved === undefined ? (
        <>
          <div className="dialog__body">
            <label className="field">
              <span className="field__label">{t('saveTemplate.label')}</span>
              <input
                ref={input}
                className="input"
                autoFocus
                maxLength={200}
                value={value}
                data-testid="save-template-name"
                aria-invalid={error ? true : undefined}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            {error && (
              <p className="field__error" role="alert">
                {error}
              </p>
            )}
            <p className="note note--small">{t('saveTemplate.keeps')}</p>
            <p className="note note--small">{t('saveTemplate.drops')}</p>
            <p className="note note--small">{t('saveTemplate.where')}</p>
          </div>
          <div className="dialog__footer">
            <button type="button" className="btn" onClick={onClose}>
              {t('saveTemplate.cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy} data-testid="save-template-submit">
              {t('saveTemplate.submit')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="dialog__body">
            <p role="status" data-testid="save-template-done">
              {t('saveTemplate.done', { name: saved })}
            </p>
          </div>
          <div className="dialog__footer">
            <button ref={close} type="button" className="btn btn--primary" onClick={onClose}>
              {t('saveTemplate.close')}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
