// The symbol engine, loaded once and only when a symbol is shown: the code list and the library are
// about 1 MB. Both are precached, so this works offline.
import { useEffect, useSyncExternalStore } from 'react';
import { loadCodeList } from './codelist';
import { createSymbolEngine, type SymbolEngine } from './engine';

export type EngineState =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; engine: SymbolEngine };

let state: EngineState = { status: 'loading' };
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

const setState = (next: EngineState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** Starts loading, or does nothing when it is loaded or on its way. A failed load can be retried. */
export function loadSymbolEngine(): Promise<void> {
  loading ??= Promise.all([loadCodeList(), import('./milsymbolRenderer')]).then(
    ([list, { milsymbolRenderer, ownRenderer }]) =>
      setState({ status: 'ready', engine: createSymbolEngine(list, [milsymbolRenderer, ownRenderer]) }),
    (e: unknown) => {
      console.error('The symbol engine did not load:', e);
      loading = undefined;
      setState({ status: 'failed' });
    },
  );
  return loading;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Loads the engine on first use and re-renders when it is there. */
export function useSymbolEngine(): EngineState {
  useEffect(() => void loadSymbolEngine(), []);
  return useSyncExternalStore(subscribe, () => state);
}
