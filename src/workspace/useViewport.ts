// Wheel zoom at the pointer and panning for the canvas (decision 26, plan 3 choice 3 and 8).
// - Wheel: zooms around the pointer. During a burst of wheel events only a CSS (GPU) transform on
//   the stage changes; the real zoom is set once the wheel stops ("commit", spike d), and the
//   scroll position is then corrected so the same point of the page stays under the pointer.
// - Space + drag, or the middle mouse button: pans by scrolling the canvas.
// Zoom and scroll are view state: never in the project, never undoable.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PX_PER_MM, wheelZoom, type Zoom } from './zoom';

/** How long the wheel must be still before the zoom is committed. */
const COMMIT_MS = 120;

interface Anchor {
  clientX: number;
  clientY: number;
  /** The page point under the pointer, in mm from the paper's top-left. */
  mmX: number;
  mmY: number;
}

const isEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

const paperOf = (view: HTMLElement) => view.querySelector<HTMLElement>('[data-testid="paper"]');
const stageOf = (view: HTMLElement) => view.querySelector<HTMLElement>('.ws-canvas__stage');

export function useViewport(
  view: HTMLElement | null,
  factor: number,
  setZoom: (z: Zoom) => void,
): { panReady: boolean; panning: boolean } {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const anchor = useRef<Anchor | null>(null);
  const factorRef = useRef(factor);
  const setZoomRef = useRef(setZoom);
  const spaceRef = useRef(false);
  useLayoutEffect(() => {
    factorRef.current = factor;
    setZoomRef.current = setZoom;
    spaceRef.current = spaceHeld;
  });

  // Wheel zoom with a GPU preview, committed when the wheel stops.
  useEffect(() => {
    if (!view) return;
    let gesture: (Anchor & { start: number; target: number; timer: number }) | null = null;
    const commit = () => {
      const stage = stageOf(view);
      if (!gesture || !stage) return;
      stage.style.transform = '';
      stage.style.transformOrigin = '';
      anchor.current = gesture;
      const target = gesture.target;
      gesture = null;
      setZoomRef.current(target);
    };
    const onWheel = (e: WheelEvent) => {
      const paper = paperOf(view);
      const stage = stageOf(view);
      if (!paper || !stage) return;
      e.preventDefault();
      if (!gesture) {
        const scale = factorRef.current * PX_PER_MM;
        const r = paper.getBoundingClientRect();
        const s = stage.getBoundingClientRect();
        stage.style.transformOrigin = `${e.clientX - s.left}px ${e.clientY - s.top}px`;
        gesture = {
          clientX: e.clientX,
          clientY: e.clientY,
          mmX: (e.clientX - r.left) / scale,
          mmY: (e.clientY - r.top) / scale,
          start: factorRef.current,
          target: factorRef.current,
          timer: 0,
        };
      }
      gesture.target = wheelZoom(gesture.target, e.deltaY, e.deltaMode);
      stage.style.transform = `scale(${gesture.target / gesture.start})`;
      window.clearTimeout(gesture.timer);
      gesture.timer = window.setTimeout(commit, COMMIT_MS);
    };
    view.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      view.removeEventListener('wheel', onWheel);
      if (gesture) window.clearTimeout(gesture.timer);
    };
  }, [view]);

  // After a committed zoom: scroll so the anchored page point is back under the pointer.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!view || !a) return;
    anchor.current = null;
    const paper = paperOf(view);
    if (!paper) return;
    const scale = factor * PX_PER_MM;
    const r = paper.getBoundingClientRect();
    view.scrollBy({
      left: r.left + a.mmX * scale - a.clientX,
      top: r.top + a.mmY * scale - a.clientY,
      behavior: 'instant',
    });
  }, [view, factor]);

  // Space held = ready to pan (outside text fields, where Space types a space).
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isEditable(e.target)) return;
      e.preventDefault();
      setSpaceHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    const blur = () => setSpaceHeld(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // Pan: middle button, or left button with Space held. Captured before the sheet's own handlers,
  // so a pan never moves a frame or a divider.
  useEffect(() => {
    if (!view) return;
    let pan: { id: number; x: number; y: number; left: number; top: number } | null = null;
    const start = (e: PointerEvent) => {
      if (!(e.button === 1 || (e.button === 0 && spaceRef.current))) return;
      e.preventDefault();
      e.stopPropagation();
      view.setPointerCapture(e.pointerId);
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop };
      setPanning(true);
    };
    const move = (e: PointerEvent) => {
      if (!pan || e.pointerId !== pan.id) return;
      view.scrollTo({
        left: pan.left - (e.clientX - pan.x),
        top: pan.top - (e.clientY - pan.y),
        behavior: 'instant',
      });
    };
    const end = (e: PointerEvent) => {
      if (!pan || e.pointerId !== pan.id) return;
      pan = null;
      setPanning(false);
    };
    // The middle button would otherwise start the browser's own auto-scroll.
    const noAutoscroll = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    view.addEventListener('pointerdown', start, { capture: true });
    view.addEventListener('pointermove', move);
    view.addEventListener('pointerup', end);
    view.addEventListener('pointercancel', end);
    view.addEventListener('mousedown', noAutoscroll, { capture: true });
    return () => {
      view.removeEventListener('pointerdown', start, { capture: true });
      view.removeEventListener('pointermove', move);
      view.removeEventListener('pointerup', end);
      view.removeEventListener('pointercancel', end);
      view.removeEventListener('mousedown', noAutoscroll, { capture: true });
    };
  }, [view]);

  return { panReady: spaceHeld, panning };
}
