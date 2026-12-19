// The favourites in the symbol library (plan 4, stage 4.6) and in the Tactical graphics panel (plan 5, stage
// 5.4b): picking one makes it what is placed next, with all its fields. `FavoriteKind` says which of the two. One that the standard does not allow (or that cannot be read) is
// shown with the reason; it can be renamed or deleted, but not picked.
import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { NewSymbol } from '../canvas/objectOps';
import type { StringKey } from '../i18n/en';
import { t } from '../i18n/t';
import type { Sidc } from '../model/schema';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { getDb } from '../storage/db';
import { symbolStore, type Favorite, type FavoriteStore } from '../storage/favorites';
import type { CodeList } from '../symbols/codelist';
import { sidcToString } from '../symbols/sidc';
import { validateSymbol, type SymbolIssue } from '../symbols/validate';
import { useFavorites } from './useFavorites';

/** What differs between favourite symbols, and favourite lines and areas. */
export interface FavoriteKind<T> {
  store: FavoriteStore<T>;
  /** The test ids: "favorite" and "favorites" behind it. */
  prefix: string;
  texts: { title: StringKey; list: StringKey; empty: StringKey };
  sidcOf(item: T): Sidc;
  modifiersOf(item: T): Readonly<Record<string, string>>;
  issues(list: CodeList, item: T): SymbolIssue[];
  /** Everything else that makes two of them differ. */
  rest(item: T): unknown;
  nameOf(list: CodeList, item: T): string | undefined;
}

export const symbolFavorites: FavoriteKind<NewSymbol> = {
  store: symbolStore,
  prefix: '',
  texts: { title: 'favorites.title', list: 'favorites.list', empty: 'favorites.empty' },
  sidcOf: (s) => s.config.sidc,
  modifiersOf: (s) => s.config.modifiers,
  issues: (list, s) => validateSymbol(list, s.config),
  rest: (s) => [s.sizeMm, s.config.rotation ?? 0],
  nameOf: (list, { config: { sidc } }) => list.entity(sidc.symbolSet, sidc.entity)?.name,
};

function keyOf<T>(kind: FavoriteKind<T>, item: T): string {
  const modifiers = Object.entries(kind.modifiersOf(item)).sort();
  return JSON.stringify([sidcToString(kind.sidcOf(item)), modifiers, kind.rest(item)]);
}

/** Why a favourite cannot be used, or undefined. */
function problemOf<T>(kind: FavoriteKind<T>, list: CodeList, { item }: Favorite<T>): string | undefined {
  if (!item) return t('favorites.damaged');
  const issues = kind.issues(list, item);
  return issues.length ? issues.map((i) => t(i.message, i.params)).join(' ') : undefined;
}

interface Props<T> {
  kind: FavoriteKind<T>;
  list: CodeList;
  picture: (item: T) => ReactNode;
  /** What is picked in the library. */
  item: T;
  onPick: (item: T) => void;
  onPlace: () => void;
  /** Without it a favourite cannot be dragged: a line or area is placed by its points. */
  onDragStart?: (e: DragEvent, item: T) => void;
  onDragEnd?: () => void;
  open: boolean;
  onOpen: (open: boolean) => void;
}

