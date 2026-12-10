// Web Push (RFC 8030) with message encryption (RFC 8291, aes128gcm / RFC 8188)
// and VAPID authentication (RFC 8292), implemented with Web Crypto only.
import { b64url, b64urlDecode, concat } from './crypto';

export interface PushSubscriptionKeys { endpoint: string; p256dh: string; auth: string }
export interface VapidConfig { publicKey: string; privateKey: string; subject: string }

const enc = new TextEncoder();

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Encrypts `payload` for a subscription. Exposed for tests (salt/keys injectable). */
export async function encryptPayload(
  payload: Uint8Array, uaPublicB64: string, authB64: string,
  opts: { salt?: Uint8Array; asKeys?: CryptoKeyPair } = {},
): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(uaPublicB64);
  const authSecret = b64urlDecode(authB64);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const asKeys = opts.asKeys ?? (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as any, asKeys.privateKey, 256));

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const plaintext = concat(payload, new Uint8Array([2])); // single, last record delimiter
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

let vapidKeyCache: { pk: string; key: CryptoKey } | null = null;
async function vapidSigningKey(cfg: VapidConfig): Promise<CryptoKey> {
  if (vapidKeyCache && vapidKeyCache.pk === cfg.privateKey) return vapidKeyCache.key;
  const pub = b64urlDecode(cfg.publicKey); // 65-byte uncompressed point
  const jwk: JsonWebKey = {
    kty: 'EC', crv: 'P-256', d: cfg.privateKey,
    x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), ext: false,
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidKeyCache = { pk: cfg.privateKey, key };
  return key;
}

export async function vapidJwt(audience: string, cfg: VapidConfig, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: audience, exp: nowSec + 12 * 3600, sub: cfg.subject })));
  const input = `${header}.${claims}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidSigningKey(cfg), enc.encode(input));
  return `${input}.${b64url(sig)}`;
}

export interface PushResult { ok: boolean; status: number; gone: boolean; error?: string }

export async function sendPush(sub: PushSubscriptionKeys, data: unknown, cfg: VapidConfig, ttl = 86400): Promise<PushResult> {
  try {
    const body = await encryptPayload(enc.encode(JSON.stringify(data)), sub.p256dh, sub.auth);
    const url = new URL(sub.endpoint);
    const jwt = await vapidJwt(`${url.protocol}//${url.host}`, cfg);
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        TTL: String(ttl),
        Urgency: 'high',
        Authorization: `vapid t=${jwt}, k=${cfg.publicKey}`,
      },
      body,
    });
    const gone = res.status === 404 || res.status === 410;
    const ok = res.status >= 200 && res.status < 300;
    let error: string | undefined;
    if (!ok) error = (await res.text().catch(() => '')).slice(0, 300);
    return { ok, status: res.status, gone, error };
  } catch (e: any) {
    return { ok: false, status: 0, gone: false, error: String(e?.message || e) };
  }
}
