// Generates a VAPID key pair for Web Push. Prints the commands to store them as Worker secrets.
// The private key is printed ONLY to your terminal — never commit it or put it in frontend code.
import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pub = publicKey.export({ format: "jwk" });
const priv = privateKey.export({ format: "jwk" });
const b64u = (b) => Buffer.from(b).toString("base64url");
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, "base64url"), Buffer.from(pub.y, "base64url")]);

const out = { VAPID_PUBLIC_KEY: b64u(raw), VAPID_PRIVATE_KEY: priv.d };
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(out));
} else {
  console.log("\nVAPID keys generated.\n");
  console.log("VAPID_PUBLIC_KEY =", out.VAPID_PUBLIC_KEY);
  console.log("VAPID_PRIVATE_KEY = (hidden — piped below)\n");
  console.log("Store them as secrets (run each, paste the value when prompted):\n");
  console.log("  npx wrangler secret put VAPID_PUBLIC_KEY    # paste:", out.VAPID_PUBLIC_KEY);
  console.log("  npx wrangler secret put VAPID_PRIVATE_KEY   # paste:", out.VAPID_PRIVATE_KEY);
  console.log("\nKeep the private key safe. Changing keys later invalidates every existing subscription.\n");
}
