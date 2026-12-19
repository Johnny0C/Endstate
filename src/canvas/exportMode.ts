// True while a sketch is drawn for an export (Phase 8): what only helps while editing is left out,
// such as the orange mark on what breaks a rule of the standard (decision 70). Placeholders stay.
import { createContext } from 'react';

export const ExportMode = createContext(false);
