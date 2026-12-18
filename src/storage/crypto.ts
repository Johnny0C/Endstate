// Password protection of project files (decision 62, stage 7.2), with the browser's own Web Crypto:
// AES-256-GCM, key from the password by PBKDF2-SHA-256, a random salt and IV for every file. The
// password is never stored. GCM authenticates: a wrong password and a changed byte fail alike, and
// nothing is decrypted halfway.

export const METHOD = 'AES-256-GCM/PBKDF2-SHA-256';
export const ITERATIONS = 600_000;
/** Plan 7, question 3: at least 8 characters, no other rules. */
export const MIN_PASSWORD_LENGTH = 8;
// A file names its own rounds; outside these, it is refused rather than tried (a hostile file could
// otherwise make the browser count for hours).
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 10_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

/** What the manifest says about an encrypted file. */
export interface Encryption {
  method: typeof METHOD;
  iterations: number;
  /** Base64. */
  salt: string;
  /** Base64. */
  iv: string;
}

type Random = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
const systemRandom: Random = (b) => crypto.getRandomValues(b);

/** New salt and IV for one file. Never reuse them. */
export function newEncryption(random: Random = systemRandom): Encryption {
  return {
    method: METHOD,
    iterations: ITERATIONS,
    salt: toBase64(random(new Uint8Array(SALT_BYTES))),
    iv: toBase64(random(new Uint8Array(IV_BYTES))),
  };
}

/** Whether this app can decrypt the method a manifest names. */
export function isKnownEncryption(e: unknown): e is Encryption {
  if (!e || typeof e !== 'object') return false;
  const x = e as Record<string, unknown>;
  return (
    x.method === METHOD &&
    typeof x.iterations === 'number' &&
    Number.isInteger(x.iterations) &&
    x.iterations >= MIN_ITERATIONS &&
    x.iterations <= MAX_ITERATIONS &&
    fromBase64(x.salt)?.length === SALT_BYTES &&
    fromBase64(x.iv)?.length === IV_BYTES
  );
}

/** A password that may be used for a new file: long enough. */
export function passwordProblem(password: string): 'short' | undefined {
  return [...password].length < MIN_PASSWORD_LENGTH ? 'short' : undefined;
}

async function keyFor(password: string, e: Encryption): Promise<CryptoKey> {
  // NFC, so the same password typed on another system gives the same bytes.
  const raw = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(e.salt) as Uint8Array<ArrayBuffer>, iterations: e.iterations },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** `bound` is authenticated but not hidden: the manifest, so it cannot be changed unnoticed. */
export async function encrypt(
  plain: Uint8Array<ArrayBuffer>,
  password: string,
  e: Encryption,
  bound: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await keyFor(password, e);
  const iv = fromBase64(e.iv) as Uint8Array<ArrayBuffer>;
  return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bound }, key, plain));
}

/** The plain bytes, or undefined for a wrong password or a changed file (they cannot be told apart). */
export async function decrypt(
  cipher: Uint8Array<ArrayBuffer>,
  password: string,
  e: Encryption,
  bound: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const key = await keyFor(password, e);
  const iv = fromBase64(e.iv) as Uint8Array<ArrayBuffer>;
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: bound }, key, cipher));
  } catch {
    return undefined;
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(text: unknown): Uint8Array | undefined {
  if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return undefined;
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return undefined;
  }
}
