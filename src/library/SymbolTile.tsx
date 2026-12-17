// One symbol, line or area in a library's tree or search results. Its picture is drawn once it comes into view, so
// opening a category of a hundred symbols stays fast.
import { memo, useEffect, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';
import { t } from '../i18n/t';
import type { LibraryEntry } from '../symbols/search';

interface Props {
  entry: LibraryEntry;
  /** Its picture. The same function every time, or every tile is made again. */
  picture: (entry: LibraryEntry) => ReactNode;
  testId: string;
  picked: boolean;
  /** One item of the list can be reached with Tab; the arrows reach the others. */
  tabIndex: 0 | -1;
  /** Search results also show the code and the category. */
  path?: string | undefined;
  /** The heading it is under, where its name alone does not tell which one it is. */
  context?: string | undefined;
  /** The id of the information card while it is about this symbol. */
  cardId?: string | undefined;
  onPick: (entry: LibraryEntry) => void;
  onPlace: () => void;
  /** Left out for what cannot be dragged onto a sketch. */
  onDragStart?: ((e: DragEvent, entry: LibraryEntry) => void) | undefined;
  onDragEnd?: (() => void) | undefined;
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
  picture,
  testId,
  picked,
  tabIndex,
  path,
  context,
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
  const { entity } = entry;
  const name = context === undefined ? entity.name : t('graphics.nameIn', { name: entity.name, context });
  return (
    <button
      ref={ref}
      type="button"
      className={`lib-tile ${path === undefined ? '' : 'lib-tile--row'} ${picked ? 'lib-tile--picked' : ''}`}
      tabIndex={tabIndex}
      aria-pressed={picked}
      aria-label={t('library.option', { name, code: entity.code })}
      aria-describedby={cardId}
      data-testid={testId}
      data-nav={entry.key}
      draggable={onDragStart !== undefined}
      onClick={() => onPick(entry)}
      onDoubleClick={onPlace}
      onDragStart={(e) => onDragStart?.(e, entry)}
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
      <span className="lib-tile__picture">{seen && picture(entry)}</span>
      <span className="lib-tile__text">
        <span className="lib-tile__name">{entity.name}</span>
        {path === undefined && context !== undefined && <span className="lib-tile__path">{context}</span>}
        {path !== undefined && (
          <span className="lib-tile__path">{t('library.where', { code: entity.code, path })}</span>
        )}
      </span>
    </button>
  );
});
