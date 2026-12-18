// Start screen (#/): the projects stored in this browser, with New project and Import, and per project
// Open, Rename, Duplicate, Export and Delete (stage 7.3), the last export and the backup note.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { t } from '../i18n/t';
import { describePaper } from '../model/paper';
import { uuidv7 } from '../model/ids';
import { formatDateTime, formatDtg, isoInAmsterdam } from '../model/time';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { hrefFor } from '../shell/router';
import { getDb } from '../storage/db';
import { downloadBytes } from '../storage/download';
import { BACKUP_DAYS, exportDates, needsBackup, recordExport } from '../storage/exportDates';
import { persistence, requestPersistence, type Persistence } from '../storage/persist';
import {
  FILE_EXTENSION,
  fileNameFor,
  readEncryptedProjectFile,
  readProjectFile,
  withNewIds,
  writeEncryptedProjectFile,
  writeProjectFile,
  type ReadResult,
} from '../storage/projectFile';
import { ExportDialog } from '../workspace/ExportDialog';
import { savesSettled } from './saveOnChange';
import {
  deleteProject,
  duplicateProject,
  listProjects,
  loadProject,
  renameProject,
  saveProject,
  type ProjectSummary,
} from '../storage/projects';
import type { Project } from '../model/schema';
import { createProject } from './factory';
import { NewProjectDialog, type NewProjectRequest } from './NewProjectDialog';
import { PasswordDialog } from './PasswordDialog';
import { RenameDialog } from './RenameDialog';

type ListState =
  | { kind: 'loading' }
  | { kind: 'error'; error: string }
  | { kind: 'ready'; items: ProjectSummary[]; exported: Map<string, string> };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const orientationLabel = (o: 'portrait' | 'landscape') => t(`orientation.${o}`);
const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export type ImportOutcome =
  | { id: string }
  | { error: string }
  /** The file has a password: ask for it and call `importBytes` again with it. */
  | { locked: true }
  | { wrongPassword: string };

/**
 * Stores a project file as a new project, with new ids (plan 7, choice 4): an import never replaces
 * a stored project. Without a password, a protected file gives `locked`.
 */
export async function importBytes(name: string, bytes: Uint8Array, password?: string): Promise<ImportOutcome> {
  const read: ReadResult =
    password === undefined ? readProjectFile(bytes) : await readEncryptedProjectFile(bytes, password);
  if (!read.ok) {
    switch (read.reason) {
      case 'encrypted':
        return { locked: true };
      case 'wrongPassword':
        return { wrongPassword: t('import.password.wrong') };
      case 'invalid':
        return { error: t('import.error.invalid', { name, issues: read.issues.slice(0, 5).join('; ') }) };
      default:
        return { error: t(`import.error.${read.reason}`, { name }) };
    }
  }
  const project = withNewIds(read.project, () => uuidv7());
  try {
    await saveProject(getDb(), project);
  } catch (e) {
    return { error: t('import.error.save', { name, error: message(e) }) };
  }
  void requestPersistence();
  return { id: project.id };
}

