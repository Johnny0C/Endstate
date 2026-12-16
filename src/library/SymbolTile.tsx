// One symbol in the library's tree or search results. Its picture is drawn once it comes into view, so
// opening a category of a hundred symbols stays fast.
import { memo, useEffect, useRef, useState, type DragEvent, type RefObject } from 'react';
import { t } from '../i18n/t';
import type { SymbolEngine } from '../symbols/engine';
import type { LibraryEntry } from '../symbols/search';
import { plainSidc } from '../symbols/sidc';
import { SymbolPreview } from './SymbolPreview';

interface Props {
  entry: LibraryEntry;
  engine: SymbolEngine;
  identity: string;
  picked: boolean;
  /** One item of the list can be reached with Tab; the arrows reach the others. */
  tabIndex: 0 | -1;
  /** Search results also show the code and the category. */
  path?: string | undefined;
  /** The id of the information card while it is about this symbol. */
  cardId?: string | undefined;
  onPick: (entry: LibraryEntry) => void;
  onPlace: () => void;
  onDragStart: (e: DragEvent, entry: LibraryEntry) => void;
  onDragEnd: () => void;
  /** The pointer or the keyboard is on it: the information card. */
  onInfo: (entry: LibraryEntry, tile: HTMLElement, by: 'pointer' | 'keyboard') => void;
  onInfoEnd: () => void;
}

/** True from the first time the element is (almost) in view. */
function useSeen(ref: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const observer = new IntersectionObserver((changes) => {
      if (changes.some((c) => c.isIntersecting)) setSeen(true);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, seen]);
  return seen;
}

export const SymbolTile = memo(function SymbolTile({
  entry,
  engine,
  identity,
  picked,
  tabIndex,
  path,
  cardId,
  onPick,
  onPlace,
  onDragStart,
  onDragEnd,
  onInfo,
  onInfoEnd,
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const seen = useSeen(ref);
  const { set, entity } = entry;
  const config = { sidc: { ...plainSidc(set, entity.code), standardIdentity: identity }, modifiers: {} };
  return (
    <button
      ref={ref}
      type="button"
      className={`lib-tile ${path === undefined ? '' : 'lib-tile--row'} ${picked ? 'lib-tile--picked' : ''}`}
      tabIndex={tabIndex}
      aria-pressed={picked}
      aria-label={t('library.option', { name: entity.name, code: entity.code })}
      aria-describedby={cardId}
      data-testid="library-tile"
      data-nav={entry.key}
      draggable
      onClick={() => onPick(entry)}
      onDoubleClick={onPlace}
      onDragStart={(e) => onDragStart(e, entry)}
      onDragEnd={onDragEnd}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') onInfo(entry, e.currentTarget, 'pointer');
      }}
      onPointerLeave={onInfoEnd}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) onInfo(entry, e.currentTarget, 'keyboard');
      }}
      onBlur={onInfoEnd}
    >
      <span className="lib-tile__picture">{seen && <SymbolPreview drawing={engine.drawing(config)} />}</span>
      <span className="lib-tile__text">
        <span className="lib-tile__name">{entity.name}</span>
        {path !== undefined && (
          <span className="lib-tile__path">{t('library.where', { code: entity.code, path })}</span>
        )}
      </span>
    </button>
  );
});
