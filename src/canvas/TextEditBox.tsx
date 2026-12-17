// Typing a text annotation in place (plan 3, choice 7): a textarea laid exactly over the text as the
// page draws it, with its font, colour and background. Used for new text (SketchEditor) and for
// existing text (ExistingTextEditor). Ctrl+Enter or leaving the box finishes; Esc cancels.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n/t';
import type { ProjectStore } from '../project/store';
import { measureText, useFontsVersion } from './measure';
import { deleteObjects, replaceObjects } from './objectOps';
import { layoutText, PT_TO_MM, TEXT_LINE_HEIGHT } from './render';
import { keepSnug, type TextObject } from './textBox';
import { cleanText } from './tools';

/** Finishes a text being typed on a sketch (one undo step), before its editor is taken away. */
export function finishSketchTyping() {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement && el.closest('.sketch-canvas')) el.blur();
}

/** Room for the caret after the last letter, in screen pixels. */
const CARET_PX = 3;

export function TextEditBox({
  o,
  label,
  scale,
  onChange,
  onFinish,
  onCancel,
}: {
  /** The text as it looks now, with what has been typed so far. */
  o: Pick<TextObject, 'x' | 'y' | 'text' | 'font' | 'color' | 'box'> & { rotation?: number };
  label: string;
  /** CSS px per mm. */
  scale: number;
  onChange: (value: string) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  useFontsVersion();
  const ref = useRef<HTMLTextAreaElement>(null);
  // Start typing at the end of the text.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // No scrolling: in a frame on the sheet the text box may be partly outside the frame.
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const layout = layoutText(o.text, o.font, o.box?.w, measureText);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') onCancel();
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onFinish();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <textarea
      ref={ref}
      className="sketch-page__text-input"
      aria-label={label}
      data-testid="text-input"
      value={o.text}
      spellCheck={false}
      style={{
        left: o.x * scale,
        top: o.y * scale,
        transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined,
        transformOrigin: '0 0',
        width: o.box ? layout.w * scale : Math.max(layout.w, o.font.sizePt * PT_TO_MM) * scale + CARET_PX,
        height: layout.h * scale,
        padding: layout.padding * scale,
        whiteSpace: o.box ? 'pre-wrap' : 'pre',
        fontFamily: `"${o.font.family}", sans-serif`,
        fontSize: o.font.sizePt * PT_TO_MM * scale,
        lineHeight: TEXT_LINE_HEIGHT,
        fontWeight: o.font.bold ? 700 : 400,
        fontStyle: o.font.italic ? 'italic' : undefined,
        textDecoration: o.font.underline ? 'underline' : undefined,
        textAlign: o.font.align,
        color: o.color,
        background: o.box?.fill?.color,
      }}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onFinish}
    />
  );
}

/**
 * Edits an existing text. The finished edit is one undo step; emptying the text deletes the object.
 * The scene leaves the object out while it is edited.
 */
export function ExistingTextEditor({
  o,
  sketchId,
  store,
  scale,
  onClose,
}: {
  o: TextObject;
  sketchId: string;
  store: ProjectStore;
  scale: number;
  onClose: () => void;
}) {
  const [value, setValue] = useState(o.text);
  // Closing removes the focused textarea, which may fire blur again: finish only once.
  const done = useRef(false);
  const close = () => {
    done.current = true;
    onClose();
  };
  const finish = () => {
    if (done.current) return;
    const text = cleanText(value);
    if (text === null) store.commit(deleteObjects(sketchId, [o.id]));
    else if (text !== o.text) {
      store.commit(replaceObjects(sketchId, [keepSnug(o, { ...o, text }, measureText)]));
    }
    close();
  };
  return (
    <TextEditBox
      o={keepSnug(o, { ...o, text: value }, measureText)}
      label={t('draw.editTextLabel')}
      scale={scale}
      onChange={setValue}
      onFinish={finish}
      onCancel={close}
    />
  );
}
