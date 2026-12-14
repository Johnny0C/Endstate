// A place in the app's top bar where the current screen can put its own controls (the project
// workspace puts its title, Undo/Redo, zoom and Project menu there) with a React portal.
import { createContext, useContext } from 'react';

export const TopBarSlotContext = createContext<HTMLElement | null>(null);

export function useTopBarSlot(): HTMLElement | null {
  return useContext(TopBarSlotContext);
}
