// The project workspace (plan stage 2.4, wireframe screen 1): the project's controls in the top
// bar, collapsible left/right/bottom panels, and the sheet in the middle with Fit and zoom presets.
// Selection, zoom and panel state are view state: never in the project, never undoable.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/t';
import { describePaper, pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
import { saveOnChange, type SaveStatus } from '../project/saveOnChange';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { useTopBarSlot } from '../shell/topbarSlot';
import { setTitle } from '../sheet/ops';
import { SheetView, type Selection } from '../sheet/SheetView';
import { getDb } from '../storage/db';
import { saveProject } from '../storage/projects';
import { LeftPanelBody, Panel, RightPanelBody, type PanelSide } from './Panels';
import { ProjectMenu } from './ProjectMenu';
import { parseZoom, PX_PER_MM, ZOOM_PRESETS, zoomFactor, type Zoom } from './zoom';

export function Workspace({ initial }: { initial: Project }) {
  const [store] = useState(() => createProjectStore(initial));
  const project = useProject(store);
  const [status, setStatus] = useState<SaveStatus>({ state: 'saved' });
  const [selectionRaw, setSelection] = useState<Selection>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [panels, setPanels] = useState(loadPanels);
  const titleRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const slot = useTopBarSlot();
  const { ref: viewRef, size: viewSize } = useViewSize();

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

  const togglePanel = (side: PanelSide) => {
    const next = { ...panels, [side]: !panels[side] };
    setPanels(next);
    savePanels(next);
  };

  // A selection whose item is gone (deleted, or undone) is dropped.
  const selection = stillExists(project, selectionRaw) ? selectionRaw : null;
  const page = pageSizeMm(project.paper);
  const factor = zoomFactor(zoom, page, viewSize);
  const scale = factor * PX_PER_MM;

  const toolbar = (
    <div className="ws-toolbar">
      <CommitField
        ref={titleRef}
        className="title-field__input"
        label={t('project.title.label')}
        value={project.title}
        allowEmpty={false}
        onCommit={(text) => store.commit(setTitle(text))}
      />
      <span className="ws-toolbar__info" data-testid="paper-info">
        {describePaper(project.paper, (o) => t(`orientation.${o}`))}
        <span className={`save-status save-status--${status.state}`} role="status" data-testid="save-status">
          {status.state === 'saved' && t('project.saved')}
          {status.state === 'pending' && t('project.saving')}
          {status.state === 'error' && t('project.saveError', { error: status.error })}
        </span>
      </span>
      <span className="ws-toolbar__spacer" />
      <button type="button" className="btn" onClick={() => store.undo()} disabled={!store.canUndo()}>
        {t('edit.undo')}
      </button>
      <button type="button" className="btn" onClick={() => store.redo()} disabled={!store.canRedo()}>
        {t('edit.redo')}
      </button>
      <label className="zoom">
        <span className="visually-hidden">{t('zoom.label')}</span>
        <select
          className="input input--zoom"
          aria-label={t('zoom.label')}
          value={String(zoom)}
          onChange={(e) => setZoom(parseZoom(e.target.value))}
        >
          <option value="fit">{t('zoom.fit', { pct: Math.round(factor * 100) })}</option>
          {ZOOM_PRESETS.map((z) => (
            <option key={z} value={String(z)}>
              {Math.round(z * 100)}%
            </option>
          ))}
        </select>
      </label>
      <ProjectMenu onRename={() => titleRef.current?.focus()} />
    </div>
  );

  return (
    <section
      className={`workspace project-page ${panels.left ? 'workspace--left-closed' : ''} ${panels.right ? 'workspace--right-closed' : ''}`}
      data-project-id={project.id}
    >
      {slot && createPortal(toolbar, slot)}
      <Panel side="left" title={t('panel.left')} collapsed={panels.left} onToggle={() => togglePanel('left')}>
        <LeftPanelBody project={project} store={store} selection={selection} onSelect={setSelection} />
      </Panel>
      <div
        className="ws-canvas"
        ref={viewRef}
        data-testid="canvas"
        data-zoom={factor}
        onPointerDown={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).classList.contains('ws-canvas__stage')
          ) {
            setSelection(null);
          }
        }}
      >
        <div className="ws-canvas__stage">
          <SheetView
            project={project}
            store={store}
            scale={scale}
            selection={selection}
            onSelect={setSelection}
          />
        </div>
      </div>
      <Panel
        side="right"
        title={t('panel.right')}
        collapsed={panels.right}
        onToggle={() => togglePanel('right')}
      >
        <RightPanelBody project={project} store={store} selection={selection} />
      </Panel>
      <Panel
        side="bottom"
        title={t('panel.timeline')}
        collapsed={panels.bottom}
        onToggle={() => togglePanel('bottom')}
      >
        <p className="panel-note">{t('panel.later', { phase: 6 })}</p>
      </Panel>
    </section>
  );
}

function stillExists(p: Project, s: Selection): boolean {
  if (!s) return true;
  if (s.kind === 'block') return s.id in p.sheet.blocks;
  if (s.kind === 'sketch') return p.sketches.some((x) => x.id === s.id);
  return p.sheet.frames.some((x) => x.id === s.id);
}

// ---- Panel state: view state, remembered in this browser across projects ----

type PanelsClosed = Record<PanelSide, boolean>;
const PANELS_KEY = 'nsk.workspace.panelsClosed';

function loadPanels(): PanelsClosed {
  const none = { left: false, right: false, bottom: false };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PANELS_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return none;
    const r = raw as Record<string, unknown>;
    return { left: r.left === true, right: r.right === true, bottom: r.bottom === true };
  } catch {
    return none;
  }
}

function savePanels(p: PanelsClosed) {
  try {
    localStorage.setItem(PANELS_KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: the panels still work, they are just not remembered.
  }
}

/** The canvas's inner size in CSS px, kept up to date (for Fit). */
function useViewSize() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ref: setEl, size };
}

/** Ctrl+Z undo; Ctrl+Y and Ctrl+Shift+Z redo. Text fields keep their own native undo. */
function useUndoShortcuts(store: ProjectStore) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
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
