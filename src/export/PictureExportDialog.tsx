// Export the sheet or one sketch as a picture or document (Phase 8): PDF (stage 8.2, the default, also
// the whole project as several pages), SVG (8.1), PNG and JPG (8.3, at a dpi). The picture is made
// from the project as it is in the store at that moment, so it holds what is on screen. The dialog
// shows the classification marking (changed here, it is saved with the project before the export)
// and what the export will show differently from the screen (stage 8.4). Print (stage 8.5,
// decision 68) is the same dialog: it makes the PDF and opens it in a new tab (print.ts). A sketch
// can be fitted to the project's paper (decision 69).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';
import { describePaper } from '../model/paper';
import type { Classification, Project } from '../model/schema';
import { downloadBytes } from '../storage/download';
import {
  DEFAULT_DPI,
  DEFAULT_JPG_QUALITY,
  dpiChoices,
  defaultDpi,
  JPG_QUALITIES,
  pixelSize,
  type DpiChoice,
} from './raster';
import { exportFileName, exportSvg, pageOf, type ExportTarget } from './svgExport';
import { draftChanges, draftOf } from './ClassificationDialog';
import { ClassificationFields } from './ClassificationFields';
import { classificationOf } from './marking';
import { exportWarnings, type ExportWarnings } from './warnings';
import { startPrintTab, type PrintTab } from './print';

export type PictureFormat = 'pdf' | 'svg' | 'png' | 'jpg';
type What = 'sheet' | 'sketch' | 'project';

/**
 * The pages of a choice: the whole project is the sheet, then every sketch on a page of its own;
 * with `fit`, sketch pages are fitted to the project's paper.
 */
export function targetsOf(
  project: Project,
  what: What,
  sketchId: string | undefined,
  fit = false,
): ExportTarget[] {
  const page = (id: string): ExportTarget =>
    fit ? { kind: 'sketch', sketchId: id, fit } : { kind: 'sketch', sketchId: id };
  if (what === 'sketch' && sketchId) return [page(sketchId)];
  if (what === 'project') return [{ kind: 'sheet' }, ...project.sketches.map((s) => page(s.id))];
  return [{ kind: 'sheet' }];
}

const orientationLabel = (o: 'portrait' | 'landscape') => t(`orientation.${o}`);

interface Props {
  open: boolean;
  /** The project as it is now (read when Export is pressed). */
  project: () => Project;
  /** The sketch that is open, being edited or selected: offered as "this sketch". */
  sketch: { id: string; name: string } | undefined;
  /** Stores a changed marking with the project (one undo step), before the export reads it. */
  onClassify?: ((c: Classification | undefined) => void) | undefined;
  /** "print" makes a PDF and opens it in a new tab (stage 8.5); default "export". */
  mode?: 'export' | 'print' | undefined;
  onClose: () => void;
}

