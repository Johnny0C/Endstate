// Everything open-source that ships in the app, with its licence text in public/licences/.
// brand.test.ts compares those files with the installed packages.
export interface Licence {
  name: string;
  licence: 'MIT' | 'MIT and Zlib' | 'Apache 2.0' | 'SIL OFL 1.1';
  /** File in public/licences/. */
  file: string;
  /** Where the text comes from, from the repository root. */
  source: string;
}

export const COMPONENT_LICENCES: Licence[] = [
  {
    name: 'Babel runtime helpers (in jsPDF)',
    licence: 'MIT',
    file: 'babel-runtime.txt',
    source: 'node_modules/@babel/runtime/LICENSE',
  },
  { name: 'cssesc (in svg2pdf.js)', licence: 'MIT', file: 'cssesc.txt', source: 'node_modules/cssesc/LICENSE-MIT.txt' },
  { name: 'Dexie', licence: 'Apache 2.0', file: 'dexie.txt', source: 'node_modules/dexie/LICENSE' },
  { name: 'fast-png (in jsPDF)', licence: 'MIT', file: 'fast-png.txt', source: 'node_modules/fast-png/LICENSE' },
  { name: 'fflate', licence: 'MIT', file: 'fflate.txt', source: 'node_modules/fflate/LICENSE' },
  {
    name: 'font-family-papandreou (in svg2pdf.js)',
    licence: 'MIT',
    file: 'font-family-papandreou.txt',
    source: 'node_modules/font-family-papandreou/LICENSE',
  },
  { name: 'Immer', licence: 'MIT', file: 'immer.txt', source: 'node_modules/immer/LICENSE' },
  { name: 'iobuffer (in jsPDF)', licence: 'MIT', file: 'iobuffer.txt', source: 'node_modules/iobuffer/LICENSE' },
  { name: 'jsPDF', licence: 'MIT', file: 'jspdf.txt', source: 'node_modules/jspdf/LICENSE' },
  {
    name: 'mil-sym-ts',
    licence: 'Apache 2.0',
    file: 'mil-sym-ts.txt',
    source: 'node_modules/@armyc2.c5isr.renderer/mil-sym-ts-web/LICENSE',
  },
  { name: 'milsymbol', licence: 'MIT', file: 'milsymbol.txt', source: 'node_modules/milsymbol/LICENSE' },
  { name: 'pako (in jsPDF)', licence: 'MIT and Zlib', file: 'pako.txt', source: 'node_modules/pako/LICENSE' },
  { name: 'React', licence: 'MIT', file: 'react.txt', source: 'node_modules/react/LICENSE' },
  { name: 'specificity (in svg2pdf.js)', licence: 'MIT', file: 'specificity.txt', source: 'node_modules/specificity/LICENSE' },
  { name: 'svg2pdf.js', licence: 'MIT', file: 'svg2pdf.txt', source: 'node_modules/svg2pdf.js/LICENSE' },
  { name: 'svgpath (in svg2pdf.js)', licence: 'MIT', file: 'svgpath.txt', source: 'node_modules/svgpath/LICENSE' },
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
  {
    name: 'Arimo (font files for PDF)',
    licence: 'SIL OFL 1.1',
    file: 'arimo-pdf.txt',
    source: 'node_modules/@expo-google-fonts/arimo/LICENSE_FONT',
  },
  { name: 'Inter', licence: 'SIL OFL 1.1', file: 'inter.txt', source: 'brand/fonts/LICENSE-inter.txt' },
  {
    name: 'Open Sans',
    licence: 'SIL OFL 1.1',
    file: 'open-sans.txt',
    source: 'node_modules/@fontsource/open-sans/LICENSE',
  },
  {
    name: 'Open Sans (font files for PDF)',
    licence: 'SIL OFL 1.1',
    file: 'open-sans-pdf.txt',
    source: 'node_modules/@expo-google-fonts/open-sans/LICENSE_FONT',
  },
  {
    name: 'Roboto',
    licence: 'SIL OFL 1.1',
    file: 'roboto.txt',
    source: 'node_modules/@fontsource/roboto/LICENSE',
  },
  {
    name: 'Roboto (font files for PDF)',
    licence: 'SIL OFL 1.1',
    file: 'roboto-pdf.txt',
    source: 'node_modules/@expo-google-fonts/roboto/LICENSE_FONT',
  },
  {
    name: 'Space Grotesk',
    licence: 'SIL OFL 1.1',
    file: 'space-grotesk.txt',
    source: 'brand/fonts/LICENSE-space-grotesk.txt',
  },
];
