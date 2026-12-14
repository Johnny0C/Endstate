// #/project/:id and #/project/:id/sketch/:sketchId. Loads and validates the project, then shows it
// with a store and saving. A valid project opens in the workspace, on the sheet or on one sketch.
import { useEffect, useState } from 'react';
import { t } from '../i18n/t';
import { hrefFor } from '../shell/router';
import { getDb } from '../storage/db';
import { loadProject, type StoredLoadResult } from '../storage/projects';
import { Workspace } from '../workspace/Workspace';

export function ProjectScreen({ projectId, sketchId }: { projectId: string; sketchId?: string | undefined }) {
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
      {back}
    </section>
  );
}
