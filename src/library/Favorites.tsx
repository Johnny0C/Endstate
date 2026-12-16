// The favourites in the symbol library (plan 4, stage 4.6): picking one makes it the symbol that is placed
// next, with all its fields and its size. One that the standard does not allow (or that cannot be read) is
// shown with the reason; it can be renamed or deleted, but not picked.
import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import type { NewSymbol } from '../canvas/objectOps';
import { t } from '../i18n/t';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { getDb } from '../storage/db';
import {
  addFavorite,
  deleteFavorite,
  moveFavorite,
  renameFavorite,
  type Favorite,
} from '../storage/favorites';
import type { CodeList } from '../symbols/codelist';
import type { SymbolEngine } from '../symbols/engine';
import { sidcToString } from '../symbols/sidc';
import { validateSymbol, type SymbolConfig } from '../symbols/validate';
import { SymbolPreview } from './SymbolPreview';
import { useFavorites } from './useFavorites';

const sameSymbol = (a: NewSymbol, b: NewSymbol) => a.sizeMm === b.sizeMm && keyOf(a.config) === keyOf(b.config);
const keyOf = ({ sidc, modifiers, rotation }: SymbolConfig) =>
  JSON.stringify([sidcToString(sidc), Object.entries(modifiers).sort(), rotation ?? 0]);

/** Why a favourite cannot be used, or undefined. */
function problemOf(list: CodeList, { symbol }: Favorite): string | undefined {
  if (!symbol) return t('favorites.damaged');
  const issues = validateSymbol(list, symbol.config);
  return issues.length ? issues.map((i) => t(i.message, i.params)).join(' ') : undefined;
}

interface Props {
  list: CodeList;
  engine: SymbolEngine;
  /** The symbol in the library. */
  symbol: NewSymbol;
  onPick: (symbol: NewSymbol) => void;
  onPlace: () => void;
  onDragStart: (e: DragEvent, symbol: NewSymbol) => void;
  onDragEnd: () => void;
  open: boolean;
  onOpen: (open: boolean) => void;
}

