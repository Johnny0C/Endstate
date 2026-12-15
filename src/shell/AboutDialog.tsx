import { useEffect, useRef } from 'react';
import { t } from '../i18n/t';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** About screen: purpose, NATO acknowledgement (decision 9), printing (8) and storage (15) notes. */
export function AboutDialog({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  // The native <dialog> gives a focus trap, Esc to close and a backdrop for free.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="about-title" onClose={onClose}>
      <div className="dialog__header">
        <h2 id="about-title" className="dialog__title">
          {t('about.title')}
        </h2>
      </div>
      <div className="dialog__body">
        <p>
          <strong>{t('app.name')}</strong> · {t('app.version', { version: __APP_VERSION__ })}
        </p>
        <p>{t('about.purpose')}</p>
        <h3>{t('about.nato.heading')}</h3>
        <p data-testid="nato-acknowledgement">{t('about.nato.body')}</p>
        <h3>{t('about.print.heading')}</h3>
        <p>{t('about.print.body')}</p>
        <h3>{t('about.storage.heading')}</h3>
        <p>{t('about.storage.body')}</p>
        <h3>{t('about.symbols.heading')}</h3>
        <p>
          {t('about.symbols.body')}{' '}
          <a href="licences/milsymbol.txt" target="_blank" rel="noreferrer">
            {t('about.symbols.licence')}
          </a>
        </p>
        <h3>{t('about.fonts.heading')}</h3>
        <p>{t('about.fonts.body')}</p>
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn btn--primary" onClick={onClose} autoFocus>
          {t('about.close')}
        </button>
      </div>
    </dialog>
  );
}
