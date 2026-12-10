import { FILES } from "./static/manifest";

const SECURITY: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; " +
    "connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function cacheControl(path: string): string {
  if (path.startsWith("/assets/")) return "public, max-age=31536000, immutable"; // hashed file names
  if (path.startsWith("/icons/")) return "public, max-age=86400";
  return "no-cache"; // index.html, sw.js, manifest.json: always revalidate so deploys show up immediately
}

/** Serves the embedded Vite build. Unknown extension-less paths fall back to index.html (SPA: /admin). */
export function serveStatic(req: Request): Response {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const url = new URL(req.url);
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  let file = FILES[path];
  if (!file && !/\.[a-z0-9]+$/i.test(path)) { path = "/index.html"; file = FILES[path]; }
  if (!file) return new Response("Not found", { status: 404, headers: { ...SECURITY, "Content-Type": "text/plain; charset=utf-8" } });

  const headers: Record<string, string> = { ...SECURITY, "Content-Type": file.type, ETag: file.etag, "Cache-Control": cacheControl(path) };
  if (path === "/sw.js") headers["Service-Worker-Allowed"] = "/";
  if (req.headers.get("If-None-Match") === file.etag) return new Response(null, { status: 304, headers });
  return new Response(req.method === "HEAD" ? null : file.body, { headers });
}