export function Favorites(props: Props) {
  const { list, engine, symbol, onPick, onPlace, onDragStart, onDragEnd, open, onOpen } = props;
  const state = useFavorites();
  const favorites = state.status === 'ready' ? state.favorites : [];
  // The row the buttons work on. One that cannot be used can be chosen here, but is never picked.
  const [chosenId, setChosenId] = useState<string | undefined>(undefined);
  const [renaming, setRenaming] = useState<string | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Favorite | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  // Moving a row in the page drops its focus: put it back after the change is shown.
  const focusNext = useRef<string | undefined>(undefined);
  const focusRow = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-favorite-row="${id}"]`)?.focus();
  useLayoutEffect(() => {
    if (focusNext.current === undefined) return;
    focusRow(focusNext.current);
    focusNext.current = undefined;
  }, [state]);

  const write = (change: Promise<unknown>) => {
    change.then(
      () => setFailed(false),
      (e: unknown) => {
        console.error('The favourites could not be saved:', e);
        setFailed(true);
      },
    );
  };
  const move = (id: string, direction: 'up' | 'down') => {
    if (id === (direction === 'up' ? favorites[0] : favorites.at(-1))?.id) return;
    focusNext.current = id;
    write(moveFavorite(getDb(), id, direction));
  };
  const nameOf = (f: Favorite) => f.name || t('layers.unnamed');

  const onKey = (e: KeyboardEvent, f: Favorite) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    const direction = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : undefined;
    if (direction && e.altKey) {
      move(f.id, direction);
    } else if (e.altKey) {
      return;
    } else if (direction) {
      const next = favorites[favorites.indexOf(f) + (direction === 'up' ? -1 : 1)];
      if (next) focusRow(next.id);
    } else if (e.key === 'F2' && f.symbol) {
      setChosenId(f.id);
      setRenaming(f.id);
    } else if (e.key === 'Delete') {
      setToDelete(f);
    } else {
      return;
    }
    e.preventDefault();
  };

  const row = (f: Favorite) => {
    const problem = problemOf(list, f);
    const usable = problem === undefined ? f.symbol : undefined;
    const entity = f.symbol && list.entity(f.symbol.config.sidc.symbolSet, f.symbol.config.sidc.entity);
    const picture = (
      <span className="lib-tile__picture">
        {f.symbol && <SymbolPreview drawing={engine.drawing(f.symbol.config)} />}
      </span>
    );
    if (renaming === f.id) {
      return (
        <li key={f.id} className="lib-tile lib-tile--row">
          {picture}
          <CommitField
            className="input"
            label={t('favorites.name')}
            value={f.name}
            allowEmpty={false}
            autoFocus
            onCommit={(name) => write(renameFavorite(getDb(), f.id, name))}
            onDone={() => setRenaming(undefined)}
          />
        </li>
      );
    }
    return (
      <li key={f.id}>
        <button
          type="button"
          className={`lib-tile lib-tile--row ${usable && sameSymbol(usable, symbol) ? 'lib-tile--picked' : ''} ${usable ? '' : 'lib-tile--unusable'} ${chosenId === f.id ? 'lib-tile--chosen' : ''}`}
          aria-pressed={!!usable && sameSymbol(usable, symbol)}
          data-testid="favorite"
          data-favorite-row={f.id}
          data-usable={usable !== undefined}
          draggable={usable !== undefined}
          onClick={() => {
            setChosenId(f.id);
            if (usable) onPick(usable);
          }}
          onDoubleClick={() => usable && onPlace()}
          onDragStart={(e) => usable && onDragStart(e, usable)}
          onDragEnd={onDragEnd}
          onKeyDown={(e) => onKey(e, f)}
        >
          {picture}
          <span className="lib-tile__text">
            <span className="lib-tile__name">{nameOf(f)}</span>
            {entity && entity.name !== f.name && <span className="lib-tile__path">{entity.name}</span>}
            {problem !== undefined && (
              <span className="lib-tile__problem">{t('favorites.unusable', { problem })}</span>
            )}
          </span>
        </button>
      </li>
    );
  };

  const chosen = favorites.find((f) => f.id === chosenId);
  const at = chosen ? favorites.indexOf(chosen) : -1;
  return (
    // data-own-keys: arrows and Delete here are for the list, not for the selected objects.
    <details
      className="symbol-about"
      data-testid="favorites"
      data-own-keys
      open={open}
      onToggle={(e) => e.currentTarget.open !== open && onOpen(e.currentTarget.open)}
    >
      <summary>{t('favorites.title', { n: favorites.length })}</summary>
      {state.status === 'failed' && <p className="panel-note panel-note--warn">{t('favorites.loadFailed')}</p>}
      {failed && (
        <p className="panel-note panel-note--warn" role="alert">
          {t('favorites.saveFailed')}
        </p>
      )}
      {state.status === 'ready' && favorites.length === 0 && (
        <p className="panel-note">{t('favorites.empty')}</p>
      )}
      {favorites.length > 0 && (
        <ul ref={listRef} className="lib-favorites" aria-label={t('favorites.list')}>
          {favorites.map(row)}
        </ul>
      )}
      {chosen && (
        <div
          className="layers__buttons"
          role="group"
          aria-label={t('favorites.actions', { name: nameOf(chosen) })}
        >
          <button
            type="button"
            className="btn btn--small"
            disabled={!chosen.symbol}
            onClick={() => setRenaming(chosen.id)}
          >
            {t('layers.rename')}
          </button>
          <button type="button" className="btn btn--small" onClick={() => setToDelete(chosen)}>
            {t('layers.delete')}
          </button>
          {(['up', 'down'] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              className="btn btn--small"
              aria-label={t(`layers.${direction}`)}
              title={t(`layers.${direction}`)}
              disabled={direction === 'up' ? at === 0 : at === favorites.length - 1}
              onClick={() => write(moveFavorite(getDb(), chosen.id, direction))}
            >
              {direction === 'up' ? '↑' : '↓'}
            </button>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={toDelete !== undefined}
        title={t('favorites.deleteTitle')}
        body={toDelete ? t('favorites.deleteBody', { name: nameOf(toDelete) }) : ''}
        confirmLabel={t('layers.delete')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={() => {
          if (toDelete) write(deleteFavorite(getDb(), toDelete.id));
          setToDelete(undefined);
        }}
        onCancel={() => setToDelete(undefined)}
      />
    </details>
  );
}

/**
 * "Save as favourite": asks for a name, with the symbol's own name and designation filled in. For the
 * symbol in the library, and in Symbol details for a placed one. Not for one that breaks a rule.
 */
export function SaveFavorite({
  list,
  symbol,
  onSaved,
}: {
  list: CodeList;
  symbol: NewSymbol;
  onSaved?: () => void;
}) {
  const { sidc, modifiers } = symbol.config;
  const suggestion = [list.entity(sidc.symbolSet, sidc.entity)?.name, modifiers.T].filter(Boolean).join(' ');
  const disabled = validateSymbol(list, symbol.config).length > 0;
  const [name, setName] = useState<string | undefined>(undefined);
  // The list is often out of view from here, so the result is said here too, until the symbol changes.
  const [saved, setSaved] = useState<{ name: string; symbol: NewSymbol } | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  if (name === undefined) {
    return (
      <>
        <button type="button" className="btn" disabled={disabled} onClick={() => setName(suggestion)}>
          {t('favorites.save')}
        </button>
        {saved && sameSymbol(saved.symbol, symbol) && (
          <p className="panel-note" role="status">
            {t('favorites.saved', { name: saved.name })}
          </p>
        )}
      </>
    );
  }
  const close = () => {
    setName(undefined);
    setFailed(false);
  };
  return (
    <form
      className="props"
      aria-label={t('favorites.save')}
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        addFavorite(getDb(), name.trim(), symbol).then(
          () => {
            close();
            setSaved({ name: name.trim(), symbol });
            onSaved?.();
          },
          (error: unknown) => {
            console.error('The favourite could not be saved:', error);
            setFailed(true);
          },
        );
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation(); // Not also back to the Select tool.
        close();
      }}
    >
      <label className="props__field">
        <span>{t('favorites.name')}</span>
        <input
          className="input"
          value={name}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {failed && (
        <p className="panel-note panel-note--warn" role="alert">
          {t('favorites.saveFailed')}
        </p>
      )}
      <div className="layers__buttons">
        <button type="submit" className="btn btn--small btn--primary" disabled={!name.trim()}>
          {t('favorites.saveConfirm')}
        </button>
        <button type="button" className="btn btn--small" onClick={close}>
          {t('home.delete.cancel')}
        </button>
      </div>
    </form>
  );
}
