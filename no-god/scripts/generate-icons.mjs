// Renders every app icon / notification image from the NO GOD mark into public/icons.
// Uses the pre-installed Playwright Chromium so the wordmark is drawn with the real bundled fonts.
//   npm run icons
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/icons");
mkdirSync(out, { recursive: true });
const font = (p) => pathToFileURL(join(root, "node_modules", p)).href;

const MARK = (stroke = true) => `
<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9d5ff"/><stop offset=".55" stop-color="#a855f7"/><stop offset="1" stop-color="#5b21b6"/></linearGradient>
    <linearGradient id="s" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7f1d1d"/><stop offset=".5" stop-color="#e11d48"/><stop offset="1" stop-color="#fda4af"/></linearGradient>
    <filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g filter="${stroke ? "url(#g)" : ""}">
    <path d="M 50.3 19.8 A 22 22 0 0 1 21.5 51.4" fill="none" stroke="url(#r)" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M 13.7 44.2 A 22 22 0 0 1 35.2 10.2" fill="none" stroke="url(#r)" stroke-width="3.2" stroke-linecap="round" opacity=".55"/>
    <circle cx="32" cy="32" r="5.2" fill="none" stroke="#f5f3f7" stroke-width="1.4" opacity=".85"/>
    <path d="M 12 54 L 54 8" stroke="url(#s)" stroke-width="3.6" stroke-linecap="round"/>
  </g>
</svg>`;

const MONO = `
<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#fff" stroke-linecap="round">
  <path d="M 50.3 19.8 A 22 22 0 0 1 21.5 51.4" stroke-width="5"/>
  <path d="M 13.7 44.2 A 22 22 0 0 1 35.2 10.2" stroke-width="5"/>
  <circle cx="32" cy="32" r="5.5" stroke-width="3.4"/>
  <path d="M 12 54 L 54 8" stroke-width="5.4"/>
</svg>`;

const css = `
@font-face { font-family: SG; src: url(${font("@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2")}); font-weight: 300 700; }
@font-face { font-family: PA; src: url(${font("@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2")}); font-weight: 600; }
*{margin:0;box-sizing:border-box} html,body{background:transparent}
.bg{background:radial-gradient(ellipse 90% 70% at 70% 0%,rgba(91,33,182,.55),transparent 60%),radial-gradient(ellipse 70% 60% at 0% 100%,rgba(127,29,29,.55),transparent 60%),radial-gradient(circle at 50% 50%,#120a24,#05030a 75%)}
.stars{position:absolute;inset:0;background-image:radial-gradient(1px 1px at 12% 22%,#fff9,transparent),radial-gradient(1px 1px at 78% 14%,#fff8,transparent),radial-gradient(1.5px 1.5px at 66% 72%,#c4b5fd,transparent),radial-gradient(1px 1px at 30% 84%,#fff7,transparent),radial-gradient(1px 1px at 88% 58%,#fda4afaa,transparent),radial-gradient(1px 1px at 46% 38%,#fff6,transparent),radial-gradient(1px 1px at 20% 60%,#fff5,transparent),radial-gradient(1.2px 1.2px at 92% 90%,#fff8,transparent)}
.word{font-family:SG;font-weight:700;letter-spacing:.32em;color:#f5f3f7;text-shadow:0 0 24px rgba(168,85,247,.55)}
.ar{font-family:PA;font-weight:600;color:#f5f3f7;direction:rtl}
`;

const tile = (size, { pad, radius, full }) => `
<div class="${full ? "bg" : ""}" style="position:relative;width:${size}px;height:${size}px;${full ? "" : `padding:${size * 0.04}px`}">
  ${full ? "" : `<div class="bg" style="position:absolute;inset:${size * 0.04}px;border-radius:${radius}px;border:${Math.max(1, size / 160)}px solid rgba(168,85,247,.35);box-shadow:0 0 ${size / 10}px rgba(168,85,247,.25) inset"></div>`}
  <div class="stars"></div>
  <div style="position:absolute;inset:${pad}px">${MARK()}</div>
</div>`;

const banner = (w, h) => `
<div class="bg" style="position:relative;width:${w}px;height:${h}px;overflow:hidden">
  <div class="stars"></div><div class="stars" style="transform:scale(1.7) rotate(40deg);opacity:.6"></div>
  <div style="position:absolute;left:50%;top:50%;width:${h * 1.25}px;height:${h * 1.25}px;transform:translate(-50%,-50%);border-radius:50%;border:1px solid rgba(168,85,247,.18);box-shadow:0 0 120px rgba(168,85,247,.18)"></div>
  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${h * 0.05}px">
    <div style="width:${h * 0.36}px;height:${h * 0.36}px">${MARK()}</div>
    <div class="word" style="font-size:${h * 0.15}px;padding-left:.32em">NO GOD</div>
    <div class="ar" style="font-size:${h * 0.065}px;opacity:.8">لا إله · فقط الكون</div>
  </div>
</div>`;

const jobs = [
  { file: "icon-192.png", w: 192, h: 192, html: tile(192, { pad: 34, radius: 40 }), transparent: true },
  { file: "icon-512.png", w: 512, h: 512, html: tile(512, { pad: 90, radius: 108 }), transparent: true },
  { file: "maskable-512.png", w: 512, h: 512, html: tile(512, { pad: 128, full: true }) },
  { file: "apple-touch-icon.png", w: 180, h: 180, html: tile(180, { pad: 34, full: true }) },
  { file: "badge-96.png", w: 96, h: 96, html: `<div style="width:96px;height:96px;padding:6px">${MONO}</div>`, transparent: true },
  { file: "notification-banner.png", w: 1024, h: 512, html: banner(1024, 512) },
  { file: "og-image.png", w: 1200, h: 630, html: banner(1200, 630) },
];

writeFileSync(join(out, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#07040e"/>${MARK(false).replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "")}</svg>\n`);

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const tmp = join(tmpdir(), `nogod-icon-${process.pid}.html`);
for (const j of jobs) {
  await page.setViewportSize({ width: j.w, height: j.h });
  writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${j.html}</body>`);
  await page.goto(pathToFileURL(tmp).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, j.file), omitBackground: !!j.transparent, clip: { x: 0, y: 0, width: j.w, height: j.h } });
  console.log("wrote", j.file);
}
rmSync(tmp);
await browser.close();
