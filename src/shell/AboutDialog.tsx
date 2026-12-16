import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/t';
import { BrandBlock } from './BrandBlock';
import { COMPONENT_LICENCES, FONT_LICENCES, type Licence } from './licences';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** About screen: purpose, NATO acknowledgement (decision 9), printing (8) and storage (15) notes,
    and the licences of everything bundled. */
export function AboutDialog({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'about' | 'licences'>('about');

  // The native <dialog> gives a focus trap, Esc to close and a backdrop for free.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    setView('about');
    onClose();
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="about-title" onClose={close}>
      <div className="dialog__header">
        <h2 id="about-title" className="dialog__title">
          {view === 'about' ? t('about.title') : t('licences.title')}
        </h2>
      </div>
      {view === 'about' ? <About /> : <Licences />}
      <div className="dialog__footer">
        {view === 'about' ? (
          <button type="button" className="btn" onClick={() => setView('licences')}>
            {t('about.licences')}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => setView('about')}>
            {t('licences.back')}
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={close} autoFocus>
          {t('about.close')}
        </button>
      </div>
    </dialog>
  );
}

function About() {
  return (
    <div className="dialog__body">
      <BrandBlock />
      <p>
        <strong>{t('app.name')}</strong> · {t('app.version', { version: __APP_VERSION__ })}
      </p>
      <p>{t('about.purpose')}</p>
      <p>{t('about.independent')}</p>
      <h3>{t('about.nato.heading')}</h3>
      <p data-testid="nato-acknowledgement">{t('about.nato.body')}</p>
      <h3>{t('about.symbols.heading')}</h3>
      <p>{t('about.symbols.body')}</p>
      <h3>{t('about.print.heading')}</h3>
      <p>{t('about.print.body')}</p>
      <h3>{t('about.storage.heading')}</h3>
      <p>{t('about.storage.body')}</p>
    </div>
  );
}

function Licences() {
  return (
    <div className="dialog__body" data-testid="licences">
      <p>{t('licences.intro')}</p>
      <h3>{t('licences.components')}</h3>
      <LicenceList items={COMPONENT_LICENCES} />
      <h3>{t('licences.fonts')}</h3>
      <LicenceList items={FONT_LICENCES} />
      <p className="note">{t('licences.arimo')}</p>
    </div>
  );
}

function LicenceList({ items }: { items: Licence[] }) {
  return (
    <ul className="licence-list">
      {items.map((l) => (
        <li key={l.file}>
          <a href={`licences/${l.file}`} target="_blank" rel="noreferrer">
            {l.name}
          </a>{' '}
          <span>· {l.licence}</span>
        </li>
      ))}
    </ul>
  );
}
