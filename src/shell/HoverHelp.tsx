// Help that stays out of the way: a card beside the panel while the pointer rests on a control, or while
// it has the keyboard's focus. Esc, a press, scrolling and leaving take it away. Not by touch.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const REST_MS = 350;
const GAP_PX = 8;

interface Card {
  key: string;
  place: { left: number; top?: number; bottom?: number };
}

/** Beside the panel the element is in, level with it; growing up in the lower half of the window. */
export function besidePanel(el: HTMLElement): Card['place'] {
  const r = el.getBoundingClientRect();
  const left = (el.closest('.panel')?.getBoundingClientRect().right ?? r.right) + GAP_PX;
  if (r.top + r.height / 2 < window.innerHeight / 2) return { left, top: Math.max(r.top, GAP_PX) };
  return { left, bottom: Math.max(window.innerHeight - r.bottom, GAP_PX) };
}

/** `helpFor(key)` gives the handlers for the control with that key; `render` the help itself. */
export function useHoverHelp(render: (key: string) => ReactNode) {
  const [card, setCard] = useState<Card | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setCard(null);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, { capture: true });
    };
  }, [card, hide]);

  const show = (key: string, el: HTMLElement, wait: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (el.isConnected) setCard({ key, place: besidePanel(el) });
    }, wait);
  };
  const helpFor = (key: string) => ({
    'aria-describedby': card?.key === key ? id : undefined,
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch') show(key, e.currentTarget, REST_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      // A click gives the focus too, and is no question for help. After the scrolling a focus causes.
      if (e.currentTarget.matches(':focus-visible')) show(key, e.currentTarget, 60);
    },
    onBlur: hide,
  });
  const help = card
    ? createPortal(
        <div id={id} role="tooltip" className="symbol-card" data-testid="hover-help" style={card.place}>
          {render(card.key)}
        </div>,
        document.body,
      )
    : null;
  return { helpFor, help };
}
