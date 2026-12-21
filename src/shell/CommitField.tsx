// A text field whose edit becomes one change when the user leaves it (or presses Enter in a
// single-line field). Escape puts the old text back. While typing, the field keeps its own
// native undo; the project's undo history gets one step per finished edit.
import { forwardRef, useRef, useState, type KeyboardEvent } from 'react';

interface Props {
  value: string;
  onCommit: (text: string) => void;
  /** Accessible name. */
  label: string;
  multiline?: boolean;
  /** When false, an empty (after trimming) entry is dropped and the old text stays. */
  allowEmpty?: boolean;
  /** Single-line fields are trimmed; multi-line text is kept exactly as typed. */
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
  /** Shown while the field is empty. */
  placeholder?: string | undefined;
  title?: string | undefined;
  autoFocus?: boolean;
  /** The text while it is being typed; undefined when the field is left. */
  onType?: (text: string | undefined) => void;
  /** Escape was pressed: the old text is back. */
  onCancel?: () => void;
  /** Called after the field is left, whether or not the text changed. */
  onDone?: () => void;
}

export const CommitField = forwardRef<HTMLInputElement | HTMLTextAreaElement, Props>(function CommitField(
  {
    value,
    onCommit,
    label,
    multiline = false,
    allowEmpty = true,
    className,
    style,
    testId,
    placeholder,
    title,
    autoFocus,
    onType,
    onCancel,
    onDone,
  },
  ref,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  const finish = () => {
    const raw = draft ?? value;
    setDraft(null);
    onType?.(undefined);
    if (cancelled.current) {
      cancelled.current = false;
      onCancel?.();
    } else {
      const text = multiline ? raw : raw.trim();
      if ((allowEmpty || text.trim()) && text !== value) onCommit(text);
    }
    onDone?.();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !multiline) e.currentTarget.blur();
    if (e.key === 'Escape') {
      cancelled.current = true;
      e.currentTarget.blur();
    }
  };
  const common = {
    className,
    style,
    'aria-label': label,
    'data-testid': testId,
    placeholder,
    title,
    autoFocus,
    value: draft ?? value,
    onFocus: () => setDraft(value),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(e.target.value);
      onType?.(e.target.value);
    },
    onBlur: finish,
    onKeyDown,
  };
  return multiline ? (
    <textarea ref={ref as React.Ref<HTMLTextAreaElement>} {...common} />
  ) : (
    <input ref={ref as React.Ref<HTMLInputElement>} {...common} />
  );
});
