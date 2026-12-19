// "Classification marking…" in the Project menu (decision 67, stage 8.4): set the level and free text
// that are printed on every exported page. Saved with the project; one undo step.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../i18n/t';
import type { Classification } from '../model/schema';
import { ClassificationFields, type MarkingDraft } from './ClassificationFields';
import { classificationOf } from './marking';

interface Props {
  /** The marking now, while open; `null` when closed. */
  current: Classification | undefined | null;
  onSave: (c: Classification | undefined) => void;
  onClose: () => void;
}

export const draftOf = (c: Classification | undefined): MarkingDraft => ({
  level: c?.level ?? '',
  caveat: c?.caveat ?? '',
});

/** Whether the draft would store something other than `c`. */
export const draftChanges = (draft: MarkingDraft, c: Classification | undefined) =>
  JSON.stringify(classificationOf(draft.level, draft.caveat) ?? null) !== JSON.stringify(c ?? null);

export function ClassificationDialog({ current, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = current !== null;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="marking-title" onClose={onClose}>
      {current !== null && <ClassificationForm current={current} onSave={onSave} onClose={onClose} />}
    </dialog>
  );
}

/** The form inside the dialog. Exported for component tests (jsdom has no modal dialogs). */
export function ClassificationForm({
  current,
  onSave,
  onClose,
}: Omit<Props, 'current'> & { current: Classification | undefined }) {
  const [draft, setDraft] = useState(() => draftOf(current));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draftChanges(draft, current)) onSave(classificationOf(draft.level, draft.caveat));
    onClose();
  };
  return (
    <form onSubmit={submit} data-testid="marking-form">
      <div className="dialog__header">
        <h2 id="marking-title" className="dialog__title">
          {t('marking.title')}
        </h2>
      </div>
      <div className="dialog__body export-form">
        <ClassificationFields value={draft} onChange={setDraft} />
        <p className="note note--small">{t('marking.note')}</p>
      </div>
      <div className="dialog__footer">
        <button type="button" className="btn" onClick={onClose}>
          {t('marking.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" data-testid="marking-save">
          {t('marking.save')}
        </button>
      </div>
    </form>
  );
}
