// The workspace's side panels (wireframe screen 1). Sections that later phases build
// show a note naming that phase; nothing here is a button that does nothing.
import { useState, type ReactNode } from 'react';
import { t } from '../i18n/t';
import type { Project, Sketch } from '../model/schema';
import { blocksOf, type BlockNode } from '../model/template';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { useHoverHelp } from '../shell/HoverHelp';
import { uuidv7 } from '../model/ids';
import { isClipped, newFrameRect, nextSketchName, sketchAreaRect, visibleFrameRect } from '../sheet/frames';
import { layoutSheet, type Rect } from '../sheet/layout';
import {
  addFrame,
  addPageSketch,
  canDeleteSketch,
  deleteSketch,
  renameSketch,
  setFrameRect,
  setLabel,
} from '../sheet/ops';
import type { Selection } from '../sheet/SheetView';
import { defaultHeading, HEADING_KEYS, headingOf, TASK_COLUMNS } from '../sheet/taskLayout';
import { useCutTexts } from '../sheet/useBlockTexts';
import { useTaskTable } from '../sheet/useTaskTable';
import { ObjectStyle, type DrawingPanel } from '../drawing/ObjectStyle';
import type { NewSymbol } from '../canvas/objectOps';
import { TOOLS, type ToolId } from '../canvas/tools';
import { GraphicDetails } from '../graphics/GraphicDetails';
import { LayersPanel } from '../layers/LayersPanel';
import { SymbolDetails } from '../library/SymbolDetails';
import { PhaseDetails, SketchPhases } from '../planning/PhaseDetails';
import { PhasesPanel } from '../planning/PhasesPanel';
import { TaskDetails } from '../planning/TaskDetails';
import { TasksPanel } from '../planning/TasksPanel';
import { linePositions } from '../planning/lines';
import { setPhaseLine } from '../planning/ops';
import { gapShare, lineMm, lineShare, projectLineGeometry } from '../sheet/lineLayout';
import { CUSTOM_MAX_MM, pageSizeMm } from '../model/paper';

export type PanelSide = 'left' | 'right';

export function Panel({
  side,
  title,
  collapsed,
  onToggle,
  children,
}: {
  side: PanelSide;
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = `panel-${side}`;
  return (
    <aside
      className={`panel panel--${side} ${collapsed ? 'panel--collapsed' : ''}`}
      aria-label={title}
      data-testid={id}
    >
      <button
        type="button"
        className="panel__toggle"
        aria-expanded={!collapsed}
        aria-controls={`${id}-body`}
        aria-label={t(collapsed ? 'panel.show' : 'panel.hide', { panel: title })}
        title={t(collapsed ? 'panel.show' : 'panel.hide', { panel: title })}
        onClick={onToggle}
      >
        <span className="panel__toggle-icon" aria-hidden>
          {toggleIcon(side, collapsed)}
        </span>
        <span className="panel__toggle-text">{title}</span>
      </button>
      {!collapsed && (
        <div className="panel__body" id={`${id}-body`}>
          {children}
        </div>
      )}
    </aside>
  );
}

function toggleIcon(side: PanelSide, collapsed: boolean): string {
  if (side === 'left') return collapsed ? '›' : '‹';
  return collapsed ? '‹' : '›';
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="panel-section" data-testid={testId}>
      <h3 className="panel-section__title">{title}</h3>
      {children}
    </section>
  );
}

// ---- The parts of the left panel that fold: remembered in this browser ----

type FoldKey = 'drawing' | 'library' | 'graphics';
const FOLD_KEY = 'endstate.workspace.sections';
const FOLD_DEFAULT: Readonly<Record<FoldKey, boolean>> = { drawing: true, library: true, graphics: false };

function loadFolds(): Record<FoldKey, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(FOLD_KEY) ?? 'null') as Partial<Record<FoldKey, unknown>> | null;
    const open = (k: FoldKey) => (typeof raw?.[k] === 'boolean' ? (raw[k] as boolean) : FOLD_DEFAULT[k]);
    return { drawing: open('drawing'), library: open('library'), graphics: open('graphics') };
  } catch {
    return { ...FOLD_DEFAULT };
  }
}

function useFold(key: FoldKey): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => loadFolds()[key]);
  return [
    open,
    (next) => {
      setOpen(next);
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify({ ...loadFolds(), [key]: next }));
      } catch {
        // Storage full or blocked: it still folds, it is just not remembered.
      }
    },
  ];
}