export function PictureExportDialog({ open, project, sketch, onClassify, mode, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog dialog--small"
      aria-labelledby="picture-export-title"
      onClose={onClose}
    >
      {open && (
        <PictureExportForm
          project={project}
          sketch={sketch}
          onClassify={onClassify}
          mode={mode}
          onClose={onClose}
        />
      )}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function PictureExportForm({
  project,
  sketch,
  onClassify,
  mode = 'export',
  onClose,
  download = downloadBytes,
  warningsOf = exportWarnings,
  printTab = startPrintTab,
}: Omit<Props, 'open'> & {
  download?: (bytes: Uint8Array<ArrayBuffer>, fileName: string, type: string) => void;
  warningsOf?: (project: Project, targets: readonly ExportTarget[]) => Promise<ExportWarnings>;
  printTab?: () => PrintTab;
}) {
  const id = useId();
  const printing = mode === 'print';
  const blank = project().mode === 'blankCanvas';
  const [chosenFormat, setFormat] = useState<PictureFormat>('pdf');
  // Printing always goes through the PDF (decision 68).
  const format = printing ? 'pdf' : chosenFormat;
  const [fit, setFit] = useState(false);
  // Printing fell back to a download: said in the dialog, which then only closes.
  const [downloaded, setDownloaded] = useState(false);
  const [what, setWhat] = useState<What>(sketch ? 'sketch' : 'sheet');
  const [dpi, setDpi] = useState<number>(DEFAULT_DPI);
  const [quality, setQuality] = useState<number>(DEFAULT_JPG_QUALITY);
  const [busy, setBusy] = useState(false);
  const [marking, setMarking] = useState(() => draftOf(project().classification));
  // Worked out for each choice of what to export; null while that is being done.
  const [warnings, setWarnings] = useState<{ key: string; found: ExportWarnings } | null>(null);
  const warningKey = `${what}|${format}`;
  useEffect(() => {
    let live = true;
    const p = project();
    warningsOf(p, targetsOf(p, what, sketch?.id)).then(
      (found) => live && setWarnings({ key: warningKey, found }),
      () => live && setWarnings(null),
    );
    return () => {
      live = false;
    };
  }, [project, what, sketch?.id, warningKey, warningsOf]);
  const found = warnings?.key === warningKey ? warnings.found : undefined;
  const raster = format === 'png' || format === 'jpg';
  // The page of a one-page picture (PNG and JPG hold one page): what the dpi choices are for.
  const [onePage = { kind: 'sheet' } as ExportTarget] = targetsOf(project(), what, sketch?.id, fit);
  const page = pageOf(project(), onePage);
  const choices = dpiChoices(page);
  // A dpi picked for another page may not fit this one: then the default for this page.
  const chosenDpi = choices.some((c) => c.dpi === dpi && c.fits) ? dpi : defaultDpi(page);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // In the click itself, before anything is awaited: a tab opened later may be blocked.
    const tab = printing ? printTab() : undefined;
    setBusy(true);
    setFailure(null);
    try {
      const before = project().classification;
      if (onClassify && draftChanges(marking, before))
        onClassify(classificationOf(marking.level, marking.caveat));
      const p = project();
      const targets = targetsOf(p, what, sketch?.id, fit);
      const [first = { kind: 'sheet' }] = targets;
      // The file is named after the project, or after the sketch when it is that sketch alone.
      const named: ExportTarget = what === 'sketch' ? first : { kind: 'sheet' };
      if (format === 'pdf') {
        // jsPDF is loaded only now (a chunk of its own, precached).
        const { exportPdf } = await import('./pdf');
        const bytes = await exportPdf(p, targets);
        const name = exportFileName(p, named, '.pdf');
        if (tab) {
          if (tab.show(bytes, name) === 'downloaded') {
            setDownloaded(true);
            setBusy(false);
            return;
          }
        } else download(bytes, name, 'application/pdf');
      } else if (format === 'png' || format === 'jpg') {
        // Loaded only now, like the PDF code.
        const { exportRaster } = await import('./rasterExport');
        const bytes = await exportRaster(p, first, { format, dpi: chosenDpi, quality });
        download(
          bytes,
          exportFileName(p, named, `.${format}`),
          format === 'png' ? 'image/png' : 'image/jpeg',
        );
      } else {
        const svg = await exportSvg(p, first);
        download(new TextEncoder().encode(svg), exportFileName(p, named, '.svg'), 'image/svg+xml');
      }
      onClose();
    } catch (err) {
      tab?.cancel();
      setFailure(t('picture.error', { error: err instanceof Error ? err.message : String(err) }));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="picture-form">
      <div className="dialog__header">
        <h2 id="picture-export-title" className="dialog__title">
          {t(printing ? 'print.title' : 'picture.title')}
        </h2>
      </div>
      <div className="dialog__body export-form">
        <fieldset className="field picture-what">
          <legend className="field__label">{t('picture.what')}</legend>
          <label className="radio">
            <input
              type="radio"
              name={`${id}-what`}
              checked={what === 'sheet'}
              data-testid="picture-sheet"
              onChange={() => setWhat('sheet')}
            />
            <span>{t(blank ? 'picture.page' : 'picture.sheet')}</span>
          </label>
          {sketch && (
            <label className="radio">
              <input
                type="radio"
                name={`${id}-what`}
                checked={what === 'sketch'}
                data-testid="picture-sketch"
                onChange={() => setWhat('sketch')}
              />
              <span>{t('picture.sketch', { name: sketch.name })}</span>
            </label>
          )}
          {format === 'pdf' && (
            <label className="radio">
              <input
                type="radio"
                name={`${id}-what`}
                checked={what === 'project'}
                data-testid="picture-project"
                onChange={() => setWhat('project')}
              />
              <span>{t(blank ? 'picture.projectBlank' : 'picture.project')}</span>
            </label>
          )}
        </fieldset>
        {(what === 'sketch' || what === 'project') && (
          <label className="check">
            <input
              type="checkbox"
              checked={fit}
              data-testid="picture-fit"
              onChange={(e) => setFit(e.target.checked)}
            />
            <span>
              {t(what === 'sketch' ? 'picture.fit' : 'picture.fitProject', {
                paper: describePaper(project().paper, orientationLabel),
              })}
            </span>
          </label>
        )}
        {!printing && (
          <label className="field">
            <span className="field__label">{t('picture.format')}</span>
            <select
              className="input"
              value={format}
              data-testid="picture-format"
              onChange={(e) => {
                const next = e.target.value as PictureFormat;
                setFormat(next);
                // One SVG, PNG or JPG file holds one page.
                if (next !== 'pdf' && what === 'project') setWhat('sheet');
              }}
            >
              <option value="pdf">{t('picture.format.pdf')}</option>
              <option value="svg">{t('picture.format.svg')}</option>
              <option value="png">{t('picture.format.png')}</option>
              <option value="jpg">{t('picture.format.jpg')}</option>
            </select>
          </label>
        )}
        {raster && (
          <label className="field">
            <span className="field__label">{t('picture.dpi')}</span>
            <select
              className="input"
              value={chosenDpi}
              data-testid="picture-dpi"
              onChange={(e) => setDpi(Number(e.target.value))}
            >
              {choices.map((c) => (
                <option key={c.dpi} value={c.dpi} disabled={!c.fits}>
                  {dpiLabel(c, page)}
                </option>
              ))}
            </select>
          </label>
        )}
        {raster && choices.some((c) => !c.fits) && (
          <p className="note note--small" data-testid="picture-dpi-limit">
            {t('picture.dpiLimit', { max: Math.max(...choices.filter((c) => c.fits).map((c) => c.dpi)) })}
          </p>
        )}
        {format === 'jpg' && (
          <label className="field">
            <span className="field__label">{t('picture.quality')}</span>
            <select
              className="input"
              value={quality}
              data-testid="picture-quality"
              onChange={(e) => setQuality(Number(e.target.value))}
            >
              {JPG_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {t('picture.qualityOption', { quality: q })}
                </option>
              ))}
            </select>
          </label>
        )}
        {raster && <p className="note note--small">{t('picture.rasterNote')}</p>}
        <fieldset className="field picture-marking">
          <legend className="field__label">{t('marking.title')}</legend>
          <ClassificationFields value={marking} onChange={setMarking} />
        </fieldset>
        <WarningList found={found} />
        {printing ? (
          <p className="note note--small">{t('print.note')}</p>
        ) : (
          format === 'pdf' && <p className="note note--small">{t('picture.pdfNote')}</p>
        )}
        <p className="note note--small">{t('picture.note')}</p>
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
        {downloaded && (
          <p className="alert alert--warning" role="status" data-testid="print-downloaded">
            {t('print.downloaded')}
          </p>
        )}
      </div>
      <div className="dialog__footer">
        {downloaded ? (
          <button type="button" className="btn btn--primary" onClick={onClose} data-testid="print-close">
            {t('print.close')}
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose}>
              {t('export.cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy} data-testid="picture-submit">
              {busy ? t('picture.busy') : t(printing ? 'print.submit' : 'export.submit')}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

/** "300 dpi (2480 × 3508 px)", with what the choice means when it is not plain. */
function dpiLabel(c: DpiChoice, page: { w: number; h: number }): string {
  const px = pixelSize(page, c.dpi);
  const key = c.largest ? 'picture.dpiLargest' : c.fits ? 'picture.dpiOption' : 'picture.dpiTooLarge';
  return t(key, { dpi: c.dpi, w: px.w, h: px.h });
}

/** What the export shows differently from the screen, or that it is still being worked out. */
function WarningList({ found }: { found: ExportWarnings | undefined }) {
  if (!found) {
    return (
      <p className="note note--small" data-testid="picture-checking">
        {t('picture.checking')}
      </p>
    );
  }
  const lines: string[] = [];
  const many = (n: number) => (n === 1 ? 'one' : 'many');
  if (found.invalid > 0) {
    lines.push(
      t(`picture.warn.invalid.${many(found.invalid)}`, {
        n: found.invalid,
        sketches: found.invalidIn.join(', '),
      }),
    );
  }
  if (found.placeholders > 0) {
    lines.push(t(`picture.warn.placeholders.${many(found.placeholders)}`, { n: found.placeholders }));
  }
  if (found.missingTasks > 0) {
    lines.push(t(`picture.warn.tasks.${many(found.missingTasks)}`, { n: found.missingTasks }));
  }
  if (lines.length === 0) return null;
  return (
    <ul className="alert alert--warning picture-warnings" data-testid="picture-warnings">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
