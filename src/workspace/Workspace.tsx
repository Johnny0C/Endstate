// The project workspace (plan stages 2.4 and 2.5, wireframe screens 1 and 2): the project's controls
// in the top bar, collapsible left/right panels, and in the middle either the sheet or one
// sketch opened full-size (#/project/:id/sketch/:sketchId), each with Fit and zoom presets. Both
// views share one store, so undo history carries across them. A blank canvas always opens on its
// page sketch. One sketch can also be edited in place on the sheet (decision 24): "the sketch being
// edited" is the one opened full-size, or that one. Selection, zoom and panel state are view state: never in the project, never undoable.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/t';
import { drawTarget, layerState } from '../canvas/objectOps';
import { selectableObjects } from '../canvas/selection';
import type { EditorState } from '../canvas/SketchCanvas';
import { SketchPage } from '../canvas/SketchPage';
import { finishSketchTyping } from '../canvas/TextEditBox';
import { toolForKey, type ToolId } from '../canvas/tools';
import { DEFAULT_STYLE } from '../drawing/presets';
import { DEFAULT_SYMBOL, INITIAL_LIBRARY_VIEW, SymbolPicker } from '../library/SymbolPicker';
import { DEFAULT_GRAPHIC, INITIAL_GRAPHICS_VIEW } from '../graphics/defaults';
import { GraphicPicker } from '../graphics/GraphicPicker';
import { uuidv7 } from '../model/ids';
import { describePaper, pageSizeMm } from '../model/paper';
import { formatSince, isoInAmsterdam } from '../model/time';
import type { Project, Sketch } from '../model/schema';
import { journalOnChange } from '../project/journalOnChange';
import { saveOnChange, type SaveOnChange, type SaveStatus } from '../project/saveOnChange';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { pointCountFits, pointRole, pointRule } from '../symbols/graphics';
import { graphicContext } from '../symbols/search';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { CommitField } from '../shell/CommitField';
import { hrefFor } from '../shell/router';
import { useTopBarSlot } from '../shell/topbarSlot';
import { copyFrameRect, copySketchName, sketchAreaRect } from '../sheet/frames';
import { duplicateSketch, setClassification, setTitle } from '../sheet/ops';
import { SheetView, type Selection } from '../sheet/SheetView';
import { getDb } from '../storage/db';
import { downloadBytes } from '../storage/download';
import { recordExport } from '../storage/exportDates';
import { appendJournal } from '../storage/journal';
import { fileNameFor, writeEncryptedProjectFile, writeProjectFile } from '../storage/projectFile';
import { saveProject } from '../storage/projects';
import {
  LeftPanelBody,
  Panel,
  RightPanelBody,
  sketchOfSelection,
  ToolsPanelBody,
  ToolsSection,
  type PanelSide,
} from './Panels';
import { ExportDialog } from './ExportDialog';
import { PictureExportDialog } from '../export/PictureExportDialog';
import { ClassificationDialog } from '../export/ClassificationDialog';
import { SaveTemplateDialog } from './SaveTemplateDialog';
import { templateFromProject } from '../project/projectTemplate';
import { saveTemplate } from '../storage/templates';
import { ProjectMenu } from './ProjectMenu';
import { useViewport } from './useViewport';
import { parseZoom, PX_PER_MM, ZOOM_PRESETS, zoomFactor, type Zoom } from './zoom';

