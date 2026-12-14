// #/project/:id. Loads and validates the project, then shows it with a store and saving.
// Stage 2.2 shows the title (editable, undoable, saved) and paper; the workspace is stage 2.4.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n/t';
import { describePaper, pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
import { hrefFor } from '../shell/router';
import { getDb } from '../storage/db';
import { loadProject, saveProject, type StoredLoadResult } from '../storage/projects';
import { PaperPreview } from './PaperPreview';
import { saveOnChange, type SaveStatus } from './saveOnChange';
import { createProjectStore, useProject, type ProjectStore } from './store';

export function ProjectScreen({ projectId }: { projectId: string }) {
  const [result, setResult] = useState<{ id: string; value: StoredLoadResult | { error: string } } | null>(
    null,
  );

  useEffect(() => {
    let live = true;
    loadProject(getDb(), projectId).then(
      (value) => live && setResult({ id: projectId, value }),
      (e: unknown) => live && setResult({ id: projectId, value: { error: String(e) } }),
    );
    return () => {
      live = false;
    };
  }, [projectId]);

  const back = (
    <p>
      <a href={hrefFor({ name: 'home' })}>{t('nav.notFound.back')}</a>
    </p>
  );
  if (!result || result.id !== projectId) return <p className="note">{t('project.loading')}</p>;
  const v = result.value;
  if ('error' in v) {
    return (
      <>
        <p className="alert" role="alert">
          {v.error}
        </p>
        {back}
      </>
    );
  }
  if (v.ok) return <ProjectView key={v.project.id} initial={v.project} />;
  if (v.reason === 'notFound') {
    return (
      <>
        <p className="note">{t('project.notFound')}</p>
        {back}
      </>
    );
  }
  // Invalid or too new: refused and reported, never repaired (data model §10.1).
  return (
    <section className="load-report" data-testid="load-report">
      <h1 className="page-title">
        {t(v.reason === 'newerVersion' ? 'project.newer.title' : 'project.invalid.title')}
      </h1>
      {v.reason === 'invalid' && <p className="note">{t('project.invalid.body')}</p>}
      <ul className="load-report__issues">
        {v.issues.map((issue, i) => (
          <li key={i}>{issue}</li>
        ))}
      </ul>
      {back}
    </section>
  );
}

function ProjectView({ initial }: { initial: Project }) {
  const [store] = useState(() => createProjectStore(initial));
  const project = useProject(store);
  const [status, setStatus] = useState<SaveStatus>({ state: 'saved' });

  useEffect(() => {
    const saver = saveOnChange(store, (p) => saveProject(getDb(), p), setStatus);
    const onHide = () => void saver.flush();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      saver.dispose();
    };
  }, [store]);

  useUndoShortcuts(store);
  const page = pageSizeMm(project.paper);

  return (
    <section className="project-page" data-project-id={project.id}>
      <div className="project-page__bar">
        <TitleField store={store} title={project.title} />
        <button type="button" className="btn" onClick={() => store.undo()} disabled={!store.canUndo()}>
          {t('edit.undo')}
        </button>
        <button type="button" className="btn" onClick={() => store.redo()} disabled={!store.canRedo()}>
          {t('edit.redo')}
        </button>
        <span className={`save-status save-status--${status.state}`} role="status" data-testid="save-status">
          {status.state === 'saved' && t('project.saved')}
          {status.state === 'pending' && t('project.saving')}
          {status.state === 'error' && t('project.saveError', { error: status.error })}
        </span>
      </div>
      <p>
        {t(`project.mode.${project.mode}`)} ·{' '}
        {t('project.paper', { paper: describePaper(project.paper, (o) => t(`orientation.${o}`)) })}
      </p>
      <div className="project-page__paper">
        <PaperPreview widthMm={page.w} heightMm={page.h} maxPx={360} />
        <span className="note note--small">{t('project.paperSize', { w: page.w, h: page.h })}</span>
      </div>
      <p className="note">{t('project.stageNote')}</p>
      <p>
        <a href={hrefFor({ name: 'home' })}>{t('nav.notFound.back')}</a>
      </p>
    </section>
  );
}

/** Ctrl+Z undo; Ctrl+Y and Ctrl+Shift+Z redo. Text fields keep their own native undo. */
function useUndoShortcuts(store: ProjectStore) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) store.undo();
      else if (key === 'y' || (key === 'z' && e.shiftKey)) store.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);
}

/** Edits the title. The change is one undo step, committed on Enter or when leaving the field. */
function TitleField({ store, title }: { store: ProjectStore; title: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  const finish = () => {
    const text = (draft ?? '').trim();
    setDraft(null);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (text && text !== title) {
      store.commit((d) => {
        d.title = text;
      });
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      cancelled.current = true;
      e.currentTarget.blur();
    }
  };

  return (
    <label className="title-field">
      <span className="visually-hidden">{t('project.title.label')}</span>
      <input
        className="title-field__input"
        value={draft ?? title}
        onFocus={() => setDraft(title)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}
