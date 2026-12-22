// Password-protected project files (decision 62, stage 7.2): round trip, wrong password, a changed
// byte, an unknown method, and the manifest bound to the content.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { richProject } from '../test/fixtures';
import { isKnownEncryption, ITERATIONS, METHOD, newEncryption, passwordProblem } from './crypto';
import { readEncryptedProjectFile, readProjectFile, writeEncryptedProjectFile } from './projectFile';

const NOW = new Date('2026-12-19T09:30:00Z');
const PASSWORD = 'brug noord 1700';

// One encrypted file for all tests: each key derivation takes a moment (600,000 rounds).
const file = writeEncryptedProjectFile(richProject(), '0.7.0', PASSWORD, NOW);

/** The file with one entry replaced. */
async function changed(name: string, change: (bytes: Uint8Array) => Uint8Array) {
  const files = unzipSync(await file);
  return zipSync({ ...files, [name]: change(files[name]!) });
}

describe('encrypted project files', () => {
  it('round-trip with the right password', async () => {
    const read = await readEncryptedProjectFile(await file, PASSWORD);
    expect(read).toMatchObject({ ok: true, project: richProject() });
  });

  it('name the method in a readable manifest, and hide the project', async () => {
    const files = unzipSync(await file);
    expect(Object.keys(files).sort()).toEqual(['manifest.json', 'project.json.enc']);
    const manifest = JSON.parse(strFromU8(files['manifest.json']!)) as Record<string, unknown>;
    expect(manifest).toMatchObject({ format: 'endstate', kind: 'project', schemaVersion: 4 });
    expect(manifest.encryption).toMatchObject({ method: METHOD, iterations: ITERATIONS });
    const text = strFromU8(files['project.json.enc']!, true);
    expect(text).not.toContain(richProject().title);
  });

  it('ask for the password when read without one', async () => {
    expect(readProjectFile(await file)).toMatchObject({ ok: false, reason: 'encrypted' });
  });

  it('refuse a wrong password', async () => {
    expect(await readEncryptedProjectFile(await file, 'brug noord 1701')).toMatchObject({
      ok: false,
      reason: 'wrongPassword',
    });
  });

  it('refuse a changed byte in the content, the same as a wrong password', async () => {
    const bytes = await changed('project.json.enc', (b) => {
      const c = b.slice();
      c[c.length >> 1]! ^= 1;
      return c;
    });
    expect(await readEncryptedProjectFile(bytes, PASSWORD)).toMatchObject({ ok: false, reason: 'wrongPassword' });
  });

  it('refuse a changed manifest, because it is bound to the content', async () => {
    const bytes = await changed('manifest.json', (b) =>
      strToU8(strFromU8(b).replace('"appVersion": "0.7.0"', '"appVersion": "0.7.1"')),
    );
    expect(await readEncryptedProjectFile(bytes, PASSWORD)).toMatchObject({ ok: false, reason: 'wrongPassword' });
  });

  it('refuse a method this app does not know, before asking for a password', async () => {
    const bytes = await changed('manifest.json', (b) => strToU8(strFromU8(b).replace(METHOD, 'ROT13')));
    expect(readProjectFile(bytes)).toMatchObject({ ok: false, reason: 'unknownMethod' });
    expect(await readEncryptedProjectFile(bytes, PASSWORD)).toMatchObject({ ok: false, reason: 'unknownMethod' });
  });

  it('use a new salt and IV for every file', async () => {
    const a = unzipSync(await writeEncryptedProjectFile(richProject(), '0.7.0', PASSWORD, NOW));
    const b = unzipSync(await file);
    expect(strFromU8(a['manifest.json']!)).not.toBe(strFromU8(b['manifest.json']!));
  });
});

describe('the method in a manifest', () => {
  it('accepts what this app writes', () => {
    expect(isKnownEncryption(newEncryption())).toBe(true);
  });

  it('refuses other methods, bad salts and IVs, and round counts out of range', () => {
    const e = newEncryption();
    expect(isKnownEncryption({ ...e, method: 'AES-128-CBC' })).toBe(false);
    expect(isKnownEncryption({ ...e, salt: 'AAAA' })).toBe(false);
    expect(isKnownEncryption({ ...e, iv: '!!' })).toBe(false);
    expect(isKnownEncryption({ ...e, iterations: 1000 })).toBe(false);
    expect(isKnownEncryption({ ...e, iterations: 1e12 })).toBe(false);
    expect(isKnownEncryption(undefined)).toBe(false);
  });
});

describe('passwords', () => {
  it('need at least 8 characters, counted as typed', () => {
    expect(passwordProblem('1234567')).toBe('short');
    expect(passwordProblem('12345678')).toBeUndefined();
    expect(passwordProblem('ééééééé')).toBe('short');
    expect(passwordProblem('🔒🔒🔒🔒🔒🔒🔒🔒')).toBeUndefined();
  });

  it('are compared after normalising, so the same letters typed another way still open the file', async () => {
    const composed = 'café brug 1700';
    const decomposed = 'cafe\u0301 brug 1700';
    const bytes = await writeEncryptedProjectFile(richProject(), '0.7.0', composed, NOW);
    expect(await readEncryptedProjectFile(bytes, decomposed)).toMatchObject({ ok: true });
  });
});
