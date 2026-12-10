/**
 * Web Push for Cloudflare Workers, implemented with WebCrypto only.
 *  - Payload encryption: RFC 8291 (Message Encryption for Web Push) with RFC 8188 "aes128gcm".
 *  - Sender auth: RFC 8292 VAPID (ES256 JWT).
 */

const te = new TextEncoder();

export function b64uEncode(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uDecode(input: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_\-+/=]*$/.test(input)) throw new Error("invalid base64url");
  const s = input.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

export interface PushSubscriptionKeys { endpoint: string; p256dh: string; auth: string }

/** Encrypts a payload for one subscriber (aes128gcm, single record). */
export async function encryptPayload(payload: Uint8Array<ArrayBuffer>, p256dhB64: string, authB64: string): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64uDecode(p256dhB64);
  const authSecret = b64uDecode(authB64);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("bad p256dh key");
  if (authSecret.length !== 16) throw new Error("bad auth secret");

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const asPair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", asPair.publicKey)) as ArrayBuffer);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey } as SubtleCryptoDeriveKeyAlgorithm, asPair.privateKey, 256));

  const keyInfo = concat(te.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);

  const record = concat(payload, new Uint8Array([2])); // 0x02 = last-record delimiter
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

export interface VapidConfig { publicKey: string; privateKey: string; subject: string }

export interface SendResult { ok: boolean; status: number; gone: boolean; error?: string }

export class PushSender {
  private jwtCache = new Map<string, string>();
  private constructor(private cfg: VapidConfig, private signingKey: CryptoKey) {}

  static async create(cfg: VapidConfig): Promise<PushSender> {
    const pub = b64uDecode(cfg.publicKey);
    const d = b64uDecode(cfg.privateKey);
    if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY must be an uncompressed P-256 point (65 bytes, base64url)");
    if (d.length !== 32) throw new Error("VAPID_PRIVATE_KEY must be 32 bytes (base64url)");
    const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), d: b64uEncode(d), ext: false };
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    return new PushSender(cfg, key);
  }

  /** One JWT per push-service origin per sender instance (i.e. per cron run). */
  private async vapidJwt(audience: string): Promise<string> {
    const cached = this.jwtCache.get(audience);
    if (cached) return cached;
    const header = b64uEncode(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const claims = b64uEncode(te.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: this.cfg.subject })));
    const unsigned = `${header}.${claims}`;
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, this.signingKey, te.encode(unsigned));
    const jwt = `${unsigned}.${b64uEncode(sig)}`; // WebCrypto returns raw r||s, exactly what JWS ES256 needs
    this.jwtCache.set(audience, jwt);
    return jwt;
  }

  async send(sub: PushSubscriptionKeys, payload: string, opts: { ttl: number; urgency?: "very-low" | "low" | "normal" | "high"; topic?: string }): Promise<SendResult> {
    try {
      const body = await encryptPayload(te.encode(payload), sub.p256dh, sub.auth);
      const jwt = await this.vapidJwt(new URL(sub.endpoint).origin);
      const headers: Record<string, string> = {
        Authorization: `vapid t=${jwt}, k=${this.cfg.publicKey}`,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(opts.ttl),
        Urgency: opts.urgency ?? "high",
      };
      if (opts.topic) headers.Topic = opts.topic;
      const res = await fetch(sub.endpoint, { method: "POST", headers, body, signal: AbortSignal.timeout(15000) });
      if (res.ok) { await res.body?.cancel(); return { ok: true, status: res.status, gone: false }; }
      const text = (await res.text().catch(() => "")).slice(0, 300);
      // 404/410: subscription expired or unsubscribed at the push service -> remove it.
      return { ok: false, status: res.status, gone: res.status === 404 || res.status === 410, error: text || res.statusText };
    } catch (e) {
      return { ok: false, status: 0, gone: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
