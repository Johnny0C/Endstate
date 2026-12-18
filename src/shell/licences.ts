// Everything open-source that ships in the app, with its licence text in public/licences/.
// brand.test.ts compares those files with the installed packages.
export interface Licence {
  name: string;
  licence: 'MIT' | 'Apache 2.0' | 'SIL OFL 1.1';
  /** File in public/licences/. */
  file: string;
  /** Where the text comes from, from the repository root. */
  source: string;
}

export const COMPONENT_LICENCES: Licence[] = [
  { name: 'Dexie', licence: 'Apache 2.0', file: 'dexie.txt', source: 'node_modules/dexie/LICENSE' },
  { name: 'fflate', licence: 'MIT', file: 'fflate.txt', source: 'node_modules/fflate/LICENSE' },
  { name: 'Immer', licence: 'MIT', file: 'immer.txt', source: 'node_modules/immer/LICENSE' },
  {
    name: 'mil-sym-ts',
    licence: 'Apache 2.0',
    file: 'mil-sym-ts.txt',
    source: 'node_modules/@armyc2.c5isr.renderer/mil-sym-ts-web/LICENSE',
  },
  { name: 'milsymbol', licence: 'MIT', file: 'milsymbol.txt', source: 'node_modules/milsymbol/LICENSE' },
  { name: 'React', licence: 'MIT', file: 'react.txt', source: 'node_modules/react/LICENSE' },
  {
    name: 'vite-plugin-pwa',
    licence: 'MIT',
    file: 'vite-plugin-pwa.txt',
    source: 'node_modules/vite-plugin-pwa/LICENSE',
  },
  { name: 'Workbox', licence: 'MIT', file: 'workbox.txt', source: 'node_modules/workbox-window/LICENSE' },
  { name: 'Zod', licence: 'MIT', file: 'zod.txt', source: 'node_modules/zod/LICENSE' },
];

export const FONT_LICENCES: Licence[] = [
  {
    name: 'Arimo',
    licence: 'SIL OFL 1.1',
    file: 'arimo.txt',
    source: 'node_modules/@fontsource/arimo/LICENSE',
  },
  { name: 'Inter', licence: 'SIL OFL 1.1', file: 'inter.txt', source: 'brand/fonts/LICENSE-inter.txt' },
  {
    name: 'Open Sans',
    licence: 'SIL OFL 1.1',
    file: 'open-sans.txt',
    source: 'node_modules/@fontsource/open-sans/LICENSE',
  },
  {
    name: 'Roboto',
    licence: 'SIL OFL 1.1',
    file: 'roboto.txt',
    source: 'node_modules/@fontsource/roboto/LICENSE',
  },
  {
    name: 'Space Grotesk',
    licence: 'SIL OFL 1.1',
    file: 'space-grotesk.txt',
    source: 'brand/fonts/LICENSE-space-grotesk.txt',
  },
];
