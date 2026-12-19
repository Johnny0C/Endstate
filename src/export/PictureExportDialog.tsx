// Export the sheet or one sketch as a picture or document (Phase 8). Stage 8.1 makes SVG; PDF, PNG
// and JPG are added to the same dialog in 8.2 and 8.3. The picture is made from the project as it is
// in the store at that moment, so it holds what is on screen.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';
import type { Project } from '../model/schema';
import { downloadBytes } from '../storage/download';
import { exportFileName, exportSvg, type ExportTarget } from './svgExport';

interface Props {
  open: boolean;
  /** The project as it is now (read when Export is pressed). */
  project: () => Project;
  /** The sketch that is open, being edited or selected: offered as "this sketch". */
  sketch: { id: string; name: string } | undefined;
  onClose: () => void;
}

export function PictureExportDialog({ open, project, sketch, onClose }: Props) {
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
      {open && <PictureExportForm project={project} sketch={sketch} onClose={onClose} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function PictureExportForm({
  project,
  sketch,
  onClose,
  download = (text, name) => downloadBytes(new TextEncoder().encode(text), name, 'image/svg+xml'),
}: Omit<Props, 'open'> & { download?: (text: string, fileName: string) => void }) {
  const id = useId();
  const blank = project().mode === 'blankCanvas';
  const [what, setWhat] = useState<'sheet' | 'sketch'>(sketch ? 'sketch' : 'sheet');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const p = project();
      const target: ExportTarget =
        what === 'sketch' && sketch ? { kind: 'sketch', sketchId: sketch.id } : { kind: 'sheet' };
      const svg = await exportSvg(p, target);
      download(svg, exportFileName(p, target, '.svg'));
      onClose();
    } catch (err) {
      setFailure(t('picture.error', { error: err instanceof Error ? err.message : String(err) }));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} data-testid="picture-form">
      <div className="dialog__header">
        <h2 id="picture-export-title" className="dialog__title">
          {t('picture.title')}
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
        </fieldset>
        <label className="field">
          <span className="field__label">{t('picture.format')}</span>
          <select className="input" value="svg" data-testid="picture-format" onChange={() => {}}>
            <option value="svg">{t('picture.format.svg')}</option>
          </select>
        </label>
        <p className="note note--small">{t('picture.note')}</p>
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn" onClick={onClose}>
          {t('export.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy} data-testid="picture-submit">
          {busy ? t('picture.busy') : t('export.submit')}
        </button>
      </div>
    </form>
  );
}
