// The engine for lines and areas, loaded once and only when a sketch has one: its library is 9.7 MB. It is
// precached, so this works offline.
import { useEffect, useSyncExternalStore } from 'react';
import { loadCodeList } from './codelist';
import type { GraphicEngine } from './graphicEngine';
import { loadGraphicLibrary } from './graphicLibrary';

export type GraphicEngineState =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; engine: GraphicEngine };

let state: GraphicEngineState = { status: 'loading' };
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

const setState = (next: GraphicEngineState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** Starts loading, or does nothing when it is loaded or on its way. A failed load can be retried. */
export function loadGraphicEngine(): Promise<void> {
  loading ??= Promise.all([loadCodeList(), loadGraphicLibrary(), import('./graphicEngine')]).then(
    ([list, library, { createGraphicEngine }]) =>
      setState({ status: 'ready', engine: createGraphicEngine(list, library) }),
    (e: unknown) => {
      console.error('The library for lines and areas did not load:', e);
      loading = undefined;
      setState({ status: 'failed' });
    },
  );
  return loading;
}

/** The engine's state now, outside React (the export's warnings, stage 8.4). */
export const graphicEngineState = (): GraphicEngineState => state;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useGraphicEngine(needed = true): GraphicEngineState {
  useEffect(() => {
    if (needed) void loadGraphicEngine();
  }, [needed]);
  return useSyncExternalStore(subscribe, () => state);
}
