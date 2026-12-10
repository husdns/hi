// Serves the embedded front-end with security headers, long caching for hashed
// assets and SPA fallback to index.html.
import { STATIC } from './static.gen';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; " +
  "connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

const cache = new Map<string, Uint8Array>();
function body(path: string): BodyInit {
  const f = STATIC[path];
  if (f.text != null) return f.text;
  let b = cache.get(path);
  if (!b) {
    const bin = atob(f.b64!);
    b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    cache.set(path, b);
  }
  return b;
}

export function serveStatic(req: Request, url: URL): Response {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405 });
  let path = url.pathname;
  if (path.endsWith('/')) path += 'index.html';
  let f = STATIC[path];
  let status = 200;
  if (!f) {
    // Unknown file under /assets → 404; anything else is a client-side route.
    if (path.startsWith('/assets/') || /\.[a-z0-9]{2,5}$/i.test(path)) return new Response('Not Found', { status: 404 });
    path = '/index.html'; f = STATIC[path];
  }
  const headers = new Headers({
    'content-type': f.type,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (f.type.startsWith('text/html')) headers.set('content-security-policy', CSP);
  if (path === '/sw.js') headers.set('service-worker-allowed', '/');
  return new Response(req.method === 'HEAD' ? null : body(path), { status, headers });
}