export function StartScreen() {
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [toDelete, setToDelete] = useState<ProjectSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Bumped to read the list again, e.g. after a delete.
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    const list = savesSettled().then(() => Promise.all([listProjects(getDb()), exportDates(getDb())]));
    list.then(
      ([items, exported]) => live && setList({ kind: 'ready', items, exported }),
      (e: unknown) => live && setList({ kind: 'error', error: message(e) }),
    );
    return () => {
      live = false;
    };
  }, [reload]);

  const [kept, setKept] = useState<Persistence | undefined>();
  useEffect(() => {
    let live = true;
    void persistence().then((p) => live && setKept(p));
    return () => {
      live = false;
    };
  }, [reload]);

  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toRename, setToRename] = useState<ProjectSummary | null>(null);
  const [toExport, setToExport] = useState<Project | null>(null);
  const [importing, setImporting] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [locked, setLocked] = useState<{ name: string; bytes: Uint8Array } | undefined>();
  const picker = useRef<HTMLInputElement>(null);

  const opened = (id: string) => {
    window.location.hash = hrefFor({ name: 'project', projectId: id });
  };

  const onImport = async (files: FileList | null) => {
    if (!files || files.length === 0 || importing) return;
    if (files.length > 1) {
      setActionError(t('import.error.several'));
      return;
    }
    const file = files[0] as File;
    setImporting(true);
    setActionError(null);
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      setImporting(false);
      setActionError(t('import.error.read', { name: file.name, error: message(e) }));
      return;
    }
    const result = await importBytes(file.name, bytes);
    setImporting(false);
    if ('id' in result) opened(result.id);
    else if ('locked' in result) setLocked({ name: file.name, bytes });
    else setActionError('error' in result ? result.error : result.wrongPassword);
  };

  // The password dialog: a wrong password keeps it open; any other outcome closes it.
  const onPassword = async (password: string): Promise<string | undefined> => {
    if (!locked) return undefined;
    const result = await importBytes(locked.name, locked.bytes, password);
    if ('wrongPassword' in result) return result.wrongPassword;
    setLocked(undefined);
    if ('id' in result) opened(result.id);
    else if ('error' in result) setActionError(result.error);
    return undefined;
  };

  // Errors are shown inside the dialog, which stays open so nothing typed is lost.
  const onCreate = async ({ title, mode, paper }: NewProjectRequest) => {
    const project = createProject({ title, mode, paper });
    await saveProject(getDb(), project);
    void requestPersistence(); // plan 7, choice 9: asked once a project exists
    setCreating(false);
    window.location.hash = hrefFor({ name: 'project', projectId: project.id });
  };

  /** Runs one row action at a time; a failure is shown above the list, and the list is read again. */
  const rowAction = async (work: () => Promise<string | undefined>) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const problem = await work();
      if (problem) setActionError(problem);
    } catch (e) {
      setActionError(message(e));
    }
    setBusy(false);
    setReload((n) => n + 1);
  };
  const titleOf = (p: { title: string }) => p.title || t('home.untitled');
  const issuesOf = (issues: string[]) => issues.slice(0, 5).join('; ');

  const onDuplicate = (p: ProjectSummary) =>
    void rowAction(async () => {
      const r = await duplicateProject(getDb(), p.id, () => uuidv7());
      if (!r.ok) return t('home.error.duplicate', { title: titleOf(p), issues: issuesOf(r.issues) });
      void requestPersistence();
      return undefined;
    });

  const onRename = async (title: string): Promise<string | undefined> => {
    const target = toRename;
    if (!target) return undefined;
    try {
      const r = await renameProject(getDb(), target.id, title);
      if (!r.ok) return t('home.error.rename', { title: titleOf(target), issues: issuesOf(r.issues) });
    } catch (e) {
      return t('home.error.rename', { title: titleOf(target), issues: message(e) });
    }
    setToRename(null);
    setReload((n) => n + 1);
    return undefined;
  };

  // Export from the list: the stored project, checked as when it is opened.
  const onExportRow = (p: ProjectSummary) =>
    void rowAction(async () => {
      const r = await loadProject(getDb(), p.id);
      if (!r.ok) {
        const issues = r.reason === 'notFound' ? [t('project.notFound')] : r.issues;
        return t('home.error.export', { title: titleOf(p), issues: issuesOf(issues) });
      }
      setToExport(r.project);
      return undefined;
    });

  const exportFile = async (password?: string) => {
    const p = toExport;
    if (!p) return;
    const bytes =
      password === undefined
        ? writeProjectFile(p, __APP_VERSION__)
        : await writeEncryptedProjectFile(p, __APP_VERSION__, password);
    downloadBytes(bytes, fileNameFor(p.title));
    setToExport(null);
    await recordExport(getDb(), p.id, isoInAmsterdam(new Date())).catch(() => {});
    setReload((n) => n + 1);
  };

  const now = new Date();
  const backupDue = (p: ProjectSummary, exported: Map<string, string>) =>
    !p.damaged && needsBackup(p, exported.get(p.id), now);

  const onConfirmDelete = async () => {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    try {
      await deleteProject(getDb(), target.id);
    } catch (e) {
      setActionError(message(e));
    }
    setReload((n) => n + 1);
  };

  return (
    <section
      className={`start ${dropping ? 'start--dropping' : ''}`}
      aria-labelledby="start-title"
      data-testid="start"
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        void onImport(e.dataTransfer.files);
      }}
    >
      <div className="start__header">
        <h1 id="start-title" className="page-title">
          {t('home.title')}
        </h1>
        <div className="start__actions">
          <button
            type="button"
            className="btn"
            data-testid="import-project"
            disabled={importing}
            onClick={() => picker.current?.click()}
          >
            {importing ? t('home.importing') : t('home.import')}
          </button>
          <input
            ref={picker}
            type="file"
            accept={FILE_EXTENSION}
            hidden
            data-testid="import-file"
            onChange={(e) => {
              const files = e.currentTarget.files;
              void onImport(files).finally(() => {
                if (picker.current) picker.current.value = '';
              });
            }}
          />
          <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
            {t('home.new')}
          </button>
        </div>
      </div>
      {dropping && (
        <p className="start__drop" aria-hidden="true">
          {t('home.drop')}
        </p>
      )}
      {actionError && (
        <p className="alert" role="alert">
          {actionError}
        </p>
      )}
      {list.kind === 'loading' && <p className="note">{t('home.loading')}</p>}
      {list.kind === 'error' && (
        <p className="alert" role="alert">
          {t('home.loadError', { error: list.error })}
        </p>
      )}
      {list.kind === 'ready' && list.items.length === 0 && <p className="note">{t('home.empty')}</p>}
      {list.kind === 'ready' && list.items.some((p) => backupDue(p, list.exported)) && (
        <p className="note start__backup" data-testid="backup-note">
          {t('home.backupNote', { days: BACKUP_DAYS })}
        </p>
      )}
      {list.kind === 'ready' && list.items.length > 0 && (
        <table className="project-list" data-testid="project-list">
          <thead>
            <tr>
              <th scope="col">{t('home.col.title')}</th>
              <th scope="col">{t('home.col.paper')}</th>
              <th scope="col">{t('home.col.created')}</th>
              <th scope="col">{t('home.col.modified')}</th>
              <th scope="col">{t('home.col.exported')}</th>
              <th scope="col">
                <span className="visually-hidden">{t('home.open')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((p) => (
              <tr key={p.id} data-project-id={p.id}>
                <td className="project-list__title">
                  {p.damaged ? (
                    <>
                      {p.title || t('home.untitled')}{' '}
                      <span className="badge badge--danger">{t('home.damaged')}</span>
                    </>
                  ) : (
                    <a href={hrefFor({ name: 'project', projectId: p.id })}>
                      {p.title || t('home.untitled')}
                    </a>
                  )}
                </td>
                <td>{p.paper ? describePaper(p.paper, orientationLabel) : ''}</td>
                <td className="project-list__time">{p.createdAt ? formatDtg(p.createdAt) : ''}</td>
                <td className="project-list__time">{p.modifiedAt ? formatDateTime(p.modifiedAt) : ''}</td>
                <td className="project-list__time" data-testid="last-exported">
                  {p.damaged ? '' : formatDateTime(list.exported.get(p.id) ?? '') || t('home.never')}
                  {backupDue(p, list.exported) && (
                    <span
                      className="badge badge--warning"
                      data-testid="backup-due"
                      title={t('home.backup.hint', { days: BACKUP_DAYS })}
                    >
                      {t('home.backup')}
                    </span>
                  )}
                </td>
                <td className="project-list__actions">
                  {!p.damaged && (
                    <>
                      <a className="btn" href={hrefFor({ name: 'project', projectId: p.id })}>
                        {t('home.open')}
                      </a>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        data-testid="row-rename"
                        disabled={busy}
                        onClick={() => setToRename(p)}
                      >
                        {t('home.rename')}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        data-testid="row-duplicate"
                        disabled={busy}
                        onClick={() => onDuplicate(p)}
                      >
                        {t('home.duplicate')}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        data-testid="row-export"
                        disabled={busy}
                        onClick={() => onExportRow(p)}
                      >
                        {t('home.export')}
                      </button>
                    </>
                  )}
                  <button type="button" className="btn btn--ghost" onClick={() => setToDelete(p)}>
                    {t('home.delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="note note--small">{t('home.importHint')}</p>
      <p className="note note--small">
        {t('home.storageNote')}
        {kept && <span data-testid="persistence"> {t(`storage.persist.${kept}`)}</span>}
      </p>
      <PasswordDialog
        fileName={locked?.name}
        onOpen={onPassword}
        onCancel={() => setLocked(undefined)}
      />
      <RenameDialog title={toRename ? toRename.title : undefined} onRename={onRename} onCancel={() => setToRename(null)} />
      <ExportDialog open={toExport !== null} onExport={exportFile} onCancel={() => setToExport(null)} />
      <NewProjectDialog open={creating} onCreate={onCreate} onCancel={() => setCreating(false)} />
      <ConfirmDialog
        open={toDelete !== null}
        title={t('home.delete.title')}
        body={t('home.delete.body', { title: toDelete?.title || t('home.untitled') })}
        confirmLabel={t('home.delete.confirm')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={() => void onConfirmDelete()}
        onCancel={() => setToDelete(null)}
      />
    </section>
  );
}
