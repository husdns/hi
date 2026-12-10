// Generates a VAPID key pair for Web Push. Prints the public key (for wrangler.jsonc vars)
// and the private key (store as a secret: `npx wrangler secret put VAPID_PRIVATE_KEY`).
const { webcrypto: c } = await import('node:crypto');
const kp = await c.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = Buffer.from(await c.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
const jwk = await c.subtle.exportKey('jwk', kp.privateKey);
console.log(JSON.stringify({ publicKey: pub, privateKey: jwk.d }));
