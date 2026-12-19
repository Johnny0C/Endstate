// The fonts an exported SVG embeds (Phase 8, stage 8.1): the bundled woff2 files of the sheet's font
// (Roboto), the text fonts (Roboto, Open Sans, Arimo) and Arimo for symbols, in Latin and Latin
// Extended (Dutch and English). Only the faces a picture uses are embedded. Generated list: one entry
// per family, weight, style and subset.
import f0 from '@fontsource/roboto/files/roboto-latin-400-normal.woff2?url';
import f1 from '@fontsource/roboto/files/roboto-latin-ext-400-normal.woff2?url';
import f2 from '@fontsource/roboto/files/roboto-latin-700-normal.woff2?url';
import f3 from '@fontsource/roboto/files/roboto-latin-ext-700-normal.woff2?url';
import f4 from '@fontsource/roboto/files/roboto-latin-400-italic.woff2?url';
import f5 from '@fontsource/roboto/files/roboto-latin-ext-400-italic.woff2?url';
import f6 from '@fontsource/roboto/files/roboto-latin-700-italic.woff2?url';
import f7 from '@fontsource/roboto/files/roboto-latin-ext-700-italic.woff2?url';
import f8 from '@fontsource/open-sans/files/open-sans-latin-400-normal.woff2?url';
import f9 from '@fontsource/open-sans/files/open-sans-latin-ext-400-normal.woff2?url';
import f10 from '@fontsource/open-sans/files/open-sans-latin-700-normal.woff2?url';
import f11 from '@fontsource/open-sans/files/open-sans-latin-ext-700-normal.woff2?url';
import f12 from '@fontsource/open-sans/files/open-sans-latin-400-italic.woff2?url';
import f13 from '@fontsource/open-sans/files/open-sans-latin-ext-400-italic.woff2?url';
import f14 from '@fontsource/open-sans/files/open-sans-latin-700-italic.woff2?url';
import f15 from '@fontsource/open-sans/files/open-sans-latin-ext-700-italic.woff2?url';
import f16 from '@fontsource/arimo/files/arimo-latin-400-normal.woff2?url';
import f17 from '@fontsource/arimo/files/arimo-latin-ext-400-normal.woff2?url';
import f18 from '@fontsource/arimo/files/arimo-latin-700-normal.woff2?url';
import f19 from '@fontsource/arimo/files/arimo-latin-ext-700-normal.woff2?url';
import f20 from '@fontsource/arimo/files/arimo-latin-400-italic.woff2?url';
import f21 from '@fontsource/arimo/files/arimo-latin-ext-400-italic.woff2?url';
import f22 from '@fontsource/arimo/files/arimo-latin-700-italic.woff2?url';
import f23 from '@fontsource/arimo/files/arimo-latin-ext-700-italic.woff2?url';

export type FontSubset = 'latin' | 'latin-ext';

export interface FontFace {
  family: string;
  weight: 400 | 700;
  style: 'normal' | 'italic';
  subset: FontSubset;
  url: string;
}

/** The characters of each subset (as in @fontsource's own CSS). */
export const UNICODE_RANGE: Record<FontSubset, string> = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext':
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
};

export const FONT_FACES: readonly FontFace[] = [
  { family: 'Roboto', weight: 400, style: 'normal', subset: 'latin', url: f0 },
  { family: 'Roboto', weight: 400, style: 'normal', subset: 'latin-ext', url: f1 },
  { family: 'Roboto', weight: 700, style: 'normal', subset: 'latin', url: f2 },
  { family: 'Roboto', weight: 700, style: 'normal', subset: 'latin-ext', url: f3 },
  { family: 'Roboto', weight: 400, style: 'italic', subset: 'latin', url: f4 },
  { family: 'Roboto', weight: 400, style: 'italic', subset: 'latin-ext', url: f5 },
  { family: 'Roboto', weight: 700, style: 'italic', subset: 'latin', url: f6 },
  { family: 'Roboto', weight: 700, style: 'italic', subset: 'latin-ext', url: f7 },
  { family: 'Open Sans', weight: 400, style: 'normal', subset: 'latin', url: f8 },
  { family: 'Open Sans', weight: 400, style: 'normal', subset: 'latin-ext', url: f9 },
  { family: 'Open Sans', weight: 700, style: 'normal', subset: 'latin', url: f10 },
  { family: 'Open Sans', weight: 700, style: 'normal', subset: 'latin-ext', url: f11 },
  { family: 'Open Sans', weight: 400, style: 'italic', subset: 'latin', url: f12 },
  { family: 'Open Sans', weight: 400, style: 'italic', subset: 'latin-ext', url: f13 },
  { family: 'Open Sans', weight: 700, style: 'italic', subset: 'latin', url: f14 },
  { family: 'Open Sans', weight: 700, style: 'italic', subset: 'latin-ext', url: f15 },
  { family: 'Arimo', weight: 400, style: 'normal', subset: 'latin', url: f16 },
  { family: 'Arimo', weight: 400, style: 'normal', subset: 'latin-ext', url: f17 },
  { family: 'Arimo', weight: 700, style: 'normal', subset: 'latin', url: f18 },
  { family: 'Arimo', weight: 700, style: 'normal', subset: 'latin-ext', url: f19 },
  { family: 'Arimo', weight: 400, style: 'italic', subset: 'latin', url: f20 },
  { family: 'Arimo', weight: 400, style: 'italic', subset: 'latin-ext', url: f21 },
  { family: 'Arimo', weight: 700, style: 'italic', subset: 'latin', url: f22 },
  { family: 'Arimo', weight: 700, style: 'italic', subset: 'latin-ext', url: f23 },
];
