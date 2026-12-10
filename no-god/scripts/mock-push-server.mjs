// A local stand-in for a browser push service (FCM / Mozilla / Apple), used by the e2e test.
// It VERIFIES the VAPID JWT (ES256, via `jose`) and DECRYPTS the aes128gcm payload (via `http_ece`)
// using the subscriber private keys registered by the test — i.e. independent implementations.
import http from "node:http";
import ece from "http_ece";
import { importJWK, jwtVerify } from "jose";

const port = Number(process.env.MOCK_PUSH_PORT || 8899);
const subscribers = new Map(); // id -> { ecdh, auth, behaviour }
export const received = [];

export function startMockPush({ vapidPublicKey }) {
  const vapidJwk = {
    kty: "EC", crv: "P-256",
    x: Buffer.from(vapidPublicKey, "base64url").subarray(1, 33).toString("base64url"),
    y: Buffer.from(vapidPublicKey, "base64url").subarray(33, 65).toString("base64url"),
  };
  const server = http.createServer(async (req, res) => {
    const id = req.url.split("/").pop();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const sub = subscribers.get(id);
    const record = { id, headers: req.headers, ok: false };
    try {
      if (!sub) throw Object.assign(new Error("unknown"), { status: 410 });
      if (sub.behaviour === "gone") throw Object.assign(new Error("gone"), { status: 410 });
      const m = /^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization || "");
      if (!m) throw Object.assign(new Error("no vapid header"), { status: 401 });
      if (m[2] !== vapidPublicKey) throw Object.assign(new Error("k mismatch"), { status: 403 });
      const { payload } = await jwtVerify(m[1], await importJWK(vapidJwk, "ES256"), { audience: `http://127.0.0.1:${port}` });
      if (!/^(mailto:|https:\/\/)/.test(payload.sub)) throw Object.assign(new Error("bad sub"), { status: 403 });
      if (req.headers["content-encoding"] !== "aes128gcm") throw Object.assign(new Error("bad encoding"), { status: 400 });
      const plain = ece.decrypt(body, { version: "aes128gcm", privateKey: sub.ecdh, authSecret: sub.auth });
      record.payload = JSON.parse(plain.toString("utf8"));
      record.jwt = payload;
      record.ok = true;
      res.writeHead(201).end();
    } catch (e) {
      record.error = e.message;
      res.writeHead(e.status || 400).end(e.message);
    }
    received.push(record);
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r(server)));
}

export function registerSubscriber(id, ecdh, authB64u, behaviour = "ok") {
  subscribers.set(id, { ecdh, auth: authB64u, behaviour });
}
export const mockEndpoint = (id) => `http://127.0.0.1:${port}/push/${id}`;
