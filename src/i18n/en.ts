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
  'home.new': 'New project',
  'home.loading': 'Loading projects…',
  'home.empty': 'No projects yet. Start with "New project".',
  'home.loadError': 'Your projects could not be read from browser storage: {error}',
  'home.col.title': 'Title',
  'home.col.paper': 'Paper',
  'home.col.modified': 'Last changed',
  'home.open': 'Open',
  'home.delete': 'Delete',
  'home.damaged': 'Damaged: cannot be opened',
  'home.untitled': '(no title)',
  'home.storageNote': 'Projects are stored only in this browser. Browser storage is not encrypted.',
  'home.delete.title': 'Delete project?',
  'home.delete.body': '"{title}" will be deleted from this browser. This cannot be undone.',
  'home.delete.confirm': 'Delete',
  'home.delete.cancel': 'Cancel',
  'home.createError': 'The project could not be created: {error}',

  'newProject.title': 'New project',
  'newProject.titleLabel': 'Title',
  'newProject.type': 'Type',
  'newProject.planningSheet.desc':
    'Opdracht, Rol / Effect / Endstate, Tijdlijn, Operatieschets with sketch frames, Opgedragen deeltaken.',
  'newProject.blankCanvas.desc': 'One sketch the size of the page.',
  'newProject.paper': 'Paper',
  'newProject.paper.iso': '{size} · {w} × {h} mm',
  'newProject.paper.otherIso': 'Other ISO sizes',
  'newProject.paper.customGroup': 'Custom',
  'newProject.paper.custom': 'Custom (mm)…',
  'newProject.orientation': 'Orientation',
  'newProject.portrait': 'Portrait',
  'newProject.landscape': 'Landscape',
  'newProject.customSize': 'Custom size',
  'newProject.width': 'Width',
  'newProject.height': 'Height',
  'newProject.widthError': 'Width: {message}',
  'newProject.heightError': 'Height: {message}',
  'newProject.printNote':
    'Exact paper size and scale come from PDF export. Printing from the browser cannot guarantee them.',
  'newProject.preview': 'Page preview, {w} × {h} mm',
  'newProject.size': '{w} × {h} mm',
  'newProject.create': 'Create',
  'newProject.cancel': 'Cancel',

  'project.defaultTitle': 'Untitled project',
  'project.loading': 'Opening project…',
  'project.notFound': 'This project does not exist in this browser. It may have been deleted.',
  'project.invalid.title': 'This project cannot be opened',
  'project.invalid.body':
    'The stored data does not pass validation. Nothing was changed or repaired. The problems found:',
  'project.newer.title': 'This project needs a newer version of the app',
  'project.title.label': 'Title',
  'project.paper': 'Paper: {paper}',
  'project.paperSize': '{w} × {h} mm',
  'project.mode.planningSheet': 'Operational planning sheet',
  'project.mode.blankCanvas': 'Blank canvas',
  'project.stageNote':
    'The workspace with the planning sheet, panels and sketch frames is built in Phase 2, stage 2.4. Until then this page shows the project, the outline of its page, and saves changes to its title.',
  'project.saveError': 'Saving failed: {error}. Your last change is not stored.',
  'project.saved': 'Saved in this browser',
  'project.saving': 'Saving…',

  'edit.undo': 'Undo',
  'edit.redo': 'Redo',

  'orientation.portrait': 'portrait',
  'orientation.landscape': 'landscape',

  'sketch.defaultName': 'Sketch {n}',

  'template.planningSheet.name': 'Operational planning sheet',
  'template.blankCanvas.name': 'Blank canvas',

  'paper.custom.empty': 'Enter a size in millimetres.',
  'paper.custom.notNumber': 'Enter a number of millimetres, for example 297.',
  'paper.custom.range':
    'Each side must be between 10 and 5080 mm. 5080 mm is the largest page a PDF can hold.',

  'load.newerVersion': 'This file was made with a newer version of the app. Update the app to open it.',

  // Template rules (sheet-template.md §5). Shown when a template is refused.
  'template.rule1.format': 'Rule 1: this is not a sheet template (unknown "format").',
  'template.rule1.version': 'Rule 1: unknown template "formatVersion".',
  'template.rule2': 'Rule 2: the node id "{id}" is used more than once.',
  'template.rule3.children': 'Rule 3: split "{id}" must have at least 2 children.',
  'template.rule3.count': 'Rule 3: {sizes} sizes for {children} children; there must be one size per child.',
  'template.rule3.positive': 'Rule 3: every size must be a number greater than 0.',
  'template.rule3.sum': 'Rule 3: the sizes must add up to 1 (they add up to {sum}).',
  'template.rule4': 'Rule 4: unknown block kind. Known kinds: text, fields, timeline, sketchArea, tasks.',
  'template.rule5': 'Rule 5: only one "{kind}" block is allowed (found: {ids}).',
  'template.rule6.label': 'Rule 6: block "{id}" uses label key "{key}", which is not in "labels".',
  'template.rule6.noFields': 'Rule 6: fields block "{id}" needs at least one field.',
  'template.rule6.fieldIds': 'Rule 6: fields block "{id}" has a field id more than once.',
  'template.rule6.fieldsOnly': 'Rule 6: block "{id}" has "fields" but is not a fields block.',
  'template.rule7':
    'Rule 7: the blocks need at least {needW} × {needH} mm, but A6 leaves only {availW} × {availH} mm inside the margins.',
  'template.rule8.empty': 'Rule 8: a planning-sheet template must contain blocks.',
  'template.rule8.blank': 'Rule 8: the Blank canvas template must not contain blocks.',

  // Stored-data checks (data model §3–9). Shown in the report when a project is refused.
  'storage.sketchObjectsMissing': 'The stored objects of sketch "{id}" are missing.',

  'validation.notAnObject': 'The stored data is not a project.',
  'validation.schemaVersion': 'The stored data has no valid "schemaVersion".',
  'validation.noMigration': 'There is no conversion from format version {from}.',
  'validation.id': 'Not a valid id.',
  'validation.color': 'Not a colour of the form #rrggbb or #rrggbbaa.',
  'validation.duplicateId': 'The id "{id}" is used more than once.',
  'validation.splitUnknown': 'Divider sizes for "{id}", which is not a split in the template.',
  'validation.labelMissing': 'The label "{key}" used by the template has no text.',
  'validation.blockMissing': 'The block "{id}" has no stored content.',
  'validation.blockKind': 'The content of block "{id}" does not match its kind "{kind}".',
  'validation.blockFields': 'The block "{id}" must store exactly these fields: {fields}.',
  'validation.blockUnknown': 'Content for "{id}", which is not a block in the template.',
  'validation.frameNoArea': 'A sketch frame exists, but the template has no sketch area.',
  'validation.sketchMissing': 'The sketch "{id}" does not exist.',
  'validation.sketchShownTwice': 'The sketch "{id}" is shown more than once on the sheet.',
  'validation.frameSize': 'The frame and its sketch "{id}" have different sizes.',
  'validation.pageSketchSize': 'The whole-page sketch "{id}" is not the size of the paper.',
  'validation.blankNeedsPage': 'A blank canvas project must have its page sketch.',
  'validation.tooManyLayers': 'This sketch has {count} layers; the maximum is {max}.',
  'validation.layerObjectMissing': 'The layer lists object "{id}", which does not exist.',
  'validation.layerObjectMismatch': 'The layer lists object "{id}", which belongs to another layer.',
  'validation.objectTwice': 'Object "{id}" is listed in layers more than once.',
  'validation.objectLayerMissing': 'The object refers to layer "{id}", which does not exist.',
  'validation.objectNotInLayer': 'Object "{id}" is not listed in its layer.',
  'validation.phaseMissing': 'The phase "{id}" does not exist.',
  'validation.endBeforeStart': 'The end time is before the start time.',
  'validation.milestoneEnd': 'A milestone has no end time.',
  'validation.templateSketchIndex': 'There is no template sketch number {index}.',
  'validation.templateSketchTwice': 'Template sketch number {index} is shown more than once.',
  'validation.templateHasObjects': 'A project template stores structure only; its layers must be empty.',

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