export function Workspace({ initial, sketchId }: { initial: Project; sketchId?: string | undefined }) {
  const [store] = useState(() => createProjectStore(initial));
  const project = useProject(store);
  // Opened from storage, so it is stored as of its last change.
  const [status, setStatus] = useState<SaveStatus>({ state: 'saved', at: initial.modifiedAt });
  const saver = useRef<SaveOnChange | null>(null);
  /** Save now and Ctrl+S (stage 7.3): text being typed is committed first, then everything is written. */
  const saveNow = () => {
    finishSketchTyping();
    finishTyping();
    void saver.current?.flush();
  };
  const [exporting, setExporting] = useState(false);
  // Text still being typed is committed before the dialog takes the focus.
  const startExport = () => {
    finishSketchTyping();
    finishPanelTyping();
    setExporting(true);
  };
  // Export sheet or sketch (Phase 8): also made from the store, after committing text being typed.
  // The same dialog prints (stage 8.5): it makes the PDF and opens it in a new tab.
  const [picturing, setPicturing] = useState<false | 'export' | 'print'>(false);
  const startPicture = (mode: 'export' | 'print') => {
    finishSketchTyping();
    finishPanelTyping();
    setPicturing(mode);
  };
  // One getter for the dialogs, so their effects do not run again on every render.
  const currentProject = useMemo(() => () => store.getState(), [store]);
  // The classification marking (decision 67, stage 8.4).
  const [marking, setMarking] = useState(false);
  const startMarking = () => {
    finishSketchTyping();
    finishPanelTyping();
    setMarking(true);
  };
  // The file is made from the store, so it holds what is on screen, saved to the browser or not.
  const exportFile = async (password?: string) => {
    const p = store.getState();
    const bytes =
      password === undefined
        ? writeProjectFile(p, __APP_VERSION__)
        : await writeEncryptedProjectFile(p, __APP_VERSION__, password);
    downloadBytes(bytes, fileNameFor(p.title));
    setExporting(false);
    // For the backup note on the start screen; a failure here does not undo the download.
    await recordExport(getDb(), p.id, isoInAmsterdam(new Date())).catch(() => {});
  };
  // Save as template (stage 7.5): from the store as well, after committing text being typed.
  const [templateName, setTemplateName] = useState<string | undefined>();
  const startSaveTemplate = () => {
    finishSketchTyping();
    finishPanelTyping();
    setTemplateName(store.getState().title);
  };
  const saveAsTemplate = async (name: string): Promise<string | undefined> => {
    try {
      await saveTemplate(getDb(), templateFromProject(store.getState(), name, () => uuidv7()));
      return undefined;
    } catch (e) {
      return t('saveTemplate.error', { error: e instanceof Error ? e.message : String(e) });
    }
  };
  const [selectionRaw, setSelection] = useState<Selection>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  // The drawing tool and the style for new objects: view state, kept while the project is open.
  const [tool, setTool] = useState<ToolId>('select');
  const [style, setStyle] = useState(DEFAULT_STYLE);
  // The symbol picked in the library, and the tool to go back to when a drag from there ends nowhere.
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL);
  const [libraryView, setLibraryView] = useState(INITIAL_LIBRARY_VIEW);
  const toolBeforeDrag = useRef<ToolId | null>(null);
  // The line or area picked to be drawn, and how many of its points are placed.
  const [graphic, setGraphic] = useState(DEFAULT_GRAPHIC);
  const [graphicsView, setGraphicsView] = useState(INITIAL_GRAPHICS_VIEW);
  const [graphicPoints, setGraphicPoints] = useState(0);
  // The active layer of each sketch (stage 3.5), by sketch id. Kept when its layer is deleted, so an
  // undo makes it active again; until then new objects go to the base level.
  const [activeLayers, setActiveLayers] = useState<Readonly<Record<string, string | undefined>>>({});
  const activeLayerOf = (s: Sketch) => {
    const id = activeLayers[s.id];
    return id !== undefined && layerState(s.layerTree, id) ? id : undefined;
  };
  // The sketch being edited in place on the sheet (stage 3.6): view state.
  const [inPlaceRaw, setInPlace] = useState<string | undefined>(undefined);
  // The last press with a drawing tool was not on a sketch: the Tools panel says so.
  const [missed, setMissed] = useState(false);
  // The selected objects of the sketch being edited (stage 3.3): view state, cleared when that changes.
  const [selectedRaw, setSelectedObjects] = useState<string[]>([]);
  // Both modes open on the sheet view (for a blank canvas: the page, with its frames on top).
  const viewId = sketchId;
  const viewSketch = viewId === undefined ? undefined : project.sketches.find((s) => s.id === viewId);
  // Dropped when the sketch is no longer on the sheet (deleted, or undone).
  const inPlaceId = viewId === undefined && isOnSheet(project, inPlaceRaw) ? inPlaceRaw : undefined;
  const editedSketch = viewSketch ?? project.sketches.find((s) => s.id === inPlaceId);
  // Objects that are gone, or whose layer was hidden or locked, are not selected.
  const selectedObjects = useMemo(() => {
    if (!editedSketch || selectedRaw.length === 0) return [];
    const can = new Set(selectableObjects(editedSketch).map((o) => o.id));
    return selectedRaw.filter((id) => can.has(id));
  }, [editedSketch, selectedRaw]);
  // With a drawing tool picked, the Tools panel says why nothing can be drawn (there).
  const refusal = () => {
    if (tool === 'select') return undefined;
    if (viewId === undefined && project.sheet.frames.length === 0 && !project.sheet.pageSketch) {
      return t('draw.noSketch');
    }
    if (missed) return t('draw.missed');
    const target = editedSketch && drawTarget(editedSketch, activeLayerOf(editedSketch));
    return target && 'refused' in target ? t(target.refused) : undefined;
  };
  const drawMessage = refusal();
  // Switching views: zoom goes back to Fit; the sketch view selects its sketch, and coming back to
  // the sheet selects the frame (or whole-page sketch) that was open (React's "adjust state when a
  // prop changes" pattern, during render).
  const [shownView, setShownView] = useState<string | undefined>(undefined);
  if (shownView !== viewId) {
    setShownView(viewId);
    setZoom('fit');
    setSelectedObjects([]);
    setInPlace(undefined);
    setMissed(false);
    if (viewId !== undefined) setSelection({ kind: 'sketch', id: viewId });
    else if (shownView !== undefined) {
      const frame = project.sheet.frames.find((f) => f.sketchId === shownView);
      setSelection(frame ? { kind: 'frame', id: frame.id } : { kind: 'sketch', id: shownView });
    }
  }
  const [panels, setPanels] = useState(loadPanels);
  const titleRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const slot = useTopBarSlot();
  const { ref: viewRef, el: viewEl, size: viewSize } = useViewSize();

  useEffect(() => {
    // Every change goes to the recovery journal at once; the save a moment later removes it there.
    const journal = journalOnChange(store, (e) => appendJournal(getDb(), e), uuidv7());
    const s = saveOnChange(store, (p) => saveProject(getDb(), p, journal.covered()), setStatus);
    saver.current = s;
    const onHide = () => void s.flush();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      saver.current = null;
      s.dispose();
      journal.dispose();
    };
  }, [store]);
  useUndoShortcuts(store);
  useSaveShortcut(saveNow);
  const pickTool = (next: ToolId) => {
    setMissed(false);
    setTool(next);
  };
  /** Starts editing a sketch in place (or goes on editing it). */
  const editInPlace = (id: string) => {
    setMissed(false);
    if (id === inPlaceId) return;
    finishSketchTyping();
    setInPlace(id);
    setSelectedObjects([]);
    const frame = project.sheet.frames.find((f) => f.sketchId === id);
    setSelection(frame ? { kind: 'frame', id: frame.id } : { kind: 'sketch', id });
  };
  const leaveInPlace = () => {
    finishSketchTyping();
    setInPlace(undefined);
    setSelectedObjects([]);
  };
  /** Selecting something other than the sketch being edited in place also stops editing it. */
  const select = (s: Selection) => {
    finishPanelTyping();
    // A drawing tool would keep the style of new objects in Properties, over these details.
    if (s?.kind === 'phase' || s?.kind === 'task') pickTool('select');
    if (inPlaceId !== undefined && sketchOfSelection(project, s)?.id !== inPlaceId) leaveInPlace();
    setSelection(s);
  };
  /** Copies a sketch into a new frame and selects it (which ends any in-place editing). */
  const duplicate = (id: string) => {
    finishSketchTyping();
    const now = store.getState();
    const original = now.sketches.find((s) => s.id === id);
    const area = sketchAreaRect(now);
    if (!original || !area) return;
    const { frames } = now.sheet;
    const size = { w: original.widthMm, h: original.heightMm };
    const at = copyFrameRect(area, size, frames.find((f) => f.sketchId === id), frames);
    const ids = { frameId: uuidv7(), sketchId: uuidv7() };
    const name = copySketchName(now.sketches, original.name);
    if (!store.commit(duplicateSketch(id, ids, name, at))) return;
    leaveInPlace();
    setSelection({ kind: 'frame', id: ids.frameId });
  };
  // Esc, when no shape, selection or drag took it: back to Select, then out of the sketch.
  useToolShortcuts(pickTool, () => {
    if (tool !== 'select') pickTool('select');
    else if (inPlaceId !== undefined) leaveInPlace();
  });
  /** A symbol dropped from the library: selected, in a sketch that is then being edited. */
  const onDropped = (id: string, objectId: string) => {
    toolBeforeDrag.current = null;
    pickTool('select');
    if (viewId === undefined) editInPlace(id);
    setSelectedObjects([objectId]);
  };
  const library = (
    <SymbolPicker
      symbol={symbol}
      onSymbol={setSymbol}
      view={libraryView}
      onView={setLibraryView}
      placing={tool === 'symbol'}
      onPlacing={(on) => pickTool(on ? 'symbol' : 'select')}
      onDragStart={() => {
        toolBeforeDrag.current = tool;
        // Sketches take the symbol while its tool is on. Not at once: a page that changes during
        // dragstart makes the browser cancel the drag.
        setTimeout(() => {
          if (toolBeforeDrag.current !== null) pickTool('symbol');
        }, 0);
      }}
      onDragEnd={() => {
        if (toolBeforeDrag.current !== null) pickTool(toolBeforeDrag.current);
        toolBeforeDrag.current = null;
      }}
    />
  );
  const graphics = (
    <GraphicPicker
      graphic={graphic}
      onGraphic={setGraphic}
      view={graphicsView}
      onView={setGraphicsView}
      placing={tool === 'graphic'}
      onPlacing={(on) => pickTool(on ? 'graphic' : 'select')}
    />
  );
  const graphicHint = useGraphicHint(tool === 'graphic' ? graphic.sidc.entity : undefined, graphicPoints);
  const editor: EditorState = {
    tool,
    style,
    symbol,
    graphic,
    onGraphicProgress: setGraphicPoints,
    onDropped,
    activeLayerOf,
    selectedObjects,
    onSelectObjects: setSelectedObjects,
  };
  const openSketch = (id: string) => {
    window.location.hash = hrefFor({ name: 'sketch', projectId: project.id, sketchId: id });
  };
  const sheetHref = hrefFor({ name: 'project', projectId: project.id });
  // A sketch view is one step below the sheet view (in both modes): show the way back.
  const inSketchOfSheet = viewId !== undefined;

  // A copy needs a place: the sketch area, or a blank canvas's whole page.
  const hasArea = sketchAreaRect(project) !== undefined;

  const togglePanel = (side: PanelSide) => {
    const next = { ...panels, [side]: !panels[side] };
    setPanels(next);
    savePanels(next);
  };

  // A selection whose item is gone (deleted, or undone) is dropped.
  const selection = stillExists(project, selectionRaw) ? selectionRaw : null;
  const page = viewSketch ? { w: viewSketch.widthMm, h: viewSketch.heightMm } : pageSizeMm(project.paper);
  const factor = zoomFactor(zoom, page, viewSize);
  const scale = factor * PX_PER_MM;
  // The sketch that "Export sheet or sketch" offers: the one open, being edited, or selected.
  const pictureSketch = editedSketch ?? sketchOfSelection(project, selection);
  const { panReady, panning } = useViewport(viewEl, factor, setZoom);

  const toolbar = (
    <div className="ws-toolbar">
      {inSketchOfSheet ? (
        <nav className="breadcrumb" aria-label={t('sketch.breadcrumb')}>
          <a
            className="btn"
            href={sheetHref}
            aria-label={t('sketch.backToSheetLabel')}
            data-testid="back-to-sheet"
          >
            {t('sketch.backToSheet')}
          </a>
          <a className="breadcrumb__item" href={sheetHref}>
            {project.title}
          </a>
          <span className="breadcrumb__sep" aria-hidden>
            ›
          </span>
          <span className="breadcrumb__item breadcrumb__item--current" aria-current="page">
            {viewSketch?.name ?? '—'}
          </span>
        </nav>
      ) : (
        <CommitField
          ref={titleRef}
          className="title-field__input"
          label={t('project.title.label')}
          value={project.title}
          allowEmpty={false}
          onCommit={(text) => store.commit(setTitle(text))}
        />
      )}
      <span className="ws-toolbar__info" data-testid={inSketchOfSheet ? 'sketch-size' : 'paper-info'}>
        {inSketchOfSheet
          ? viewSketch && t('sketch.size', { w: mm1(viewSketch.widthMm), h: mm1(viewSketch.heightMm) })
          : describePaper(project.paper, (o) => t(`orientation.${o}`))}
        <span className={`save-status save-status--${status.state}`} role="status" data-testid="save-status">
          {status.state === 'saved' && t('project.saved', { time: formatSince(status.at, new Date()) })}
          {status.state === 'pending' && t('project.saving')}
          {status.state === 'error' && t('project.saveError', { error: status.error })}
        </span>
      </span>
      <button
        type="button"
        className="btn btn--ghost"
        data-testid="save-now"
        title={t('project.saveNow.hint')}
        onClick={saveNow}
      >
        {t('project.saveNow')}
      </button>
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
          {typeof zoom === 'number' && !(ZOOM_PRESETS as readonly number[]).includes(zoom) && (
            <option value={String(zoom)}>{Math.round(zoom * 100)}%</option>
          )}
          {ZOOM_PRESETS.map((z) => (
            <option key={z} value={String(z)}>
              {Math.round(z * 100)}%
            </option>
          ))}
        </select>
      </label>
      <ProjectMenu
        onRename={inSketchOfSheet ? undefined : () => titleRef.current?.focus()}
        onExport={startExport}
        onExportPicture={() => startPicture('export')}
        onPrint={() => startPicture('print')}
        onClassify={startMarking}
        onSaveTemplate={startSaveTemplate}
      />
      <ClassificationDialog
        current={marking ? (project.classification ?? undefined) : null}
        onSave={(c) => store.commit(setClassification(c))}
        onClose={() => setMarking(false)}
      />
      <ExportDialog open={exporting} onExport={exportFile} onCancel={() => setExporting(false)} />
      <PictureExportDialog
        open={picturing !== false}
        mode={picturing === false ? undefined : picturing}
        project={currentProject}
        sketch={pictureSketch && { id: pictureSketch.id, name: pictureSketch.name }}
        onClassify={(c) => store.commit(setClassification(c))}
        onClose={() => setPicturing(false)}
      />
      <SaveTemplateDialog name={templateName} onSave={saveAsTemplate} onClose={() => setTemplateName(undefined)} />
    </div>
  );

  return (
    <section
      className={`workspace project-page ${panels.left ? 'workspace--left-closed' : ''} ${panels.right ? 'workspace--right-closed' : ''}`}
      data-project-id={project.id}
    >
      {slot && createPortal(toolbar, slot)}
      <Panel
        side="left"
        title={t(viewId === undefined ? 'panel.left' : 'panel.tools')}
        collapsed={panels.left}
        onToggle={() => togglePanel('left')}
      >
        {viewId === undefined ? (
          <LeftPanelBody
            project={project}
            store={store}
            selection={selection}
            onSelect={select}
            onOpen={openSketch}
            library={library}
            graphics={graphics}
            tools={
              <ToolsSection
                tool={tool}
                hint={graphicHint}
                onTool={pickTool}
                message={drawMessage}
                selectedCount={selectedObjects.length}
                idle={tool === 'select' && !editedSketch}
                editing={editedSketch && { name: editedSketch.name, onDone: leaveInPlace }}
              />
            }
          />
        ) : (
          <ToolsPanelBody
            tool={tool}
            onTool={pickTool}
            message={drawMessage}
            selectedCount={tool === 'select' ? selectedObjects.length : 0}
            hint={graphicHint}
            library={library}
            graphics={graphics}
          />
        )}
      </Panel>
      <div
        className={[
          'ws-canvas',
          panReady ? 'ws-canvas--pan-ready' : '',
          panning ? 'ws-canvas--panning' : '',
        ].join(' ')}
        ref={viewRef}
        data-testid="canvas"
        data-zoom={factor}
        onPointerDown={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).classList.contains('ws-canvas__stage')
          ) {
            select(null);
            setSelectedObjects([]);
          }
        }}
      >
        <div className="ws-canvas__stage">
          {viewId === undefined ? (
            <SheetView
              project={project}
              store={store}
              scale={scale}
              selection={selection}
              onSelect={select}
              onOpen={openSketch}
              editing={{
                sketchId: inPlaceId,
                editor,
                onEdit: editInPlace,
                onMiss: () => {
                  leaveInPlace();
                  setMissed(true);
                },
              }}
            />
          ) : viewSketch ? (
            <SketchPage
              sketch={viewSketch}
              store={store}
              scale={scale}
              editor={editor}
              onSelect={() => setSelection({ kind: 'sketch', id: viewSketch.id })}
            />
          ) : (
            <div className="ws-canvas__missing" role="alert">
              <p className="note">{t('sketch.notFound')}</p>
              <p>
                <a href={sheetHref}>{t('sketch.backToSheetLabel')}</a>
              </p>
            </div>
          )}
        </div>
      </div>
      <Panel
        side="right"
        title={t('panel.right')}
        collapsed={panels.right}
        onToggle={() => togglePanel('right')}
      >
        <RightPanelBody
          project={project}
          store={store}
          selection={selection}
          onOpen={viewId === undefined ? openSketch : undefined}
          onEdit={viewId === undefined && inPlaceId === undefined ? editInPlace : undefined}
          onDuplicate={viewId === undefined && hasArea ? duplicate : undefined}
          picked={symbol}
          activeLayerOf={activeLayerOf}
          onActiveLayer={(id, layerId) => setActiveLayers((a) => ({ ...a, [id]: layerId }))}
          drawing={
            editedSketch || (viewId === undefined && tool !== 'select')
              ? { sketch: editedSketch, tool, style, onStyle: setStyle, selectedIds: selectedObjects }
              : undefined
          }
        />
      </Panel>
    </section>
  );
}