/** A section whose title opens and closes it. Its content stays in place, so nothing typed is lost. */
function Fold({
  title,
  open,
  onOpen,
  children,
}: {
  title: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      className="panel-fold"
      open={open}
      onToggle={(e) => {
        // Not the toggle of a list inside it.
        if (e.target === e.currentTarget && e.currentTarget.open !== open) onOpen(e.currentTarget.open);
      }}
    >
      <summary className="panel-fold__summary">
        <h3 className="panel-section__title">{title}</h3>
      </summary>
      {children}
    </details>
  );
}

// ---- Left: sketches, phases, tasks, symbol library ----

/** The sketch ids whose frame is clipped by the sketch area. */
function clippedSketches(project: Project, area: Rect | undefined): Set<string> {
  if (!area) return new Set();
  return new Set(project.sheet.frames.filter((f) => isClipped(f, area)).map((f) => f.sketchId));
}

export function LeftPanelBody({
  project,
  store,
  selection,
  onSelect,
  onOpen,
  tools,
  library,
  graphics,
}: {
  project: Project;
  store: ProjectStore;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onOpen: (sketchId: string) => void;
  /** The drawing tools (decision 24: drawing also works on the sheet). */
  tools?: ReactNode;
  library?: ReactNode;
  /** Picking a line or area to draw. */
  graphics?: ReactNode;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Sketch | null>(null);
  const selectedSketch = sketchOfSelection(project, selection)?.id;
  const pageId = project.sheet.pageSketch?.sketchId;
  const pageSketch = project.sketches.find((s) => s.id === pageId);
  const area = sketchAreaRect(project);
  const clipped = clippedSketches(project, area);

  const addSketch = () => {
    if (!area) return;
    const ids = { frameId: uuidv7(), sketchId: uuidv7() };
    const rect = newFrameRect(area, project.sheet.frames.length);
    if (store.commit(addFrame(ids, nextSketchName(project.sketches), rect))) {
      onSelect({ kind: 'frame', id: ids.frameId });
    }
  };
  const addPage = () => {
    const id = uuidv7();
    if (store.commit(addPageSketch(id, nextSketchName(project.sketches)))) onSelect({ kind: 'sketch', id });
  };
  const deletingPage = toDelete !== null && toDelete.id === pageId;

  return (
    <>
      {tools}
      {library && <LibrarySection>{library}</LibrarySection>}
      {graphics && <GraphicsSection>{graphics}</GraphicsSection>}
      <Section title={t('panel.sketches')} testId="sketch-list">
        {project.sketches.length === 0 ? (
          <p className="panel-note">{t('panel.sketches.empty')}</p>
        ) : (
          <ul className="item-list">
            {project.sketches.map((s) => (
              <li
                key={s.id}
                className={`item-list__row ${selectedSketch === s.id ? 'item-list__row--selected' : ''}`}
              >
                {renaming === s.id ? (
                  <CommitField
                    className="input item-list__input"
                    label={t('panel.sketches.name')}
                    value={s.name}
                    allowEmpty={false}
                    autoFocus
                    onCommit={(name) => store.commit(renameSketch(s.id, name))}
                    onDone={() => setRenaming(null)}
                  />
                ) : (
                  <button
                    type="button"
                    className="item-list__name"
                    aria-pressed={selectedSketch === s.id}
                    onClick={() => onSelect({ kind: 'sketch', id: s.id })}
                    onDoubleClick={() => setRenaming(s.id)}
                  >
                    {s.name || t('panel.sketches.unnamed')}
                    {s.id === pageId && <span className="item-list__tag">{t('panel.sketches.page')}</span>}
                    {clipped.has(s.id) && (
                      <span className="item-list__tag item-list__tag--warning">
                        {t('panel.sketches.clipped')}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost btn--small"
                  aria-label={t('panel.sketches.openOne', { name: s.name })}
                  onClick={() => onOpen(s.id)}
                >
                  {t('panel.sketches.open')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--small"
                  aria-label={t('panel.sketches.renameOne', { name: s.name })}
                  onClick={() => setRenaming(s.id)}
                >
                  {t('panel.sketches.rename')}
                </button>
                {canDeleteSketch(project, s.id) && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    aria-label={t('panel.sketches.deleteOne', { name: s.name })}
                    onClick={() => setToDelete(s)}
                  >
                    {t('panel.sketches.delete')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="panel-actions">
          {area && (
            <button type="button" className="btn" title={t('panel.sketches.addHint')} onClick={addSketch}>
              {t('panel.sketches.add')}
            </button>
          )}
          {project.mode === 'planningSheet' &&
            (pageSketch ? (
              <button type="button" className="btn btn--ghost" onClick={() => setToDelete(pageSketch)}>
                {t('panel.sketches.removePage')}
              </button>
            ) : (
              <button type="button" className="btn" title={t('panel.sketches.addPageHint')} onClick={addPage}>
                {t('panel.sketches.addPage')}
              </button>
            ))}
        </div>
      </Section>
      <Section title={t('panel.phases')} testId="phases">
        <PhasesPanel
          project={project}
          store={store}
          selectedId={selection?.kind === 'phase' ? selection.id : undefined}
          onSelect={(id) => onSelect({ kind: 'phase', id })}
        />
      </Section>
      <Section title={t('panel.tasks')} testId="tasks">
        <TasksPanel
          project={project}
          store={store}
          selectedId={selection?.kind === 'task' ? selection.id : undefined}
          onSelect={(id) => onSelect({ kind: 'task', id })}
        />
      </Section>
      <ConfirmDialog
        open={toDelete !== null}
        title={t(deletingPage ? 'panel.sketches.deletePageTitle' : 'panel.sketches.deleteTitle')}
        body={t(deletingPage ? 'panel.sketches.deletePageBody' : 'panel.sketches.deleteBody', {
          name: toDelete?.name ?? '',
        })}
        confirmLabel={t('panel.sketches.delete')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={() => {
          if (toDelete) store.commit(deleteSketch(toDelete.id));
          setToDelete(null);
        }}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}

// ---- Left: the drawing tools; in a sketch opened full-size also the symbol library (screen 2) ----

interface ToolsProps {
  tool: ToolId;
  onTool: (tool: ToolId) => void;
  /** A refusal (e.g. the active layer is locked). */
  message?: string | undefined;
  /** What the next click does, for a line or area being drawn. */
  hint?: string | undefined;
  /** How many objects are selected (shown with the Select tool). */
  selectedCount?: number;
  /** On the sheet, with the Select tool and no sketch being edited: objects cannot be selected. */
  idle?: boolean;
  /** The sketch being edited in place on the sheet. */
  editing?: { name: string; onDone: () => void } | undefined;
}

function LibrarySection({ children }: { children: ReactNode }) {
  const [open, setOpen] = useFold('library');
  return (
    <section className="panel-section" data-testid="library">
      <Fold title={t('panel.library')} open={open} onOpen={setOpen}>
        {children}
      </Fold>
    </section>
  );
}

/** Closed until it is wanted: the list is long. Its list is only made when first opened. */
function GraphicsSection({ children }: { children: ReactNode }) {
  const [open, setOpen] = useFold('graphics');
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <section className="panel-section" data-testid="graphics">
      <Fold title={t('graphics.section')} open={open} onOpen={setOpen}>
        {opened && children}
      </Fold>
    </section>
  );
}

export function ToolsPanelBody({
  library,
  graphics,
  ...props
}: ToolsProps & { library?: ReactNode; graphics?: ReactNode }) {
  return (
    <>
      <ToolsSection {...props} />
      {library && <LibrarySection>{library}</LibrarySection>}
      {graphics && <GraphicsSection>{graphics}</GraphicsSection>}
    </>
  );
}

export function ToolsSection({
  tool,
  onTool,
  message,
  hint,
  selectedCount = 0,
  idle = false,
  editing,
}: ToolsProps) {
  const [open, setOpen] = useFold('drawing');
  // How a tool works is in the card over its button. In view stays what changes while drawing, and the
  // hint of the two tools that have no button here.
  const note = message ?? hint ?? (tool === 'symbol' || tool === 'graphic' ? t(`tool.hint.${tool}`) : undefined);
  const status = note !== undefined && (
    <p className={message ? 'panel-note panel-note--warn' : 'panel-note'} role="status" data-testid="tool-hint">
      {note}
    </p>
  );
  const { helpFor, help } = useHoverHelp((id) => {
    const of = TOOLS.find((x) => x.id === id);
    if (!of) return null;
    return (
      <div className="symbol-info">
        <p className="symbol-info__name">{t('tool.button', { name: t(`tool.${of.id}`), key: of.key })}</p>
        {of.id === 'select' && idle && <p>{t('tool.hint.sheet')}</p>}
        <p>{t(`tool.hint.${of.id}`)}</p>
        {of.id !== 'select' && <p className="symbol-info__note">{t('tool.style')}</p>}
      </div>
    );
  });
  return (
    <section className="panel-section" data-testid="tools">
      {editing && (
        <p className="tools-editing" data-testid="editing-sketch">
          <span>{t('tool.editing', { name: editing.name })}</span>
          <button
            type="button"
            className="btn btn--small"
            title={t('tool.editingDoneHint')}
            onClick={editing.onDone}
          >
            {t('tool.editingDone')}
          </button>
        </p>
      )}
      <Fold title={t('panel.drawing')} open={open} onOpen={setOpen}>
      <div className="tool-bar" role="toolbar" aria-label={t('panel.tools.bar')}>
        {TOOLS.map(({ id, key }) => {
          const name = t(`tool.${id}`);
          return (
            <button
              key={id}
              type="button"
              className={`btn tool-bar__tool ${tool === id ? 'tool-bar__tool--active' : ''}`}
              aria-pressed={tool === id}
              {...helpFor(id)}
              data-tool={id}
              onClick={() => onTool(id)}
            >
              <span className="tool-bar__name">{name}</span>
              <kbd className="tool-bar__key">{key}</kbd>
            </button>
          );
        })}
      </div>
      {help}
      {open && status}
      {tool === 'select' && !idle && (
        <p className="panel-note" data-testid="selection-count">
          {selectedCount === 0
            ? t('select.none')
            : t(selectedCount === 1 ? 'select.one' : 'select.many', { n: selectedCount })}
        </p>
      )}
      </Fold>
      {/* Closed, it still says why nothing can be drawn and what the next click does. */}
      {!open && status}
    </section>
  );
}

// ---- Right: properties, layers, symbol details ----

/** The sketch a selection is about: the sketch itself, or the sketch a frame shows. */
export function sketchOfSelection(project: Project, selection: Selection): Sketch | undefined {
  if (selection?.kind === 'sketch') return project.sketches.find((s) => s.id === selection.id);
  if (selection?.kind === 'frame') {
    const f = project.sheet.frames.find((x) => x.id === selection.id);
    return f && project.sketches.find((s) => s.id === f.sketchId);
  }
  return undefined;
}

const mm = (n: number) => (Math.round(n * 10) / 10).toString();

export function RightPanelBody({
  project,
  store,
  selection,
  onOpen,
  onEdit,
  onDuplicate,
  drawing,
  picked,
  activeLayerOf,
  onActiveLayer,
}: {
  project: Project;
  store: ProjectStore;
  selection: Selection;
  /** While a sketch is edited, or a drawing tool is picked: the style of the selected objects, or of new ones. */
  drawing?: DrawingPanel | undefined;
  /** The symbol picked in the library. */
  picked?: NewSymbol | undefined;
  /** Opens a sketch full-size; left out when a sketch is already open. */
  onOpen?: ((sketchId: string) => void) | undefined;
  /** Edits a sketch in place on the sheet; left out where that is not possible. */
  onEdit?: ((sketchId: string) => void) | undefined;
  /** Copies a sketch into a new frame; left out where no frame can be placed. */
  onDuplicate?: ((sketchId: string) => void) | undefined;
  /** The layer new objects in a sketch go to; undefined = the base level. View state, per sketch. */
  activeLayerOf: (sketch: Sketch) => string | undefined;
  onActiveLayer: (sketchId: string, layerId: string | undefined) => void;
}) {
  const sketch = sketchOfSelection(project, selection);
  const properties = (
    <Properties
      project={project}
      store={store}
      selection={selection}
      onOpen={onOpen}
      onEdit={onEdit}
      onDuplicate={onDuplicate}
    />
  );
  return (
    <>
      <Section title={t('panel.properties')} testId="properties">
        {drawing ? (
          <ObjectStyle store={store} drawing={drawing}>
            {properties}
          </ObjectStyle>
        ) : (
          properties
        )}
      </Section>
      <Section title={t('panel.layers')} testId="layers">
        {sketch ? (
          <LayersPanel
            key={sketch.id}
            sketch={sketch}
            store={store}
            activeLayerId={activeLayerOf(sketch)}
            onActiveLayer={(id) => onActiveLayer(sketch.id, id)}
            selectedIds={
              drawing?.sketch?.id === sketch.id && drawing.tool === 'select' ? drawing.selectedIds : []
            }
          />
        ) : (
          <p className="panel-note">{t('panel.layers.none')}</p>
        )}
      </Section>
      <Section title={t('panel.symbol')} testId="symbol-details">
        <GraphicDetails
          store={store}
          sketch={drawing?.sketch}
          selectedIds={drawing?.tool === 'select' ? drawing.selectedIds : []}
        >
          <SymbolDetails
            store={store}
            sketch={drawing?.sketch}
            selectedIds={drawing?.tool === 'select' ? drawing.selectedIds : []}
            picked={picked}
          />
        </GraphicDetails>
      </Section>
    </>
  );
}

function Properties({
  project,
  store,
  selection,
  onOpen,
  onEdit,
  onDuplicate,
}: {
  project: Project;
  store: ProjectStore;
  selection: Selection;
  onOpen?: ((sketchId: string) => void) | undefined;
  onEdit?: ((sketchId: string) => void) | undefined;
  onDuplicate?: ((sketchId: string) => void) | undefined;
}) {
  const sketchButtons = (sketchId: string, shownOnSheet = true) => (
    <>
      {onEdit && shownOnSheet && (
        <button type="button" className="btn" onClick={() => onEdit(sketchId)}>
          {t('props.edit')}
        </button>
      )}
      {onOpen && (
        <button type="button" className="btn" onClick={() => onOpen(sketchId)}>
          {t('props.open')}
        </button>
      )}
      {onDuplicate && (
        <button
          type="button"
          className="btn"
          title={t('props.duplicateHint')}
          onClick={() => onDuplicate(sketchId)}
        >
          {t('props.duplicate')}
        </button>
      )}
    </>
  );
  if (selection?.kind === 'block') {
    const block = blocksOf(project.sheet.template).find((b) => b.id === selection.id);
    if (!block) return null;
    const rect = layoutSheet(
      project.sheet.template,
      project.sheet.splitSizes,
      pageSizeMm(project.paper),
    ).blocks.find((b) => b.block.id === block.id)?.rect;
    const keys = block.kind === 'fields' ? (block.fields ?? []).map((f) => f.labelKey) : [block.labelKey];
    return (
      <div className="props">
        <p className="panel-line">{t(`block.kind.${block.kind}`)}</p>
        {rect && <p className="panel-line">{t('props.size', { w: mm(rect.w), h: mm(rect.h) })}</p>}
        <TextCut project={project} block={block} />
        {keys.map((key) =>
          key === undefined ? null : (
            <label key={key} className="props__field">
              <span>{t('props.label', { name: project.sheet.template.labels[key] ?? key })}</span>
              <CommitField
                className="input"
                label={t('props.label', { name: project.sheet.template.labels[key] ?? key })}
                value={project.sheet.labels[key] ?? ''}
                allowEmpty={false}
                onCommit={(text) => store.commit(setLabel(key, text))}
              />
            </label>
          ),
        )}
        {block.kind === 'tasks' && rect && (
          <TasksBlock project={project} store={store} block={block} rect={rect} />
        )}
        {block.kind === 'timeline' && <p className="panel-note">{t('props.timelineBlock')}</p>}
      </div>
    );
  }

  if (selection?.kind === 'phase') {
    const phase = project.phases.find((p) => p.id === selection.id);
    if (!phase) return null;
    const g = projectLineGeometry(project);
    const at = linePositions(project.phases)[project.phases.indexOf(phase)] ?? 0;
    return (
      <>
        <PhaseDetails key={phase.id} project={project} store={store} phase={phase} />
        <div className="props props--phase-line" data-testid="phase-line">
          {g ? (
            <>
              <NumberField
                name={t('props.phaseLine')}
                value={lineMm(at, g)}
                side={false}
                onCommit={(v) => store.commit(setPhaseLine(phase.id, lineShare(v, g), gapShare(g)))}
              />
              <p className="panel-note">{t('props.phaseLineNote')}</p>
            </>
          ) : (
            <p className="panel-note">{t('props.phaseLineNone')}</p>
          )}
        </div>
      </>
    );
  }

  if (selection?.kind === 'task') {
    const task = project.tasks.find((x) => x.id === selection.id);
    return task ? <TaskDetails key={task.id} project={project} store={store} task={task} /> : null;
  }

  if (selection?.kind === 'frame') {
    const frame = project.sheet.frames.find((f) => f.id === selection.id);
    if (!frame) return null;
    const shown = project.sketches.find((s) => s.id === frame.sketchId);
    const fields = [
      ['x', t('props.x')],
      ['y', t('props.y')],
      ['w', t('props.w')],
      ['h', t('props.h')],
    ] as const;
    const area = sketchAreaRect(project);
    return (
      <div className="props">
        <p className="panel-line">
          <strong>{shown?.name}</strong>
        </p>
        <div className="props--grid">
          {fields.map(([key, name]) => (
            <NumberField
              key={key}
              name={name}
              value={frame[key]}
              side={key === 'w' || key === 'h'}
              onCommit={(v) => store.commit(setFrameRect(frame.id, { [key]: v }))}
            />
          ))}
        </div>
        {area && isClipped(frame, area) && (
          <p className="panel-line panel-line--warning" data-testid="frame-clipped">
            {t('props.clipped')}
          </p>
        )}
        {sketchButtons(frame.sketchId, area && visibleFrameRect(frame, area) !== undefined)}
        {shown && <SketchPhases project={project} store={store} sketch={shown} />}
      </div>
    );
  }

  const sketch = sketchOfSelection(project, selection);
  if (sketch) {
    const isPage = project.sheet.pageSketch?.sketchId === sketch.id;
    return (
      <div className="props">
        <label className="props__field">
          <span>{t('panel.sketches.name')}</span>
          <CommitField
            className="input"
            label={t('panel.sketches.name')}
            value={sketch.name}
            allowEmpty={false}
            onCommit={(name) => store.commit(renameSketch(sketch.id, name))}
          />
        </label>
        <p className="panel-line">{t('props.size', { w: mm(sketch.widthMm), h: mm(sketch.heightMm) })}</p>
        {isPage && <p className="panel-line">{t('props.pageSketch')}</p>}
        {sketchButtons(sketch.id)}
        <SketchPhases project={project} store={store} sketch={sketch} />
      </div>
    );
  }
  return <p className="panel-note">{t('props.none')}</p>;
}

/** Says which text of a block is cut off at its edge (stage 9.5). */
function TextCut({ project, block }: { project: Project; block: BlockNode }) {
  const cut = useCutTexts(project).filter((x) => x.blockId === block.id);
  if (cut.length === 0) return null;
  const names = cut.map((x) => project.sheet.labels[x.labelKey ?? ''] ?? '').join(', ');
  return (
    <p className="panel-line panel-line--warning" data-testid="props-text-cut">
      {block.kind === 'fields' ? t('props.fieldsCut', { names }) : t('props.textCut')}
    </p>
  );
}

/** The block with the table of tasks: the column headings, and how many tasks do not fit. */
function TasksBlock({
  project,
  store,
  block,
  rect,
}: {
  project: Project;
  store: ProjectStore;
  block: BlockNode;
  rect: Rect;
}) {
  const { missing } = useTaskTable(project, block, rect).table;
  return (
    <>
      {missing > 0 && (
        <p className="panel-line panel-line--warning" data-testid="props-tasks-missing">
          {t(missing === 1 ? 'props.taskMissing' : 'props.tasksMissing', { n: missing })}
        </p>
      )}
      {TASK_COLUMNS.map((column) => {
        const name = t('props.heading', { name: defaultHeading(column) });
        return (
          <label key={column} className="props__field">
            <span>{name}</span>
            <CommitField
              className="input"
              label={name}
              value={headingOf(project.sheet.labels, column)}
              allowEmpty={false}
              onCommit={(text) => store.commit(setLabel(HEADING_KEYS[column], text))}
            />
          </label>
        );
      })}
    </>
  );
}

/** A number in mm. A side must be above 0 and at most 5080 mm; a bad entry is refused, with a message. */
function NumberField({
  name,
  value,
  side,
  onCommit,
}: {
  name: string;
  value: number;
  side: boolean;
  onCommit: (v: number) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <label className="props__field">
      <span>{name}</span>
      <CommitField
        className="input"
        label={name}
        value={mm(value)}
        onCommit={(text) => {
          const v = Number(text.replace(',', '.'));
          if (!Number.isFinite(v) || text === '' || (side && (v <= 0 || v > CUSTOM_MAX_MM))) {
            setError(t(side ? 'props.sideError' : 'props.numberError'));
            return;
          }
          setError(null);
          if (v !== value) onCommit(v);
        }}
      />
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
