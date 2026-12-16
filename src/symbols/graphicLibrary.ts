// mil-sym-ts (US Army C5ISR, Apache-2.0), the library that draws lines and areas. It is large (9.7 MB, about
// 1.5 MB compressed), so it is a file of its own, loaded when a sketch has a graphic. It is precached
// for offline use. Its one network function, SVGLookup.getData(), is never called by the library itself;
// graphics.test.ts draws every graphic without network.
type GraphicLibrary = typeof import('@armyc2.c5isr.renderer/mil-sym-ts-web');

let loading: Promise<GraphicLibrary> | undefined;

/** The library, loaded once. A failed load is tried again the next time. */
export function loadGraphicLibrary(): Promise<GraphicLibrary> {
  loading ??= import('@armyc2.c5isr.renderer/mil-sym-ts-web').catch((e: unknown) => {
    loading = undefined;
    throw e;
  });
  return loading;
}
