import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/t';
import { loadCodeList } from '../symbols/codelist';
import { drawingCounts, isGraphic, type DrawingCounts } from '../symbols/validate';
import { BrandBlock, BrandLine } from './BrandBlock';
import { COMPONENT_LICENCES, FONT_LICENCES, type Licence } from './licences';
import { persistence, type Persistence } from '../storage/persist';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** What the app enforces, does not enforce (docs/phase4/validation-rules.md, docs/phase5/graphics-rules.md) and cannot do yet. */
const LIMITS = [
  {
    heading: 'about.can.heading',
    intro: 'about.can.intro',
    items: [
      'about.can.codes',
      'about.can.fields',
      'about.can.modifiers',
      'about.can.texts',
      'about.can.graphics',
      'about.can.rotation',
      'about.can.colours',
      'about.can.kept',
    ],
  },
  {
    heading: 'about.cannot.heading',
    intro: 'about.cannot.intro',
    items: [
      'about.cannot.parts',
      'about.cannot.prose',
      'about.cannot.pointFields',
      'about.cannot.texts',
      'about.cannot.modifiers',
      'about.cannot.usOnly',
      'about.cannot.undrawn',
      'about.cannot.graphicSense',
      'about.cannot.graphicOwn',
      'about.cannot.planning',
      'about.cannot.marking',
    ],
  },
  {
    heading: 'about.missing.heading',
    intro: undefined,
    items: [
      'about.missing.attach',
      'about.missing.planning',
      'about.missing.files',
      'about.missing.domains',
      'about.missing.fields',
    ],
  },
] as const;

/** About screen: purpose, what the app does and does not check, sources with the NATO acknowledgement (decision 9), printing (8) and storage (15) notes,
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
        <strong>{t('app.name')}</strong> · {__APP_COMMIT__
          ? t('app.versionCommit', { version: __APP_VERSION__, commit: __APP_COMMIT__ })
          : t('app.version', { version: __APP_VERSION__ })}
      </p>
      <p>{t('about.purpose')}</p>
      <h3>{t('about.symbols.heading')}</h3>
      <p>{t('about.symbols.body')}</p>
      {counts && (
        <>
          <p data-testid="drawing-counts">{t('about.symbols.counts', { ...counts.symbols })}</p>
          <p data-testid="graphic-counts">{t('about.graphics.counts', { ...counts.graphics })}</p>
        </>
      )}
      {LIMITS.map(({ heading, intro, items }) => (
        <section key={heading}>
          <h3>{t(heading)}</h3>
          {intro && <p>{t(intro)}</p>}
          <ul className="about-list">
            {items.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
        </section>
      ))}
      <h3>{t('about.nato.heading')}</h3>
      <p data-testid="nato-acknowledgement">{t('about.nato.body')}</p>
      <h3>{t('about.print.heading')}</h3>
      <p>{t('about.print.body')}</p>
      <h3>{t('about.export.heading')}</h3>
      <p>{t('about.export.body')}</p>
      <p>{t('about.export.marking')}</p>
      <h3>{t('about.storage.heading')}</h3>
      <p>{t('about.storage.body')}</p>
      <h3>{t('about.browsers.heading')}</h3>
      <p data-testid="about-browsers">{t('about.browsers.body')}</p>
      <KeptNote />
      <BrandLine />
    </div>
  );
}

/** Whether the browser has promised to keep this site's data (stage 7.3, plan 7 choice 9). */
function KeptNote() {
  const [kept, setKept] = useState<Persistence | undefined>();
  useEffect(() => {
    let live = true;
    void persistence().then((p) => live && setKept(p));
    return () => {
      live = false;
    };
  }, []);
  return kept ? <p data-testid="about-persistence">{t(`storage.persist.${kept}`)}</p> : null;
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