/** What the next click does while a line or area is being drawn (its draw rule). */
function useGraphicHint(entity: string | undefined, placed: number): string | undefined {
  const symbols = useSymbolEngine(entity !== undefined);
  const rule = entity === undefined ? undefined : pointRule(entity);
  if (entity === undefined || !rule) return undefined;
  const list = symbols.status === 'ready' ? symbols.list : undefined;
  const official = list?.entity('25', entity)?.name ?? '';
  const context = list && graphicContext(list, entity);
  const name = context === undefined ? official : t('graphics.nameIn', { name: official, context });
  const role = pointRole(rule, placed, Math.max(rule.min, placed + 1));
  const next = role ? t('graphics.next', { name, n: placed + 1, role: t(`graphic.point.${role}`) }) : name;
  return pointCountFits(rule, placed) ? `${next} ${t('graphics.canFinish')}` : next;
}

const mm1 = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * Leaves the panel field that is being typed in, so its text is stored. A press on the sheet selects
 * something else before the browser moves the focus, and the field would be gone by then.
 */
function finishPanelTyping() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.matches('.panel input, .panel textarea')) el.blur();
}

/** Leaves any text field being typed in (panels, the title, sheet texts), so its text is stored. */
function finishTyping() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.matches('input, textarea')) el.blur();
}

