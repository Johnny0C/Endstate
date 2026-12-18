// Asks the password of a protected project file on import (decision 62, stage 7.2). A wrong
// password keeps the dialog open; it cannot be told apart from a changed file.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';

interface Props {
  /** The file's name while a password is wanted; undefined when closed. */
  fileName: string | undefined;
  /** Tries the password: resolves to an error to show, or undefined when it worked. */
  onOpen: (password: string) => Promise<string | undefined>;
  onCancel: () => void;
}

export function PasswordDialog({ fileName, onOpen, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = fileName !== undefined;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="password-title" onClose={onCancel}>
      {open && <PasswordForm fileName={fileName} onOpen={onOpen} onCancel={onCancel} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function PasswordForm({ fileName, onOpen, onCancel }: Props & { fileName: string }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(undefined);
    const problem = await onOpen(password);
    setBusy(false);
    if (problem) {
      setError(problem);
      input.current?.select();
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="password-form">
      <div className="dialog__header">
        <h2 id="password-title" className="dialog__title">
          {t('import.password.title')}
        </h2>
      </div>
      <div className="dialog__body">
        <p>{t('import.password.body', { name: fileName })}</p>
        <label className="field">
          <span className="field__label">{t('import.password.label')}</span>
          <input
            ref={input}
            className="input"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            data-testid="import-password"
            aria-invalid={error ? true : undefined}
            onChange={(e) => setPassword(e.target.value)}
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
          {t('import.password.cancel')}
        </button>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={busy || !password}
          data-testid="import-password-open"
        >
          {busy ? t('import.password.busy') : t('import.password.open')}
        </button>
      </div>
    </form>
  );
}
