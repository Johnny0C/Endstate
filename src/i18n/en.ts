// All user-visible UI strings (CLAUDE.md decision 5). Add another language as a file with the
// same keys. Placeholders are written {name} and filled by t().
export const en = {
  'app.name': 'NATO Operational Sketch Tool',
  'app.version': 'Version {version}',

  'nav.home': 'Projects',
  'nav.notFound.title': 'Page not found',
  'nav.notFound.body': 'There is nothing at this address.',
  'nav.notFound.back': 'Back to projects',

  'home.title': 'Projects',
  'home.stageNote':
    'Creating, opening and saving projects is being built in Phase 2 (stages 2.2 and 2.3). This screen will list your projects.',

  'menu.help': 'Help',
  'menu.about': 'About',

  'about.title': 'About',
  'about.close': 'Close',
  'about.purpose':
    'Draw operational sketches and planning sheets with APP-6(E) symbols. Everything runs in your browser and works offline.',
  'about.nato.heading': 'NATO acknowledgement',
  'about.nato.body':
    'Symbol codes, names and short meanings are derived from NATO APP-6(E) Version 1, NATO Joint Military Symbology (October 2023), STANAG 2019, published by the NATO Standardization Office. Reproduced with acknowledgement to NATO. This application is not produced or endorsed by NATO.',
  'about.print.heading': 'Printing',
  'about.print.body':
    'For exact paper size and scale, export to PDF and print the PDF. Printing from the browser cannot guarantee paper size or scale.',
  'about.storage.heading': 'Your data',
  'about.storage.body':
    'Projects are stored only in this browser, on this computer. Nothing is sent anywhere. Browser storage is not encrypted. The browser may clear it. Backup export is added in a later development phase (Phase 7).',
  'about.fonts.heading': 'Fonts',
  'about.fonts.body': 'Roboto (SIL Open Font License 1.1), bundled with the app.',

  'update.available': 'A new version is available.',
  'update.reload': 'Reload',
  'update.later': 'Later',
} as const;

export type StringKey = keyof typeof en;
