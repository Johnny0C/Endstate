// Rename a project from the start screen (stage 7.3), or a template (stage 7.5). The workspace
// renames the project in its title field.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { StringKey } from '../i18n/en';
import { t } from '../i18n/t';

/** The dialog's heading, field label and the message for an empty name. */
export interface RenameTexts {
  title: StringKey;
  label: StringKey;
  empty: StringKey;
}
const PROJECT_TEXTS: RenameTexts = { title: 'rename.title', label: 'rename.label', empty: 'rename.empty' };

interface Props {
  /** The current title while renaming; undefined when closed. */
  title: string | undefined;
  /** Stores the new title: resolves to an error to show, or undefined when it worked. */
  onRename: (title: string) => Promise<string | undefined>;
  onCancel: () => void;
  /** Left out: the texts for a project. */
  texts?: RenameTexts;
}

export function RenameDialog({ title, onRename, onCancel, texts = PROJECT_TEXTS }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = title !== undefined;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="rename-title" onClose={onCancel}>
      {open && <RenameForm title={title} onRename={onRename} onCancel={onCancel} texts={texts} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function RenameForm({ title, onRename, onCancel, texts = PROJECT_TEXTS }: Props & { title: string }) {
  const [value, setValue] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.select(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = value.trim();
    if (!next) {
      setError(t(texts.empty));
      input.current?.focus();
      return;
    }
    if (next === title) {
      onCancel();
      return;
    }
    setBusy(true);
    setError(undefined);
    const problem = await onRename(next);
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="rename-form">
      <div className="dialog__header">
        <h2 id="rename-title" className="dialog__title">
          {t(texts.title)}
        </h2>
      </div>
      <div className="dialog__body">
        <label className="field">
          <span className="field__label">{t(texts.label)}</span>
          <input
            ref={input}
            className="input"
            autoFocus
            value={value}
            data-testid="rename-input"
            aria-invalid={error ? true : undefined}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn" onClick={onCancel}>
          {t('rename.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy} data-testid="rename-submit">
          {t('rename.submit')}
        </button>
      </div>
    </form>
  );
}
