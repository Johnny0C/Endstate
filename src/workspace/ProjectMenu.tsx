// The Project menu in the top bar: rename the project, export it as a file or as a picture, print
// (through the PDF), set the classification marking, save it as a template, back to the project list.
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/t';
import { hrefFor } from '../shell/router';

/** `onRename` left out: no title field on this screen, so the menu has no Rename item. */
export function ProjectMenu({
  onRename,
  onExport,
  onExportPicture,
  onPrint,
  onClassify,
  onSaveTemplate,
}: {
  onRename?: (() => void) | undefined;
  onExport: () => void;
  onExportPicture: () => void;
  onPrint: () => void;
  onClassify: () => void;
  onSaveTemplate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={root}>
      <button
        type="button"
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {t('menu.project')} ▾
      </button>
      {open && (
        <div className="menu__list" role="menu">
          {onRename && (
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                setOpen(false);
                onRename();
              }}
            >
              {t('menu.project.rename')}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            data-testid="menu-export"
            onClick={() => {
              setOpen(false);
              onExport();
            }}
          >
            {t('menu.project.export')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            data-testid="menu-export-picture"
            onClick={() => {
              setOpen(false);
              onExportPicture();
            }}
          >
            {t('menu.project.exportPicture')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            data-testid="menu-print"
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
          >
            {t('menu.project.print')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            data-testid="menu-classification"
            onClick={() => {
              setOpen(false);
              onClassify();
            }}
          >
            {t('menu.project.classification')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            data-testid="menu-save-template"
            onClick={() => {
              setOpen(false);
              onSaveTemplate();
            }}
          >
            {t('menu.project.saveTemplate')}
          </button>
          <a role="menuitem" className="menu__item" href={hrefFor({ name: 'home' })}>
            {t('nav.notFound.back')}
          </a>
        </div>
      )}
    </div>
  );
}