/**
 * Ctrl+S saves now, also while typing (the text is committed first). The browser's own "save page"
 * never opens here: in this app it would store the program, not the project.
 */
function useSaveShortcut(save: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}

function stillExists(p: Project, s: Selection): boolean {
  if (!s) return true;
  if (s.kind === 'block') return s.id in p.sheet.blocks;
  if (s.kind === 'sketch') return p.sketches.some((x) => x.id === s.id);
  if (s.kind === 'phase') return p.phases.some((x) => x.id === s.id);
  if (s.kind === 'task') return p.tasks.some((x) => x.id === s.id);
  return p.sheet.frames.some((x) => x.id === s.id);
}

/** The sketch has a place on the sheet: a frame, or the whole page. */
const isOnSheet = (p: Project, id: string | undefined) =>
  id !== undefined &&
  (p.sheet.pageSketch?.sketchId === id || p.sheet.frames.some((f) => f.sketchId === id));

// ---- Panel state: view state, remembered in this browser across projects ----

type PanelsClosed = Record<PanelSide, boolean>;
const PANELS_KEY = 'endstate.workspace.panelsClosed';

function loadPanels(): PanelsClosed {
  const none = { left: false, right: false };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PANELS_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return none;
    const r = raw as Record<string, unknown>;
    return { left: r.left === true, right: r.right === true };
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
  return { ref: setEl, el, size };
}

/**
 * Ctrl+Z undo; Ctrl+Y and Ctrl+Shift+Z redo. Text fields keep their own native undo. Drop-downs,
 * sliders, colour pickers, checkboxes and radio buttons have none and keep the focus after a change: there it undoes that change.
 */
function useUndoShortcuts(store: ProjectStore) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input:not([type=range], [type=color], [type=checkbox], [type=radio]), textarea, [contenteditable="true"]')) return;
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

/**
 * Single-key tool shortcuts (V, P, L, A, Y, R, C, E, G, F, T), and Esc when nothing else took it
 * (the editors take Esc first for a shape in progress or a selection). Never while typing.
 */
function useToolShortcuts(onTool: (tool: ToolId) => void, onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, dialog, [contenteditable="true"]')) return;
      if (e.key === 'Escape') {
        onEscape();
        return;
      }
      const tool = toolForKey(e.key);
      if (!tool) return;
      onTool(tool);
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
