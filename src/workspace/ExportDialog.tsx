// Export project file (stages 7.1 and 7.2): the file as it is, or protected with a password
// (decision 62). The password is asked twice and never stored; forgetting it loses the file.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '../storage/crypto';

interface Props {
  open: boolean;
  /** Makes and downloads the file; a password protects it. Throws to show a failure. */
  onExport: (password?: string) => Promise<void>;
  onCancel: () => void;
}

export function ExportDialog({ open, onExport, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="export-title" onClose={onCancel}>
      {/* Mounted only while open, so no password stays in memory after closing. */}
      {open && <ExportForm onExport={onExport} onCancel={onCancel} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function ExportForm({ onExport, onCancel }: Omit<Props, 'open'>) {
  const id = useId();
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLInputElement>(null);

  const short = protect && passwordProblem(password) === 'short';
  const mismatch = protect && !short && password !== repeat;
  const showShort = short && (tried || password.length > 0);
  const showMismatch = mismatch && tried;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (short || mismatch) {
      (short ? passwordRef : repeatRef).current?.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await onExport(protect ? password : undefined);
    } catch (err) {
      setFailure(t('menu.project.exportError', { error: err instanceof Error ? err.message : String(err) }));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="export-form">
      <div className="dialog__header">
        <h2 id="export-title" className="dialog__title">
          {t('export.title')}
        </h2>
      </div>
      <div className="dialog__body export-form">
        <label className="check">
          <input
            type="checkbox"
            checked={protect}
            data-testid="export-protect"
            onChange={(e) => {
              setProtect(e.target.checked);
              setTried(false);
              if (e.target.checked) setTimeout(() => passwordRef.current?.focus());
            }}
          />
          <span>{t('export.protect')}</span>
        </label>
        {protect && (
          <>
            <label className="field">
              <span className="field__label">{t('export.password')}</span>
              <input
                ref={passwordRef}
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                data-testid="export-password"
                aria-invalid={showShort ? true : undefined}
                aria-describedby={showShort ? `${id}-short` : undefined}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {showShort && (
              <p id={`${id}-short`} className="field__error" role="alert">
                {t('export.short', { n: MIN_PASSWORD_LENGTH })}
              </p>
            )}
            <label className="field">
              <span className="field__label">{t('export.repeat')}</span>
              <input
                ref={repeatRef}
                className="input"
                type="password"
                autoComplete="new-password"
                value={repeat}
                data-testid="export-repeat"
                aria-invalid={showMismatch ? true : undefined}
                aria-describedby={showMismatch ? `${id}-mismatch` : undefined}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
            {showMismatch && (
              <p id={`${id}-mismatch`} className="field__error" role="alert">
                {t('export.mismatch')}
              </p>
            )}
            <p className="alert alert--warning">{t('export.warning')}</p>
          </>
        )}
        <p className="note note--small">{protect ? t('export.protectNote') : t('export.plainNote')}</p>
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn" onClick={onCancel}>
          {t('export.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy} data-testid="export-submit">
          {busy ? t('export.busy') : t('export.submit')}
        </button>
      </div>
    </form>
  );
}
