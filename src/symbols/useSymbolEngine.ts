// The symbol engine, loaded once and only when a symbol is shown: the code list and the library are
// about 1 MB. Both are precached, so this works offline.
import { useEffect, useSyncExternalStore } from 'react';
import { loadCodeList, type CodeList } from './codelist';
import { createSymbolEngine, type SymbolEngine } from './engine';
import type { Abbreviation } from './search';

export type EngineState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; engine: SymbolEngine; list: CodeList; abbreviations: readonly Abbreviation[] };

let state: EngineState = { status: 'loading' };
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

const setState = (next: EngineState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** Starts loading, or does nothing when it is loaded or on its way. A failed load can be retried. */
export function loadSymbolEngine(): Promise<void> {
  loading ??= Promise.all([
    loadCodeList(),
    import('./milsymbolRenderer'),
    import('../../data/aap15/search.json'),
  ]).then(
    ([list, { milsymbolRenderer, ownRenderer }, { default: abbreviations }]) =>
      setState({
        status: 'ready',
        list,
        abbreviations,
        engine: createSymbolEngine(list, [milsymbolRenderer, ownRenderer]),
      }),
    (e: unknown) => {
      console.error('The symbol engine did not load:', e);
      loading = undefined;
      setState({ status: 'failed' });
    },
  );
  return loading;
}

/** The engine's state now, outside React (the export's warnings, stage 8.4). */
export const symbolEngineState = (): EngineState => state;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Loads the engine on first use (once it is `needed`) and re-renders when it is there. */
export function useSymbolEngine(needed = true): EngineState {
  useEffect(() => {
    if (needed) void loadSymbolEngine();
  }, [needed]);
  return useSyncExternalStore(subscribe, () => state);
}
