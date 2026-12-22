// A note that a project came from an older version of Endstate and was updated to the current
// stored format (owner, 2026-12-22, version 1.0.1). Nothing of it is stored.

/** `from`: the format version it had; `app`: the app that wrote it, known only for an imported file. */
export interface Upgrade {
  from: number;
  app?: string;
}

/**
 * An imported file is saved in the current format at once, so opening it afterwards migrates
 * nothing: the import leaves its note here for the project page to take, once.
 */
const pending = new Map<string, Upgrade>();

export const leaveUpgradeNote = (projectId: string, upgrade: Upgrade): void => {
  pending.set(projectId, upgrade);
};

export function takeUpgradeNote(projectId: string): Upgrade | undefined {
  const note = pending.get(projectId);
  pending.delete(projectId);
  return note;
}
