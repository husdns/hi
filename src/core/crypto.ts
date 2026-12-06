/** Optional at-rest encryption for student records (AES-GCM, key from PIN via PBKDF2). */

const enc = new TextEncoder();
const dec = new TextDecoder();
export const PBKDF2_ITERATIONS = 250_000;
const VERIFIER = 'emis-assistant-lock-v1';

export interface LockMeta {
  salt: string; // base64
  iterations: number;
  verifier: EncBlob;
}

export interface EncBlob { iv: string; ct: string }

export const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
};
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(pin: string, salt: Uint8Array, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson(key: CryptoKey, data: unknown): Promise<EncBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data)));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptJson<T>(key: CryptoKey, blob: EncBlob): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) as BufferSource }, key, unb64(blob.ct) as BufferSource);
  return JSON.parse(dec.decode(pt)) as T;
}

export async function createLock(pin: string): Promise<{ meta: LockMeta; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pin, salt);
  const verifier = await encryptJson(key, VERIFIER);
  return { meta: { salt: b64(salt), iterations: PBKDF2_ITERATIONS, verifier }, key };
}

export async function unlock(pin: string, meta: LockMeta): Promise<CryptoKey | null> {
  const key = await deriveKey(pin, unb64(meta.salt), meta.iterations);
  try {
    const v = await decryptJson<string>(key, meta.verifier);
    return v === VERIFIER ? key : null;
  } catch {
    return null;
  }
}
