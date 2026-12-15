// The Layers panel (plan 3, stage 3.5): the sketch's layers and folders, top first, with the base
// level as the bottom row. Picking a layer makes it the active one, where new objects go; picking a
// folder only selects it for the buttons. Which row is picked is view state; everything else here is
// one undo step per action.
import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { COLOR_PRESETS } from '../drawing/presets';
import { LiveInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import { countLayers, MAX_LAYERS_PER_SKETCH } from '../model/integrity';
import type { Layer, LayerNode, Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { layerState } from '../canvas/objectOps';
import { ChevronIcon, EyeIcon, FolderIcon, LockIcon } from './icons';
import {
  addFolder,
  addLayer,
  deleteNode,
  duplicateLayer,
  layerLimitReached,
  moveNode,
  moveObjectsToLayer,
  patchNode,
  type NodePatch,
} from './ops';
import {
  allLayers,
  contentsOf,
  dropPlace,
  freeName,
  locate,
  placeForNew,
  stepPlace,
  visibleRows,
  type DropZone,
  type Place,
  type Row,
} from './tree';

/** The base level's row, next to the ids of layers and folders. */
const BASE = 'base';

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  /** The layer new objects go to; undefined = the base level. */
  activeLayerId: string | undefined;
  onActiveLayer: (id: string | undefined) => void;
  /** The selected objects, for "Move to layer". */
  selectedIds: readonly string[];
}

const objectCount = (n: number) => t(n === 1 ? 'layers.objectsOne' : 'layers.objects', { n });
const nameOf = (node: LayerNode) => node.name || t('layers.unnamed');

export function LayersPanel({ sketch, store, activeLayerId, onActiveLayer, selectedIds }: Props) {
  const tree = sketch.layerTree;
  const [pickedFolder, setPickedFolder] = useState<string | undefined>(undefined);
  const [renaming, setRenaming] = useState<string | undefined>(undefined);
  const [toDelete, setToDelete] = useState<LayerNode | undefined>(undefined);
  const [limitHit, setLimitHit] = useState(false);
  const [dragId, setDragId] = useState<string | undefined>(undefined);
  const [over, setOver] = useState<{ id: string; zone: DropZone } | undefined>(undefined);
  const listRef = useRef<HTMLUListElement>(null);
  // Moving a row in the page drops its focus: put it back after the change is shown.
  const focusNext = useRef<string | undefined>(undefined);
  const focusRow = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-row-name="${id}"]`)?.focus();
  useLayoutEffect(() => {
    if (focusNext.current === undefined) return;
    focusRow(focusNext.current);
    focusNext.current = undefined;
  });

  const folder = pickedFolder === undefined ? undefined : locate(tree, pickedFolder)?.node;
  const active = activeLayerId === undefined ? undefined : locate(tree, activeLayerId)?.node;
  /** What the buttons work on: the picked folder, else the active layer, else nothing (base level). */
  const picked = folder ?? active;
  const rows = visibleRows(tree);
  const full = layerLimitReached(sketch);

  const patch = (id: string, change: NodePatch) => store.commit(patchNode(sketch.id, id, change));
  const pick = (node: LayerNode | undefined) => {
    if (node?.kind === 'folder') {
      setPickedFolder(node.id);
      return;
    }
    setPickedFolder(undefined);
    onActiveLayer(node?.id);
  };
  const createLayer = () => {
    setLimitHit(full);
    if (full) return;
    const id = uuidv7();
    const name = freeName(tree, 'layer', (n) => t('layers.newName', { n }));
    if (!store.commit(addLayer(sketch.id, id, name, placeForNew(tree, picked?.id)))) return;
    setPickedFolder(undefined);
    onActiveLayer(id);
  };
  const createFolder = () => {
    const id = uuidv7();
    const name = freeName(tree, 'folder', (n) => t('layers.newFolderName', { n }));
    if (store.commit(addFolder(sketch.id, id, name, placeForNew(tree, picked?.id)))) setPickedFolder(id);
  };
  const duplicate = (layer: Layer) => {
    setLimitHit(full);
    if (full) return;
    const id = uuidv7();
    const name = t('layers.copyName', { name: nameOf(layer) });
    if (store.commit(duplicateLayer(sketch.id, layer.id, id, name))) onActiveLayer(id);
  };
  const move = (id: string, place: Place | undefined) =>
    place !== undefined && store.commit(moveNode(sketch.id, id, place));

  const onRowKey = (e: KeyboardEvent, id: string) => {
    const node = locate(tree, id)?.node;
    const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : undefined;
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (dir && e.altKey) {
      if (node && move(id, stepPlace(tree, id, dir))) focusNext.current = id;
    } else if (e.altKey) {
      return;
    } else if (dir) {
      const ids = [...rows.map((r) => r.node.id), BASE];
      const next = ids[ids.indexOf(id) + (dir === 'up' ? -1 : 1)];
      if (next) focusRow(next);
    } else if (node?.kind === 'folder' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const expanded = e.key === 'ArrowRight';
      if (node.expanded !== expanded) patch(id, { expanded });
    } else if (e.key === 'F2' && node) {
      setRenaming(id);
    } else if (e.key === 'Delete' && node) {
      setToDelete(node);
    } else {
      return;
    }
    e.preventDefault();
  };

  const endDrag = () => {
    setDragId(undefined);
    setOver(undefined);
  };
  /** Which part of a row the pointer is over; a folder's middle means "into it". */
  const zoneOf = (e: DragEvent, node: LayerNode | undefined): DropZone => {
    if (!node) return 'before';
    const r = e.currentTarget.getBoundingClientRect();
    const f = (e.clientY - r.top) / r.height;
    if (node.kind === 'layer') return f < 0.5 ? 'before' : 'after';
    return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
  };
  /** Dropping on the base level's row puts the node at the bottom of the list. */
  const placeOn = (id: string, node: LayerNode | undefined, zone: DropZone): Place | undefined =>
    node ? dropPlace(tree, id, node.id, zone) : { parentId: undefined, beforeId: undefined };
  const dropProps = (node: LayerNode | undefined) => {
    const rowId = node?.id ?? BASE;
    return {
      onDragOver: (e: DragEvent) => {
        if (dragId === undefined) return;
        const zone = zoneOf(e, node);
        if (!placeOn(dragId, node, zone)) {
          setOver(undefined);
          return;
        }
        e.preventDefault(); // Allows the drop.
        e.dataTransfer.dropEffect = 'move';
        if (over?.id !== rowId || over.zone !== zone) setOver({ id: rowId, zone });
      },
      onDrop: (e: DragEvent) => {
        if (dragId === undefined) return;
        e.preventDefault();
        move(dragId, placeOn(dragId, node, zoneOf(e, node)));
        endDrag();
      },
    };
  };
  const overClass = (id: string) => (over?.id === id ? `layer-row--drop-${over.zone}` : '');

  const row = ({ node, depth, hiddenByFolder, lockedByFolder }: Row) => {
    const name = nameOf(node);
    const isPicked = picked?.id === node.id;
    return (
      <li
        key={node.id}
        className={[
          'layer-row',
          isPicked ? 'layer-row--picked' : '',
          active?.id === node.id ? 'layer-row--active' : '',
          hiddenByFolder || !node.visible ? 'layer-row--dim' : '',
          dragId === node.id ? 'layer-row--dragged' : '',
          overClass(node.id),
        ].join(' ')}
        style={{ paddingLeft: `${Math.min(depth, 8) * 12}px` }}
        data-node-id={node.id}
        data-kind={node.kind}
        data-depth={depth}
        draggable={renaming !== node.id}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', name); // Firefox needs data to start a drag.
          setDragId(node.id);
        }}
        onDragEnd={endDrag}
        {...dropProps(node)}
      >
        {node.kind === 'folder' ? (
          <button
            type="button"
            className="layer-row__icon"
            aria-expanded={node.expanded}
            aria-label={t(node.expanded ? 'layers.collapse' : 'layers.expand', { name })}
            onClick={() => patch(node.id, { expanded: !node.expanded })}
          >
            <ChevronIcon open={node.expanded} />
          </button>
        ) : (
          <span
            className={`layer-row__tag ${node.color ? '' : 'layer-row__tag--none'}`}
            style={node.color ? { background: node.color } : undefined}
            data-testid="layer-tag"
            data-color={node.color}
          />
        )}
        {renaming === node.id ? (
          <CommitField
            className="input item-list__input"
            label={t('layers.name')}
            value={node.name}
            allowEmpty={false}
            autoFocus
            onCommit={(text) => patch(node.id, { name: text })}
            onDone={() => setRenaming(undefined)}
          />
        ) : (
          <button
            type="button"
            className="layer-row__name"
            data-row-name={node.id}
            aria-pressed={isPicked}
            title={t('layers.rowHint')}
            onClick={() => pick(node)}
            onDoubleClick={() => setRenaming(node.id)}
            onKeyDown={(e) => onRowKey(e, node.id)}
          >
            {node.kind === 'folder' && <FolderIcon />}
            <span className="layer-row__text">{name}</span>
          </button>
        )}
        <button
          type="button"
          className={`layer-row__icon ${node.visible ? '' : 'layer-row__icon--on'}`}
          aria-label={t(node.visible ? 'layers.hide' : 'layers.show', { name })}
          title={t(node.visible ? 'layers.hide' : 'layers.show', { name })}
          onClick={() => patch(node.id, { visible: !node.visible })}
        >
          <EyeIcon open={node.visible} />
        </button>
        <button
          type="button"
          className={`layer-row__icon ${node.locked ? 'layer-row__icon--on' : lockedByFolder ? '' : 'layer-row__icon--off'}`}
          aria-label={t(node.locked ? 'layers.unlock' : 'layers.lock', { name })}
          title={t(node.locked ? 'layers.unlock' : 'layers.lock', { name })}
          onClick={() => patch(node.id, { locked: !node.locked })}
        >
          <LockIcon closed={node.locked || lockedByFolder} />
        </button>
      </li>
    );
  };

  const up = picked && stepPlace(tree, picked.id, 'up');
  const down = picked && stepPlace(tree, picked.id, 'down');
  const doomed = toDelete && contentsOf(toDelete);
  return (
    // data-own-keys: arrows and Delete here are for the list, not for the selected objects.
    <div className="layers" data-own-keys>
      <p className="panel-line">
        <strong>{sketch.name}</strong>
      </p>
      <p className="panel-line" data-testid="layer-count">
        {t('panel.layers.count', { n: countLayers(tree), max: MAX_LAYERS_PER_SKETCH })}
      </p>
      <div className="layers__buttons">
        <button type="button" className="btn btn--small" onClick={createLayer}>
          {t('layers.add')}
        </button>
        <button type="button" className="btn btn--small" onClick={createFolder}>
          {t('layers.addFolder')}
        </button>
      </div>
      {limitHit && full && (
        <p className="panel-note panel-note--warn" role="alert" data-testid="layer-limit">
          {t('layers.limit', { max: MAX_LAYERS_PER_SKETCH })}
        </p>
      )}
      <ul ref={listRef} className="layers__list" aria-label={t('layers.list')}>
        {rows.map(row)}
        <li
          className={`layer-row layer-row--base ${picked ? '' : 'layer-row--picked'} ${active ? '' : 'layer-row--active'} ${overClass(BASE)}`}
          data-testid="base-row"
          {...dropProps(undefined)}
        >
          <span className="layer-row__tag layer-row__tag--none" />
          <button
            type="button"
            className="layer-row__name"
            data-row-name={BASE}
            aria-pressed={!picked}
            title={t('layers.baseHint')}
            onClick={() => pick(undefined)}
            onKeyDown={(e) => onRowKey(e, BASE)}
          >
            <span className="layer-row__text">{t('layers.base')}</span>
            <span className="item-list__tag">
              {objectCount(sketch.objects.filter((o) => o.layerId === undefined).length)}
            </span>
          </button>
        </li>
      </ul>
      <p className="panel-note" data-testid="layer-target">
        {t('layers.target', { name: active ? nameOf(active) : t('layers.base') })}
      </p>
      {picked && (
        <div className="layers__picked" role="group" aria-label={t('layers.actions', { name: nameOf(picked) })}>
          <div className="layers__buttons">
            <button type="button" className="btn btn--small" onClick={() => setRenaming(picked.id)}>
              {t('layers.rename')}
            </button>
            {picked.kind === 'layer' && (
              <button type="button" className="btn btn--small" onClick={() => duplicate(picked)}>
                {t('layers.duplicate')}
              </button>
            )}
            <button type="button" className="btn btn--small" onClick={() => setToDelete(picked)}>
              {t('layers.delete')}
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t('layers.up')}
              title={t('layers.up')}
              disabled={!up}
              onClick={() => move(picked.id, up)}
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t('layers.down')}
              title={t('layers.down')}
              disabled={!down}
              onClick={() => move(picked.id, down)}
            >
              ↓
            </button>
          </div>
          {picked.kind === 'layer' && <LayerSettings key={picked.id} layer={picked} sketchId={sketch.id} store={store} />}
        </div>
      )}
      {selectedIds.length > 0 && allLayers(tree).length > 0 && (
        <MoveToLayer sketch={sketch} store={store} selectedIds={selectedIds} />
      )}
      <ConfirmDialog
        open={toDelete !== undefined}
        title={t(toDelete?.kind === 'folder' ? 'layers.deleteFolderTitle' : 'layers.deleteLayerTitle')}
        body={
          toDelete && doomed
            ? t(toDelete.kind === 'folder' ? 'layers.deleteFolderBody' : 'layers.deleteLayerBody', {
                name: nameOf(toDelete),
                layers: doomed.layers,
                objects: toDelete.kind === 'folder' ? doomed.objects : objectCount(doomed.objects),
              })
            : ''
        }
        confirmLabel={t('layers.delete')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={() => {
          if (toDelete) store.commit(deleteNode(sketch.id, toDelete.id));
          setToDelete(undefined);
        }}
        onCancel={() => setToDelete(undefined)}
      />
    </div>
  );
}

/** Transparency and the colour tag of the active layer. */
function LayerSettings({ layer, sketchId, store }: { layer: Layer; sketchId: string; store: ProjectStore }) {
  const transparency = Math.round((1 - layer.opacity) * 100);
  const setColor = (color: string | null) => store.commit(patchNode(sketchId, layer.id, { color }));
  const swatch = (color: string) => t('layers.tagSwatch', { color });
  return (
    <>
      <label className="style-slider">
        <span>{t('style.transparency')}</span>
        <LiveInput
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label={t('style.transparencyOf', { name: nameOf(layer) })}
          value={transparency}
          onLive={(v) =>
            store.preview(patchNode(sketchId, layer.id, { opacity: (100 - Number(v)) / 100 }))
          }
          onEnd={() => store.endGesture()}
        />
        <output>{transparency} %</output>
      </label>
      <div className="swatches" role="group" aria-label={t('layers.tag')} title={t('layers.tagHint')}>
        <button
          type="button"
          className="swatch swatch--none"
          aria-label={swatch(t('style.none'))}
          title={t('style.none')}
          aria-pressed={layer.color === undefined}
          onClick={() => setColor(null)}
        />
        {COLOR_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            className="swatch"
            aria-label={swatch(t(`color.${p.key}`))}
            title={t(`color.${p.key}`)}
            aria-pressed={layer.color === p.color}
            style={{ background: p.color }}
            onClick={() => setColor(p.color)}
          />
        ))}
      </div>
    </>
  );
}

/** Assigns the selected objects to another layer (§8.5). Hidden and locked layers refuse them. */
function MoveToLayer({
  sketch,
  store,
  selectedIds,
}: {
  sketch: Sketch;
  store: ProjectStore;
  selectedIds: readonly string[];
}) {
  const ids = new Set(selectedIds);
  const on = new Set(sketch.objects.filter((o) => ids.has(o.id)).map((o) => o.layerId ?? BASE));
  const value = on.size === 1 ? [...on][0] : 'mixed';
  const label = t('layers.moveTo', { n: selectedIds.length });
  return (
    <label className="props__field">
      <span>{label}</span>
      <select
        className="input"
        aria-label={label}
        data-testid="move-to-layer"
        value={value}
        onChange={(e) => {
          const to = e.target.value === BASE ? undefined : e.target.value;
          store.commit(moveObjectsToLayer(sketch.id, selectedIds, to));
        }}
      >
        {value === 'mixed' && (
          <option value="mixed" disabled>
            {t('layers.moveMixed')}
          </option>
        )}
        {allLayers(sketch.layerTree).map((l) => {
          const state = layerState(sketch.layerTree, l.id);
          const blocked = !state?.visible ? 'layers.optionHidden' : state.locked ? 'layers.optionLocked' : undefined;
          return (
            <option key={l.id} value={l.id} disabled={blocked !== undefined}>
              {blocked ? t(blocked, { name: nameOf(l) }) : nameOf(l)}
            </option>
          );
        })}
        <option value={BASE}>{t('layers.base')}</option>
      </select>
    </label>
  );
}
