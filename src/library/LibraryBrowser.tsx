// The category tree and the search results of the symbol library (plan 4, stage 4.4) and of the Tactical
// graphics panel (plan 5, stage 5.4), with the information card. Tab goes to one item of the list; the arrows go through the rest, Left and Right close and open a
// category.
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/t';
import { ChevronIcon } from '../layers/icons';
import type { CodeList } from '../symbols/codelist';
import {
  categoryPath,
  graphicContext,
  libraryTree,
  searchIndex,
  searchSymbols,
  type Abbreviation,
  type LibraryEntry,
  type LibraryGroup,
  type LibraryKind,
} from '../symbols/search';
import { SymbolTile } from './SymbolTile';

/** What is typed and which categories are open: kept by the workspace, so it survives opening a sketch. */
export interface LibraryView {
  query: string;
  open: readonly string[];
  favoritesOpen: boolean;
}

const RESULTS_STEP = 40;
const CARD_DELAY_MS = 350;
const CARD_GAP_PX = 8;
/** Marks the key of a category, which can be the same as that of the symbol it is named after. */
const GROUP = 'group ';

/** The words and test ids of the two panels. */
const WORDS = {
  symbols: {
    search: 'library.search',
    tree: 'library.tree',
    resultsLabel: 'library.resultsLabel',
    results: 'library.results',
    oneResult: 'library.oneResult',
    noResults: 'library.noResults',
    others: 'library.alsoLines',
    id: 'library',
  },
  graphics: {
    search: 'graphics.search',
    tree: 'graphics.tree',
    resultsLabel: 'graphics.resultsLabel',
    results: 'graphics.results',
    oneResult: 'graphics.oneResult',
    noResults: 'graphics.noResults',
    others: 'graphics.alsoSymbols',
    id: 'graphic',
  },
} as const;

interface Props {
  kind: LibraryKind;
  list: CodeList;
  abbreviations: readonly Abbreviation[];
  /** The picture in a tile; the same function as long as it gives the same pictures. */
  picture: (entry: LibraryEntry) => ReactNode;
  /** What the card says. */
  info: (entry: LibraryEntry) => ReactNode;
  pickedKey: string;
  view: LibraryView;
  onView: (view: LibraryView) => void;
  onPick: (entry: LibraryEntry) => void;
  onPlace: () => void;
  /** Left out where tiles cannot be dragged onto a sketch. */
  onDragStart?: (e: DragEvent, entry: LibraryEntry) => void;
  onDragEnd?: () => void;
}

interface Card {
  entry: LibraryEntry;
  left: number;
  /** One of the two: the card grows down from the top of the tile, or up from its bottom. */
  top?: number;
  bottom?: number;
}

