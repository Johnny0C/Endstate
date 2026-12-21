import { Fragment, useEffect, useRef, useState } from 'react';
import type { StringKey } from '../i18n/en';
import { t } from '../i18n/t';
import { loadCodeList } from '../symbols/codelist';
import { drawingCounts, isGraphic, type DrawingCounts } from '../symbols/validate';
import { BrandBlock } from './BrandBlock';
import { COMPONENT_LICENCES, FONT_LICENCES, type Licence } from './licences';

interface Props {
  open: boolean;
  onClose: () => void;
}

type AboutKey = Extract<StringKey, `about.${string}`>;

const FEATURES: readonly AboutKey[] = [
  'about.features.symbols',
  'about.features.sheets',
  'about.features.export',
  'about.features.offline',
];
const GOOD_TO_KNOW: readonly AboutKey[] = ['about.good.data', 'about.good.symbols'];
/** The limits below the counts, by heading. */
const LIMITS: readonly { heading: AboutKey; items: readonly AboutKey[] }[] = [
  {
    heading: 'about.yourself',
    items: [
      'about.yourself.parts',
      'about.yourself.prose',
      'about.yourself.modifiers',
      'about.yourself.usOnly',
      'about.yourself.undrawn',
      'about.yourself.pointFields',
      'about.yourself.texts',
      'about.yourself.sense',
      'about.yourself.own',
      'about.yourself.timing',
      'about.yourself.phaseLines',
      'about.yourself.marking',
    ],
  },
  {
    heading: 'about.exports',
    items: ['about.exports.hidden', 'about.exports.pixels', 'about.exports.browsers'],
  },
  {
    heading: 'about.missing',
    items: [
      'about.missing.domains',
      'about.missing.attach',
      'about.missing.timeline',
      'about.missing.together',
    ],
  },
];

/** About screen: what the app is, its limits (folded), and its sources with the NATO acknowledgement
    (decision 9). The licences of everything bundled are behind the button. */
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
      {/* Only when open: it loads the code list for the counts. */}
      {open && (view === 'about' ? <About /> : <Licences />)}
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
  const [counts, setCounts] = useState<{ symbols: DrawingCounts; graphics: DrawingCounts }>();
  useEffect(() => {
    let shown = true;
    loadCodeList().then(
      (list) =>
        shown && setCounts({ symbols: drawingCounts(list), graphics: drawingCounts(list, isGraphic) }),
      // The rest of the text does not need the counts.
      (e: unknown) => console.error('The symbol counts did not load:', e),
    );
    return () => {
      shown = false;
    };
  }, []);
  return (
    <div className="dialog__body">
      <BrandBlock />
      <p>
        {__APP_COMMIT__
          ? t('app.versionCommit', { version: __APP_VERSION__, commit: __APP_COMMIT__ })
          : t('app.version', { version: __APP_VERSION__ })}
      </p>
      <p>{t('about.purpose')}</p>
      <h3>{t('about.features')}</h3>
      <List items={FEATURES} />
      <h3>{t('about.good')}</h3>
      <List items={GOOD_TO_KNOW} />
      <details className="about-limits" data-testid="about-limits">
        <summary>{t('about.limits')}</summary>
        {counts && (
          <>
            <h4>{t('about.checked')}</h4>
            <ul className="about-list">
              <li data-testid="drawing-counts">
                {t(counts.symbols.missing === 1 ? 'about.checked.symbolsOne' : 'about.checked.symbols', counts.symbols)}
              </li>
              <li data-testid="graphic-counts">
                {t(counts.graphics.missing === 1 ? 'about.checked.graphicsOne' : 'about.checked.graphics', counts.graphics)}
              </li>
            </ul>
          </>
        )}
        {LIMITS.map(({ heading, items }) => (
          <Fragment key={heading}>
            <h4>{t(heading)}</h4>
            <List items={items} />
          </Fragment>
        ))}
      </details>
      <h3>{t('about.sources')}</h3>
      <ul className="about-list">
        <li data-testid="nato-acknowledgement">{t('about.sources.nato')}</li>
        <li>{t('about.sources.milsymbol')}</li>
        <li>{t('about.sources.milsymts')}</li>
      </ul>
    </div>
  );
}

function List({ items }: { items: readonly AboutKey[] }) {
  return (
    <ul className="about-list">
      {items.map((key) => (
        <li key={key}>
          {/* Every second part stood between ** and **. */}
          {t(key)
            .split('**')
            .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
        </li>
      ))}
    </ul>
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
