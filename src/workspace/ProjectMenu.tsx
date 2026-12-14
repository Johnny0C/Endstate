// The Project menu in the top bar: rename the project, back to the project list.
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/t';
import { hrefFor } from '../shell/router';

export function ProjectMenu({ onRename }: { onRename: () => void }) {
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
          <a role="menuitem" className="menu__item" href={hrefFor({ name: 'home' })}>
            {t('nav.notFound.back')}
          </a>
        </div>
      )}
    </div>
  );
}