export function LibraryBrowser(props: Props) {
  const {
    kind,
    list,
    abbreviations,
    picture,
    info,
    pickedKey,
    view,
    onView,
    onPick,
    onPlace,
    onDragStart,
    onDragEnd,
  } = props;
  const words = WORDS[kind];
  const tree = useMemo(() => {
    const sets = libraryTree(list, kind);
    // All lines and areas are in one symbol set, so its own row would only be in the way.
    return kind === 'graphics' ? sets.flatMap((s) => s.groups) : sets;
  }, [list, kind]);
  const index = useMemo(() => searchIndex(list, abbreviations), [list, abbreviations]);
  // Typing stays quick: the results follow when there is time.
  const query = useDeferredValue(view.query);
  const result = useMemo(() => searchSymbols(index, query, kind), [index, query, kind]);
  const [shown, setShown] = useState({ query: '', max: RESULTS_STEP });
  const max = shown.query === query ? shown.max : RESULTS_STEP;
  const results = result?.entries.slice(0, max);

  // ---- The information card ----
  const [card, setCard] = useState<Card | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cardId = useId();
  const hideCard = useCallback(() => {
    window.clearTimeout(timer.current);
    setCard(null);
  }, []);
  const showCard = useCallback((entry: LibraryEntry, tile: HTMLElement, by: 'pointer' | 'keyboard') => {
    window.clearTimeout(timer.current);
    const show = () => {
      if (tile.isConnected) setCard({ entry, ...cardPlace(tile) });
    };
    // After the scrolling that the focus causes, which hides the card.
    timer.current = window.setTimeout(show, by === 'keyboard' ? 60 : CARD_DELAY_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!card) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') hideCard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, hideCard]);

  const startDrag = useCallback(
    (e: DragEvent, entry: LibraryEntry) => {
      hideCard();
      onDragStart?.(e, entry);
    },
    [hideCard, onDragStart],
  );

  // ---- Keyboard ----
  const open = new Set(view.open);
  const navKeys = results ? results.map((e) => e.key) : tree.flatMap((g) => visibleKeys(g, open));
  const [lastKey, setLastKey] = useState<string | undefined>(undefined);
  const tabKey = lastKey !== undefined && navKeys.includes(lastKey) ? lastKey : navKeys[0];
  const tab = (key: string) => (key === tabKey ? 0 : -1);

  const setOpen = (key: string, on: boolean) =>
    onView({ ...view, open: on ? [...view.open, key] : view.open.filter((k) => k !== key) });

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
    if (!el) return;
    const expanded = el.getAttribute('aria-expanded');
    if (expanded !== null && e.key === (expanded === 'true' ? 'ArrowLeft' : 'ArrowRight')) {
      setOpen((el.dataset.nav ?? '').slice(GROUP.length), expanded !== 'true');
    } else {
      const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-nav]')];
      const next = neighbour(items, el, e.key);
      if (next === undefined) return;
      next?.focus();
    }
    e.preventDefault(); // No scrolling besides.
  };

  const pathOf = (entry: LibraryEntry) =>
    categoryPath(list, entry.set, entry.entity.code)
      .slice(kind === 'graphics' ? 1 : 0)
      .join(' › ');
  const tiles = (entries: readonly LibraryEntry[], withPath = false) => (
    <div className={withPath ? 'lib-results' : 'lib-grid'}>
      {entries.map((entry) => (
        <SymbolTile
          key={entry.key}
          entry={entry}
          picture={picture}
          testId={`${words.id}-tile`}
          picked={entry.key === pickedKey}
          tabIndex={tab(entry.key)}
          path={withPath ? pathOf(entry) : undefined}
          context={kind === 'graphics' ? graphicContext(list, entry.entity.code) : undefined}
          cardId={card?.entry.key === entry.key ? cardId : undefined}
          onPick={onPick}
          onPlace={onPlace}
          onDragStart={onDragStart && startDrag}
          onDragEnd={onDragEnd}
          onInfo={showCard}
          onInfoEnd={hideCard}
        />
      ))}
    </div>
  );

  const group = (g: LibraryGroup, depth: number) => {
    const isOpen = open.has(g.key);
    const key = GROUP + g.key;
    return (
      <div key={g.key}>
        <button
          type="button"
          className={`lib-group__row ${depth === 0 ? 'lib-group__row--set' : ''}`}
          tabIndex={tab(key)}
          aria-expanded={isOpen}
          data-nav={key}
          onClick={() => setOpen(g.key, !isOpen)}
        >
          <ChevronIcon open={isOpen} />
          <span className="lib-group__name">{g.name}</span>
          <span className="lib-group__count">{g.count}</span>
        </button>
        {isOpen && (
          <div className="lib-group__body">
            {g.key === '25' && kind === 'symbols' && <p className="panel-note">{t('library.linesLater')}</p>}
            {g.entries.length > 0 && tiles(g.entries)}
            {g.groups.map((sub) => group(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const total = result?.entries.length ?? 0;
  const count = total === 0 ? words.noResults : total === 1 ? words.oneResult : words.results;
  return (
    <>
      <input
        type="search"
        className="input"
        aria-label={t(words.search)}
        placeholder={t('library.searchHint')}
        value={view.query}
        onChange={(e) => onView({ ...view, query: e.target.value })}
      />
      <p className="panel-line" role="status" data-testid={`${words.id}-count`} hidden={!result}>
        {result && t(count, { n: total })}
        {result && result.others > 0 && ` ${t(words.others, { n: result.others })}`}
      </p>
      {result && result.abbreviations.length > 0 && (
        <p className="panel-note" data-testid={`${words.id}-abbreviations`}>
          {abbreviationLines(result.abbreviations).map((line) => (
            <span key={line} className="lib-abbreviation">
              {line}
            </span>
          ))}
        </p>
      )}
      {/* data-own-keys: the arrows here go through the list; they do not move the selected objects. */}
      <div
        key={result ? query : 'tree'} // A new search starts at the top of its results.
        className="lib-list"
        role="group"
        aria-label={t(result ? words.resultsLabel : words.tree)}
        data-own-keys
        // Firefox makes a scrolling box a Tab stop of its own; Tab must go straight to the item (stage 9.2).
        tabIndex={-1}
        data-testid={`${words.id}-list`}
        onKeyDown={onKeyDown}
        onFocus={(e) => setLastKey((e.target as HTMLElement).dataset.nav ?? lastKey)}
        onScroll={hideCard}
      >
        {results ? tiles(results, true) : tree.map((g) => group(g, 0))}
        {results && total > max && (
          <button
            type="button"
            className="btn btn--small"
            onClick={() => setShown({ query, max: max + RESULTS_STEP })}
          >
            {t('library.showMore', { n: Math.min(RESULTS_STEP, total - max) })}
          </button>
        )}
      </div>
      {card &&
        createPortal(
          <div
            id={cardId}
            role="tooltip"
            className="symbol-card"
            data-testid="symbol-card"
            style={{ left: card.left, top: card.top, bottom: card.bottom }}
          >
            {info(card.entry)}
          </div>,
          document.body,
        )}
    </>
  );
}

/** "CP = command post, control point": one line for each abbreviation in the query. */
function abbreviationLines(used: readonly Abbreviation[]): string[] {
  const byAbbr = new Map<string, string[]>();
  for (const { abbr, meaning } of used) {
    const key = abbr.toUpperCase();
    byAbbr.set(key, [...(byAbbr.get(key) ?? []), meaning]);
  }
  return [...byAbbr].map(([abbr, all]) => t('library.abbreviation', { abbr, meaning: all.join('; ') }));
}

/** Beside the panel, level with the tile. */
function cardPlace(tile: HTMLElement): Omit<Card, 'entry'> {
  const r = tile.getBoundingClientRect();
  const left = (tile.closest('.panel')?.getBoundingClientRect().right ?? r.right) + CARD_GAP_PX;
  if (r.top + r.height / 2 < window.innerHeight / 2) return { left, top: Math.max(r.top, CARD_GAP_PX) };
  return { left, bottom: Math.max(window.innerHeight - r.bottom, CARD_GAP_PX) };
}

/** The items of the tree from top to bottom, as they are shown. */
function visibleKeys(g: LibraryGroup, open: ReadonlySet<string>): string[] {
  const key = GROUP + g.key;
  if (!open.has(g.key)) return [key];
  return [key, ...g.entries.map((e) => e.key), ...g.groups.flatMap((sub) => visibleKeys(sub, open))];
}

/** The item a key goes to; null at the edge, undefined when the key does not move. */
function neighbour(items: readonly HTMLElement[], from: HTMLElement, key: string) {
  const i = items.indexOf(from);
  if (key === 'Home') return items[0] ?? null;
  if (key === 'End') return items.at(-1) ?? null;
  if (key === 'ArrowLeft') return items[i - 1] ?? null;
  if (key === 'ArrowRight') return items[i + 1] ?? null;
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return undefined;
  // The nearest row above or below, and in it the item closest to this one.
  const at = from.getBoundingClientRect();
  let best: { el: HTMLElement; top: number; dx: number } | undefined;
  for (const el of key === 'ArrowDown' ? items.slice(i + 1) : items.slice(0, i).reverse()) {
    const r = el.getBoundingClientRect();
    if (Math.abs(r.top - at.top) < 2) continue;
    if (best && Math.abs(r.top - best.top) >= 2) break;
    const dx = Math.abs(r.left - at.left);
    if (!best || dx < best.dx) best = { el, top: r.top, dx };
  }
  return best?.el ?? null;
}
