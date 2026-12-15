// Measuring text with the bundled fonts, on a canvas. Text that wraps (text annotations, sheet
// labels) is laid out with these widths. A canvas does not reliably load a web font by itself, so
// measuring asks for the font, and components re-render when a font has loaded (useFontsVersion).
import { useEffect, useState } from 'react';
import { FONT_FAMILIES } from '../drawing/presets';
import type { FontSpec, TextMeasure } from './render';

let context: CanvasRenderingContext2D | null | undefined;

function canvas(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  return context;
}

/** The CSS font for a spec, at 100 px so the result does not depend on screen zoom. */
const cssFont = (font: FontSpec) =>
  `${font.italic ? 'italic ' : ''}${font.bold ? '700' : '400'} 100px "${font.family}", sans-serif`;

/** Fonts known to be loaded: they stay loaded, and asking the browser each time is slow. */
const loaded = new Set<string>();

/** Width in mm of `text` in `font`. Without a canvas (tests) it estimates 0.55 em per character. */
export const measureText: TextMeasure = (text, font) => {
  const sizeMm = (font.sizePt * 25.4) / 72;
  const ctx = canvas();
  if (!ctx) return text.length * 0.55 * sizeMm;
  const css = cssFont(font);
  if (document.fonts && !loaded.has(css)) {
    // Not loaded yet: ask for it. Its "loadingdone" event re-renders the users (useFontsVersion).
    if (document.fonts.check(css)) loaded.add(css);
    else void document.fonts.load(css).catch(() => {});
  }
  ctx.font = css;
  return (ctx.measureText(text).width / 100) * sizeMm;
};

/**
 * Loads every text annotation font (bundled, so this works offline). A text box is as wide as its
 * text, so its width must be measured with the real font the moment a font is picked.
 */
export function preloadTextFonts(): void {
  if (typeof document === 'undefined' || !document.fonts) return;
  for (const { family } of FONT_FAMILIES) {
    for (const bold of [false, true]) {
      for (const italic of [false, true]) {
        void document.fonts.load(cssFont({ family, bold, italic, sizePt: 12 })).catch(() => {});
      }
    }
  }
}

/**
 * A number that goes up each time the document finishes loading fonts. Components that lay out
 * text with measureText() read it, so they lay out again with the real font.
 */
export function useFontsVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    const bump = () => setVersion((v) => v + 1);
    document.fonts.addEventListener('loadingdone', bump);
    void document.fonts.ready.then(bump);
    return () => document.fonts.removeEventListener('loadingdone', bump);
  }, []);
  return version;
}