export function Favorites<T>(props: Props<T>) {
  const { kind, list, picture: pictureOf, item, onPick, onPlace, onDragStart, onDragEnd, open, onOpen } = props;
  const { store, prefix, texts } = kind;
  const state = useFavorites(store);
  const favorites = state.status === 'ready' ? state.favorites : [];
  // The row the buttons work on. One that cannot be used can be chosen here, but is never picked.
  const [chosenId, setChosenId] = useState<string | undefined>(undefined);
  const [renaming, setRenaming] = useState<string | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Favorite<T> | undefined>(undefined);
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
    write(store.move(getDb(), id, direction));
  };
  const picked = keyOf(kind, item);
  const nameOf = (f: Favorite<T>) => f.name || t('layers.unnamed');

  const onKey = (e: KeyboardEvent, f: Favorite<T>) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    const direction = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : undefined;
    if (direction && e.altKey) {
      move(f.id, direction);
    } else if (e.altKey) {
      return;
    } else if (direction) {
      const next = favorites[favorites.indexOf(f) + (direction === 'up' ? -1 : 1)];
      if (next) focusRow(next.id);
    } else if (e.key === 'F2' && f.item) {
      setChosenId(f.id);
      setRenaming(f.id);
    } else if (e.key === 'Delete') {
      setToDelete(f);
    } else {
      return;
    }
    e.preventDefault();
  };

  const row = (f: Favorite<T>) => {
    const problem = problemOf(kind, list, f);
    const usable = problem === undefined ? f.item : undefined;
    const official = f.item && kind.nameOf(list, f.item);
    const isPicked = usable !== undefined && keyOf(kind, usable) === picked;
    const picture = (
      <span className="lib-tile__picture">
        {f.item !== undefined && pictureOf(f.item)}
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
            onCommit={(name) => write(store.rename(getDb(), f.id, name))}
            onDone={() => setRenaming(undefined)}
          />
        </li>
      );
    }
    return (
      <li key={f.id}>
        <button
          type="button"
          className={`lib-tile lib-tile--row ${isPicked ? 'lib-tile--picked' : ''} ${usable ? '' : 'lib-tile--unusable'} ${chosenId === f.id ? 'lib-tile--chosen' : ''}`}
          aria-pressed={isPicked}
          data-testid={`${prefix}favorite`}
          data-favorite-row={f.id}
          data-usable={usable !== undefined}
          draggable={usable !== undefined && onDragStart !== undefined}
          onClick={() => {
            setChosenId(f.id);
            if (usable !== undefined) onPick(usable);
          }}
          onDoubleClick={() => usable !== undefined && onPlace()}
          onDragStart={(e) => usable !== undefined && onDragStart?.(e, usable)}
          onDragEnd={onDragEnd}
          onKeyDown={(e) => onKey(e, f)}
        >
          {picture}
          <span className="lib-tile__text">
            <span className="lib-tile__name">{nameOf(f)}</span>
            {official && official !== f.name && <span className="lib-tile__path">{official}</span>}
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
      data-testid={`${prefix}favorites`}
      data-own-keys
      open={open}
      onToggle={(e) => e.currentTarget.open !== open && onOpen(e.currentTarget.open)}
    >
      <summary>{t(texts.title, { n: favorites.length })}</summary>
      {state.status === 'failed' && <p className="panel-note panel-note--warn">{t('favorites.loadFailed')}</p>}
      {failed && (
        <p className="panel-note panel-note--warn" role="alert">
          {t('favorites.saveFailed')}
        </p>
      )}
      {state.status === 'ready' && favorites.length === 0 && (
        <p className="panel-note">{t(texts.empty)}</p>
      )}
      {favorites.length > 0 && (
        <ul
          ref={listRef}
          className="lib-favorites"
          aria-label={t(texts.list)}
          // Firefox makes a scrolling box a Tab stop of its own (stage 9.2).
          tabIndex={-1}
        >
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
            disabled={chosen.item === undefined}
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
              onClick={() => write(store.move(getDb(), chosen.id, direction))}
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
          if (toDelete) write(store.remove(getDb(), toDelete.id));
          setToDelete(undefined);
        }}
        onCancel={() => setToDelete(undefined)}
      />
    </details>
  );
}

/**
 * "Save as favourite": asks for a name, with the symbol's own name and designation filled in. For the
 * one in the library, and in Symbol details for a placed one. Not for one that breaks a rule.
 */
export function SaveFavorite<T>({
  kind,
  list,
  item,
  onSaved,
}: {
  kind: FavoriteKind<T>;
  list: CodeList;
  item: T;
  onSaved?: () => void;
}) {
  const suggestion = [kind.nameOf(list, item), kind.modifiersOf(item).T].filter(Boolean).join(' ');
  const disabled = kind.issues(list, item).length > 0;
  const [name, setName] = useState<string | undefined>(undefined);
  // The list is often out of view from here, so the result is said here too, until the item changes.
  const [saved, setSaved] = useState<{ name: string; key: string } | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  if (name === undefined) {
    return (
      <>
        <button type="button" className="btn" disabled={disabled} onClick={() => setName(suggestion)}>
          {t('favorites.save')}
        </button>
        {saved?.key === keyOf(kind, item) && (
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
        kind.store.add(getDb(), name.trim(), item).then(
          () => {
            close();
            setSaved({ name: name.trim(), key: keyOf(kind, item) });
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
