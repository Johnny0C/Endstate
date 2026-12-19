// #/project/:id and #/project/:id/sketch/:sketchId. Loads and validates the project, then shows it
// with a store and saving. A valid project opens in the workspace, on the sheet or on one sketch.
// Changes left in the recovery journal are offered back first (stage 7.4). A project that does not
// pass the checks is reported, never repaired, and can be exported as it is stored.
import { useEffect, useState } from 'react';
import { t } from '../i18n/t';
import { formatDateTime } from '../model/time';
import type { Project } from '../model/schema';
import { hrefFor } from '../shell/router';
import type { StoredJournalEntry } from '../storage/db';
import { getDb } from '../storage/db';
import { downloadBytes } from '../storage/download';
import { clearJournal, journalOf, replayJournal } from '../storage/journal';
import { fileNameFor, writeProjectFile } from '../storage/projectFile';
import { loadProject, rawProject, saveProject, type StoredLoadResult } from '../storage/projects';
import { Workspace } from '../workspace/Workspace';

type Loaded = StoredLoadResult | { error: string };

export function ProjectScreen({ projectId, sketchId }: { projectId: string; sketchId?: string | undefined }) {
  const [result, setResult] = useState<{ id: string; value: Loaded; journal: StoredJournalEntry[] } | null>(null);

  useEffect(() => {
    let live = true;
    const db = getDb();
    Promise.all([loadProject(db, projectId), journalOf(db, projectId)]).then(
      ([value, journal]) => live && setResult({ id: projectId, value, journal }),
      (e: unknown) => live && setResult({ id: projectId, value: { error: String(e) }, journal: [] }),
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
  if (v.ok && result.journal.length > 0) {
    return (
      <RestorePrompt
        saved={v.project}
        entries={result.journal}
        onDone={(project) => setResult({ id: projectId, value: { ok: true, project }, journal: [] })}
      />
    );
  }
  if (v.ok) return <Workspace key={v.project.id} initial={v.project} sketchId={sketchId} />;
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
      <ExportStored projectId={projectId} />
      {back}
    </section>
  );
}

/**
 * The journal has changes that never reached a save. Restore puts them on the saved project and
 * saves it; Discard throws them away. Either way the journal is empty afterwards.
 */
function RestorePrompt({
  saved,
  entries,
  onDone,
}: {
  saved: Project;
  entries: StoredJournalEntry[];
  onDone: (project: Project) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[] | null>(null);
  const last = entries.at(-1)?.at ?? '';

  /** `work` gives the project to open, or the problems that stop it. */
  const run = async (work: () => Promise<Project | string[]>) => {
    setBusy(true);
    let outcome: Project | string[];
    try {
      outcome = await work();
    } catch (e) {
      outcome = [e instanceof Error ? e.message : String(e)];
    }
    if (Array.isArray(outcome)) {
      setFailed(outcome);
      setBusy(false);
    } else onDone(outcome);
  };
  const restore = () =>
    run(async () => {
      const r = replayJournal(saved, entries);
      if (!r.ok) return r.issues;
      await saveProject(getDb(), r.project, 'all');
      return r.project;
    });
  const discard = () =>
    run(async () => {
      await clearJournal(getDb(), saved.id);
      return saved;
    });

  return (
    <section className="load-report" data-testid="restore-prompt">
      <h1 className="page-title">{t('restore.title')}</h1>
      <p>
        {t(entries.length === 1 ? 'restore.bodyOne' : 'restore.body', {
          title: saved.title || t('home.untitled'),
          n: entries.length,
          time: formatDateTime(last),
        })}
      </p>
      {failed && (
        <div className="alert" role="alert">
          <p>{t('restore.failed')}</p>
          <ul className="load-report__issues">
            {failed.slice(0, 5).map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="restore__actions">
        {!failed && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            data-testid="restore-yes"
            onClick={() => void restore()}
          >
            {t('restore.yes')}
          </button>
        )}
        <button type="button" className="btn" disabled={busy} data-testid="restore-no" onClick={() => void discard()}>
          {t('restore.no')}
        </button>
      </p>
      <p className="note note--small">{t('restore.note')}</p>
    </section>
  );
}

/** Saves the stored data unchanged as a project file, so nothing is lost (data model §10.1). */
function ExportStored({ projectId }: { projectId: string }) {
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      const raw = await rawProject(getDb(), projectId);
      if (!raw) throw new Error(t('project.notFound'));
      const title = typeof raw.title === 'string' ? raw.title : '';
      downloadBytes(writeProjectFile(raw as unknown as Project, __APP_VERSION__), fileNameFor(title));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <p className="note">{t('project.invalid.export')}</p>
      <p>
        <button type="button" className="btn" data-testid="export-stored" onClick={() => void save()}>
          {t('project.invalid.exportButton')}
        </button>
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
