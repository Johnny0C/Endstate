// Persistent storage (stage 7.3, plan 7 choice 9): asking the browser not to clear this site's
// data when disk space runs low. The browser decides; Chromium-based browsers grant it without a
// question for installed apps and often refuse it otherwise. Exporting stays the real backup.

export type Persistence = 'granted' | 'notGranted' | 'unsupported';

const storage = (): StorageManager | undefined =>
  typeof navigator === 'undefined' ? undefined : navigator.storage;

/** Asks for persistent storage, once a project exists. Never throws. */
export async function requestPersistence(): Promise<Persistence> {
  const s = storage();
  if (!s?.persist) return 'unsupported';
  try {
    return (await s.persist()) ? 'granted' : 'notGranted';
  } catch {
    return 'notGranted';
  }
}

/** Whether the browser has promised to keep this site's data. Never throws. */
export async function persistence(): Promise<Persistence> {
  const s = storage();
  if (!s?.persisted) return 'unsupported';
  try {
    return (await s.persisted()) ? 'granted' : 'notGranted';
  } catch {
    return 'notGranted';
  }
}
