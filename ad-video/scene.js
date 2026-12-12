/* Luxury TikTok account ad — deterministic frame renderer.
 * render(t) draws the frame at time t (seconds, 0..15) on a 1080x1920 canvas.
 * All data comes from the original screenshot (assets/source.jpg). */
'use strict';

const params = new URLSearchParams(location.search);
const CFG = {
  handle: '@insapoee',
  followers: 18.6, likes: 1.2, following: 1,
  price: '$10',
  contact: params.get('contact') || '@insapoee',
  title: params.get('title') || 'عروض خاصة بـ10$ اسيا',
};

const W = 1080, H = 1920, DUR = 15;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');

/* ---------- math ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const eOutCubic = k => 1 - Math.pow(1 - k, 3);
const eInOutCubic = k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eOutExpo = k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
const eInCubic = k => k * k * k;
const eOutBack = k => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- palette ---------- */
function gold(c, y0, y1) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#fff3c4');
  g.addColorStop(.28, '#e9c766');
  g.addColorStop(.5, '#b8862b');
  g.addColorStop(.62, '#f5dc8c');
  g.addColorStop(.85, '#c8963a');
  g.addColorStop(1, '#7a5418');
  return g;
}
function silver(c, y0, y1) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(.45, '#c9ccd2');
  g.addColorStop(.55, '#8e939b');
  g.addColorStop(1, '#e4e6ea');
  return g;
}
const GOLD = '#d9b45a';

/* ---------- assets ---------- */
let avatar, profile, grain = [], buf, bctx;
const dust = [], burst = [];

async function init() {
  await Promise.all([
    "500 40px Messiri", "700 40px Messiri", "600 40px Cinzel", "900 40px Cinzel", "600 40px Playfair", "700 40px Playfair", "600 40px Plex", "700 40px Plex",
  ].map(f => document.fonts.load(f, 'تبحث $10 abc')));
  await document.fonts.ready;
  avatar = new Image();
  avatar.src = 'assets/avatar.png';
  await avatar.decode();
  profile = await buildProfile();

  const r = rng(7);
  for (let i = 0; i < 4; i++) {
    const g = document.createElement('canvas'); g.width = 540; g.height = 960;
    const gc = g.getContext('2d'); const id = gc.createImageData(540, 960);
    for (let p = 0; p < id.data.length; p += 4) { const v = r() * 255; id.data[p] = id.data[p + 1] = id.data[p + 2] = v; id.data[p + 3] = 255; }
    gc.putImageData(id, 0, 0); grain.push(g);
  }
  for (let i = 0; i < 90; i++) dust.push({ x: r() * W, y: r() * H, z: .3 + r() * .7, s: r() * 6.28, sp: 8 + r() * 26 });
  for (let i = 0; i < 70; i++) { const a = r() * 6.28; burst.push({ a, v: 300 + r() * 900, z: .4 + r() * .6, s: 1.5 + r() * 4 }); }
  buf = document.createElement('canvas'); buf.width = W; buf.height = H; bctx = buf.getContext('2d');
  return true;
}

/* ---------- full profile screenshot with the new title ---------- */
async function buildProfile() {
  const src = new Image(); src.src = 'assets/source.jpg'; await src.decode();
  const p = document.createElement('canvas'); p.width = src.naturalWidth; p.height = src.naturalHeight;
  const c = p.getContext('2d');
  c.drawImage(src, 0, 0);
  // the background of the screenshot is pure black: erase the old title + badge row only
  c.fillStyle = '#000'; c.fillRect(436, 80, 750, 100);
  c.font = '600 66px Plex'; c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#fff'; c.fillText(CFG.title, 1166, 150);
  const w = c.measureText(CFG.title).width;
  // original "9+" badge pixels, re-placed after the new title
  c.drawImage(src, 444, 95, 96, 65, 1166 - w - 20 - 96, 95, 96, 65);
  return p;
}

function drawProfileCard(c, t, cx, cy, w, a, rotY, frameK) {
  if (a <= 0) return;
  const h = w * profile.height / profile.width;          // uniform scale: never distorted
  const pad = w * .028, R = w * .045;
  const sx = Math.max(.02, Math.cos(rotY));
  c.save(); c.globalAlpha *= a;
  halo(c, cx, cy, w * 1.05, 1);
  c.translate(cx, cy); c.scale(sx, 1);
  const x = -w / 2 - pad, y = -h / 2 - pad, fw = w + pad * 2, fh = h + pad * 2;
  // frame body
  c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 70; c.shadowOffsetY = 30;
  roundRect(c, x, y, fw, fh, R); c.fillStyle = '#0b0a08'; c.fill();
  c.shadowColor = 'transparent';
  // metallic gold frame (rotating conic highlight)
  const cg = c.createConicGradient(t * .7, 0, 0);
  cg.addColorStop(0, '#fff2c2'); cg.addColorStop(.12, '#b98a2e'); cg.addColorStop(.3, '#f0d389');
  cg.addColorStop(.5, '#7a5218'); cg.addColorStop(.68, '#f7e3a2'); cg.addColorStop(.85, '#a77826'); cg.addColorStop(1, '#fff2c2');
  c.save(); c.globalAlpha *= frameK;
  c.shadowColor = 'rgba(240,195,100,.7)'; c.shadowBlur = 40;
  roundRect(c, x, y, fw, fh, R); c.lineWidth = pad * .55; c.strokeStyle = cg; c.stroke();
  c.shadowBlur = 0;
  roundRect(c, x + pad * .62, y + pad * .62, fw - pad * 1.24, fh - pad * 1.24, R * .8);
  c.lineWidth = 1.6; c.strokeStyle = 'rgba(250,228,160,.85)'; c.stroke();
  // corner diamonds
  for (const [dx, dy] of [[x, y], [x + fw, y], [x, y + fh], [x + fw, y + fh]]) {
    c.save(); c.translate(dx, dy); c.rotate(Math.PI / 4);
    c.fillStyle = gold(c, -10, 10); c.shadowColor = 'rgba(255,215,130,.9)'; c.shadowBlur = 16;
    c.fillRect(-9, -9, 18, 18); c.restore();
  }
  c.restore();
  // the screenshot itself, whole and uncropped
  c.save(); roundRect(c, -w / 2, -h / 2, w, h, R * .6); c.clip();
  c.drawImage(profile, -w / 2, -h / 2, w, h);
  const shx = -rotY * w * 1.2 + Math.sin(t * .8) * w * .15;
  const sh = c.createLinearGradient(shx - w * .4, -h / 2, shx + w * .4, h / 2);
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,245,220,.10)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sh; c.fillRect(-w / 2, -h / 2, w, h);
  c.restore();
  c.restore();
}

/* ---------- primitives ---------- */
function font(c, w, px, fam) { c.font = `${w} ${px}px ${fam}`; }

function glowText(c, txt, x, y, { fill, glow = 'rgba(230,190,90,.55)', blur = 40, alpha = 1, spacing = 0, rtl = false }) {
  c.save();
  c.globalAlpha *= alpha;
  c.direction = rtl ? 'rtl' : 'ltr';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.letterSpacing = spacing + 'px';
  // letterSpacing adds trailing space after the last glyph; compensate so the text stays centred
  const dx = rtl ? 0 : spacing / 2;
  if (glow) { c.shadowColor = glow; c.shadowBlur = blur; c.fillStyle = fill; c.fillText(txt, x + dx, y); }
  c.shadowBlur = 0; c.shadowColor = 'transparent';
  c.fillStyle = fill; c.fillText(txt, x + dx, y);
  c.restore();
}

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

function glassCard(c, x, y, w, h, r, a = 1) {
  c.save(); c.globalAlpha *= a;
  // drop shadow
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 50; c.shadowOffsetY = 20;
  roundRect(c, x, y, w, h, r);
  const f = c.createLinearGradient(x, y, x + w, y + h);
  f.addColorStop(0, 'rgba(255,255,255,.085)'); f.addColorStop(.5, 'rgba(255,255,255,.035)'); f.addColorStop(1, 'rgba(255,255,255,.06)');
  c.fillStyle = 'rgba(14,14,16,.82)'; c.fill();
  c.shadowColor = 'transparent';
  c.fillStyle = f; c.fill();
  // top inner highlight
  c.save(); c.clip();
  const hl = c.createLinearGradient(0, y, 0, y + h * .5);
  hl.addColorStop(0, 'rgba(255,255,255,.10)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = hl; c.fillRect(x, y, w, h * .5);
  c.restore();
  // hairline border silver -> gold
  const b = c.createLinearGradient(x, y, x + w, y + h);
  b.addColorStop(0, 'rgba(255,255,255,.55)'); b.addColorStop(.35, 'rgba(255,255,255,.10)');
  b.addColorStop(.7, 'rgba(217,180,90,.25)'); b.addColorStop(1, 'rgba(240,205,120,.75)');
  roundRect(c, x + .75, y + .75, w - 1.5, h - 1.5, r);
  c.lineWidth = 1.5; c.strokeStyle = b; c.stroke();
  c.restore();
}

function sweep(c, x, y, w, h, k, width = 160, a = .35) { // diagonal light sweep, k 0..1
  if (k <= 0 || k >= 1) return;
  const px = lerp(x - width * 2, x + w + width, k);
  const g = c.createLinearGradient(px, y, px + width, y + h * .35);
  g.addColorStop(0, 'rgba(255,240,200,0)'); g.addColorStop(.5, `rgba(255,245,215,${a})`); g.addColorStop(1, 'rgba(255,240,200,0)');
  c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x, y, w, h); c.restore();
}

function streak(c, cx, cy, len, thick, a) { // anamorphic flare
  if (a <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a;
  c.translate(cx, cy); c.scale(len / thick, 1);
  let g = c.createRadialGradient(0, 0, 0, 0, 0, thick);
  g.addColorStop(0, 'rgba(255,236,190,.95)'); g.addColorStop(.25, 'rgba(232,186,92,.45)'); g.addColorStop(1, 'rgba(200,140,40,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, thick, 0, 6.283); c.fill();
  c.restore();
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a;
  g = c.createRadialGradient(cx, cy, 0, cx, cy, thick * 6);
  g.addColorStop(0, 'rgba(255,230,170,.55)'); g.addColorStop(1, 'rgba(255,200,100,0)');
  c.fillStyle = g; c.fillRect(cx - thick * 6, cy - thick * 6, thick * 12, thick * 12);
  c.restore();
}

function rays(c, cx, cy, r, rot, a, n = 14) {
  if (a <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.translate(cx, cy); c.rotate(rot);
  for (let i = 0; i < n; i++) {
    c.rotate(6.283 / n);
    const w = (i % 3 === 0 ? .07 : .035);
    const g = c.createLinearGradient(0, 0, r, 0);
    g.addColorStop(0, `rgba(240,200,110,${.22 * a})`); g.addColorStop(1, 'rgba(240,200,110,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(r, -r * w); c.lineTo(r, r * w); c.closePath(); c.fill();
  }
  c.restore();
}

function halo(c, cx, cy, r, a, col = '232,190,100') {
  if (a <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, `rgba(${col},${.35 * a})`); g.addColorStop(.4, `rgba(${col},${.12 * a})`); g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2); c.restore();
}

function goldRule(c, cx, y, half, a) {
  if (a <= 0 || half <= 0) return;
  c.save(); c.globalAlpha *= a;
  const g = c.createLinearGradient(cx - half, 0, cx + half, 0);
  g.addColorStop(0, 'rgba(217,180,90,0)'); g.addColorStop(.5, 'rgba(250,225,150,1)'); g.addColorStop(1, 'rgba(217,180,90,0)');
  c.fillStyle = g; c.fillRect(cx - half, y - 1, half * 2, 2);
  c.translate(cx, y); c.rotate(Math.PI / 4); c.fillStyle = '#f2d78f'; c.fillRect(-5, -5, 10, 10);
  c.restore();
}

/* ---------- icons (line art) ---------- */
function icon(c, kind, cx, cy, s, a) {
  c.save(); c.globalAlpha *= a; c.translate(cx, cy);
  // medallion
  c.beginPath(); c.arc(0, 0, s, 0, 6.283);
  const f = c.createRadialGradient(-s * .3, -s * .4, 2, 0, 0, s);
  f.addColorStop(0, 'rgba(240,205,120,.28)'); f.addColorStop(1, 'rgba(240,205,120,.04)');
  c.fillStyle = f; c.fill();
  c.lineWidth = 1.5; c.strokeStyle = 'rgba(240,210,130,.7)'; c.stroke();
  c.strokeStyle = gold(c, -s * .5, s * .5); c.fillStyle = gold(c, -s * .5, s * .5);
  c.lineWidth = s * .085; c.lineCap = 'round'; c.lineJoin = 'round';
  const u = s / 46;
  if (kind === 'followers') {
    c.beginPath(); c.arc(-6 * u, -8 * u, 9 * u, 0, 6.283); c.stroke();
    c.beginPath(); c.arc(-6 * u, 22 * u, 17 * u, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    c.beginPath(); c.arc(13 * u, -4 * u, 7 * u, -1.9, 1.5); c.stroke();
    c.beginPath(); c.arc(13 * u, 21 * u, 13 * u, Math.PI * 1.45, Math.PI * 1.95); c.stroke();
  } else if (kind === 'likes') {
    c.beginPath();
    c.moveTo(0, 17 * u);
    c.bezierCurveTo(-26 * u, 0, -20 * u, -22 * u, 0, -10 * u);
    c.bezierCurveTo(20 * u, -22 * u, 26 * u, 0, 0, 17 * u);
    c.closePath(); c.stroke();
  } else if (kind === 'following') {
    c.beginPath(); c.arc(-4 * u, -8 * u, 9 * u, 0, 6.283); c.stroke();
    c.beginPath(); c.arc(-4 * u, 22 * u, 17 * u, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    c.beginPath(); c.moveTo(17 * u, -6 * u); c.lineTo(17 * u, 8 * u); c.moveTo(10 * u, 1 * u); c.lineTo(24 * u, 1 * u); c.stroke();
  } else if (kind === 'globe') {
    c.beginPath(); c.arc(0, 0, 17 * u, 0, 6.283); c.stroke();
    c.beginPath(); c.ellipse(0, 0, 7 * u, 17 * u, 0, 0, 6.283); c.stroke();
    c.beginPath(); c.moveTo(-17 * u, 0); c.lineTo(17 * u, 0); c.stroke();
  } else if (kind === 'chat') {
    c.beginPath(); c.roundRect(-18 * u, -14 * u, 36 * u, 24 * u, 8 * u); c.stroke();
    c.beginPath(); c.moveTo(-6 * u, 10 * u); c.lineTo(-10 * u, 19 * u); c.lineTo(3 * u, 10 * u); c.stroke();
  }
  c.restore();
}

/* ---------- avatar ---------- */
function drawAvatar(c, t, cx, cy, r, a, rotY, ringK) {
  if (a <= 0) return;
  const sx = Math.max(.02, Math.cos(rotY));
  c.save(); c.globalAlpha *= a;
  halo(c, cx, cy, r * 2.4, 1);
  // conic ring
  const rot = t * .9;
  c.save(); c.translate(cx, cy); c.scale(sx, 1);
  const ringR = r * 1.075;
  const cg = c.createConicGradient(rot, 0, 0);
  cg.addColorStop(0, '#fff2c2'); cg.addColorStop(.12, '#b98a2e'); cg.addColorStop(.3, '#f0d389');
  cg.addColorStop(.5, '#6e4a14'); cg.addColorStop(.68, '#f7e3a2'); cg.addColorStop(.85, '#a77826'); cg.addColorStop(1, '#fff2c2');
  c.lineCap = 'round';
  c.shadowColor = 'rgba(240,195,100,.75)'; c.shadowBlur = 38;
  c.strokeStyle = cg; c.lineWidth = r * .045;
  c.beginPath(); c.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + 6.2832 * ringK); c.stroke();
  c.shadowBlur = 0;
  c.lineWidth = 2; c.strokeStyle = `rgba(230,232,236,${.55 * ringK})`;
  c.beginPath(); c.arc(0, 0, r * 1.15, Math.PI / 2, Math.PI / 2 + 6.2832 * ringK); c.stroke();
  // tick marks on outer ring
  c.globalAlpha *= ringK;
  for (let i = 0; i < 4; i++) {
    const ang = rot * .4 + i * Math.PI / 2;
    c.save(); c.rotate(ang); c.translate(r * 1.15, 0); c.rotate(Math.PI / 4);
    c.fillStyle = '#f4dc98'; c.fillRect(-5, -5, 10, 10); c.restore();
  }
  c.restore();
  // photo (no distortion: uniform scale; rotY only simulates perspective)
  c.save(); c.translate(cx, cy); c.scale(sx, 1);
  c.beginPath(); c.arc(0, 0, r, 0, 6.283); c.closePath();
  c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 60; c.fillStyle = '#111'; c.fill(); c.shadowBlur = 0;
  c.save(); c.clip();
  c.drawImage(avatar, -r, -r, r * 2, r * 2);
  // soft edge vignette only - the photo itself is not recoloured
  const v = c.createRadialGradient(0, -r * .15, r * .45, 0, 0, r);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.35)');
  c.fillStyle = v; c.fillRect(-r, -r, r * 2, r * 2);
  // specular sheen that travels with the rotation
  const shx = -rotY * r * 2.2 + Math.sin(t * .8) * r * .3;
  const sh = c.createLinearGradient(shx - r, -r, shx + r, r);
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,245,220,.16)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sh; c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
  c.lineWidth = 3; c.strokeStyle = 'rgba(255,240,200,.6)'; c.beginPath(); c.arc(0, 0, r, 0, 6.283); c.stroke();
  c.restore();
  c.restore();
}

/* ---------- background ---------- */
function background(c, t) {
  c.fillStyle = '#030303'; c.fillRect(0, 0, W, H);
  const lift = prog(t, .2, 2.5);
  const g = c.createRadialGradient(W / 2, H * .42, 0, W / 2, H * .42, H * .75);
  g.addColorStop(0, `rgba(34,30,26,${.25 + .75 * lift})`); g.addColorStop(.5, `rgba(16,15,15,${.6 * lift})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // slow drifting smoke-like light pools
  for (let i = 0; i < 3; i++) {
    const x = W * (.2 + .6 * ((i * .37 + t * .015) % 1)), y = H * (.25 + .25 * i) + Math.sin(t * .4 + i) * 60;
    halo(c, x, y, 520, .22 * lift, i === 1 ? '190,195,205' : '200,160,90');
  }
}

function particles(c, t, a) {
  if (a <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    const y = ((p.y - t * p.sp * p.z) % H + H) % H;
    const x = p.x + Math.sin(t * .6 + p.s) * 22 * p.z;
    const tw = .5 + .5 * Math.sin(t * 2.3 + p.s * 3);
    const r = 1.2 + 3.2 * p.z;
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, `rgba(255,228,160,${.55 * a * p.z * tw})`); g.addColorStop(1, 'rgba(255,210,120,0)');
    c.fillStyle = g; c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  }
  c.restore();
}

function burstFx(c, t, t0, cx, cy) {
  const k = prog(t, t0, t0 + 1.8); if (k <= 0 || k >= 1) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  const e = eOutExpo(k);
  for (const p of burst) {
    const d = p.v * e * p.z;
    const x = cx + Math.cos(p.a) * d, y = cy + Math.sin(p.a) * d * .9 + k * k * 120;
    const al = (1 - k) * p.z;
    const r = p.s * (1.4 - k * .6);
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, `rgba(255,236,180,${al})`); g.addColorStop(1, 'rgba(255,200,100,0)');
    c.fillStyle = g; c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  }
  c.restore();
}

function finish(c, t, frame) {
  // vignette
  const v = c.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .72);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.78)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
  // film grain
  c.save(); c.globalAlpha = .07; c.globalCompositeOperation = 'overlay';
  const gi = grain[frame % 4], ox = (frame * 137) % 300, oy = (frame * 71) % 300;
  c.drawImage(gi, -ox, -oy, W + 600, H + 600);
  c.restore();
}

/* ---------- number formatting for counters ---------- */
function fmtK(v, unit, dec) { return v.toFixed(dec) + unit; }

/* ---------- scenes ---------- */
function scene1(c, t) { // 0-3 "تبحث عن حساب مميز؟"
  if (t > 2.55) return;
  const exit = eInCubic(prog(t, 2.05, 2.5));
  const cy = 900;
  streak(c, W / 2, cy, lerp(80, 1300, eOutCubic(prog(t, .15, 1.0))), 26, Math.sin(Math.PI * prog(t, .15, 1.9)) * .9);
  c.save();
  const s = lerp(1, 1.22, exit);
  c.translate(W / 2, cy); c.scale(s, s); c.translate(-W / 2, -cy);
  c.globalAlpha = 1 - exit;
  if (exit > 0) c.filter = `blur(${exit * 18}px)`;

  // small premium label
  const la = eOutCubic(prog(t, .9, 1.5));
  font(c, 600, 30, 'Cinzel');
  glowText(c, 'PREMIUM  ACCOUNT', W / 2, cy - 240 + (1 - la) * 20, { fill: silver(c, cy - 260, cy - 220), glow: null, alpha: la, spacing: 14 });
  goldRule(c, W / 2, cy - 190, 260 * eOutCubic(prog(t, 1.0, 1.8)), la);

  // headline with blur-to-sharp, scale and RTL wipe
  const k = prog(t, .32, 1.05), e = eOutExpo(k);
  if (k > 0) {
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, W, H);
    const hs = lerp(1.18, 1, e);
    bctx.save(); bctx.translate(W / 2, cy); bctx.scale(hs, hs); bctx.translate(-W / 2, -cy);
    font(bctx, 500, 84, 'Messiri');
    glowText(bctx, 'تبحث عن', W / 2, cy - 70, { fill: silver(bctx, cy - 110, cy - 30), glow: 'rgba(255,255,255,.25)', blur: 20, rtl: true });
    font(bctx, 700, 136, 'Messiri');
    glowText(bctx, 'حساب مميز؟', W / 2, cy + 60, { fill: gold(bctx, cy - 10, cy + 130), rtl: true, blur: 50 });
    bctx.restore();
    // reveal from right to left (reading direction) with a feathered edge
    const edge = lerp(W + 200, -300, eOutCubic(k));
    bctx.globalCompositeOperation = 'destination-in';
    const m = bctx.createLinearGradient(edge, 0, edge + 220, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
    bctx.fillStyle = m; bctx.fillRect(0, 0, W, H);
    bctx.globalCompositeOperation = 'source-over';
    c.save();
    const bl = (1 - e) * 16 + exit * 18;
    c.filter = bl > .3 ? `blur(${bl}px)` : 'none';
    c.drawImage(buf, 0, 0);
    c.restore();
    // shimmer pass after landing
    c.save(); c.filter = 'none';
    const sk = prog(t, 1.15, 1.95);
    if (sk > 0 && sk < 1) {
      bctx.clearRect(0, 0, W, H);
      font(bctx, 700, 136, 'Messiri'); bctx.direction = 'rtl'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillStyle = '#fff'; bctx.fillText('حساب مميز؟', W / 2, cy + 60);
      bctx.globalCompositeOperation = 'source-in';
      const px = lerp(W + 200, -400, sk);
      const g = bctx.createLinearGradient(px, 0, px + 260, 0);
      g.addColorStop(0, 'rgba(255,250,230,0)'); g.addColorStop(.5, 'rgba(255,250,230,.85)'); g.addColorStop(1, 'rgba(255,250,230,0)');
      bctx.fillStyle = g; bctx.fillRect(0, 0, W, H); bctx.globalCompositeOperation = 'source-over';
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = (1 - exit) * .8; c.drawImage(buf, 0, 0);
    }
    c.restore();
  }
  goldRule(c, W / 2, cy + 190, 180 * eOutCubic(prog(t, 1.1, 1.9)), eOutCubic(prog(t, 1.1, 1.6)));
  c.restore();
  // impact flash
  const f = Math.max(0, 1 - Math.abs(t - .5) / .18);
  if (f > 0) halo(c, W / 2, cy, 900, f * 1.4, '255,225,160');
}

function avatarState(t) { // hero shot 2.5-7.5 s (5 s of profile photo)
  const inK = prog(t, 2.5, 3.8);
  const out = eInCubic(prog(t, 7.1, 7.5));
  return {
    a: eOutCubic(prog(t, 2.5, 3.2)) * (1 - out),
    rotY: lerp(-1.25, 0, eOutCubic(inK)) + Math.sin((t - 2.5) * 1.4) * .1,
    cx: W / 2,
    cy: 760 - Math.sin(t * 1.1) * 6 - out * 80,
    r: 270 * lerp(.72, 1, eOutCubic(inK)) * (1 + .03 * prog(t, 3.8, 7.1)) * (1 + out * .3),
    ring: eOutCubic(prog(t, 2.75, 4.0)),
  };
}

function scene2(c, t) { // 3-6 avatar + SPECIAL OFFERS
  if (t < 2.45 || t > 7.55) return;
  const s = avatarState(t);
  rays(c, s.cx, s.cy, s.r * 4, t * .12, s.a);
  drawProfileCard(c, t, s.cx, s.cy, s.r * 3.3, s.a, s.rotY, s.ring);

  const textOut = eInCubic(prog(t, 7.05, 7.5));
  {
    // "SPECIAL" silver, tracking in
    const k1 = eOutExpo(prog(t, 3.4, 4.4));
    c.save(); c.globalAlpha = 1 - textOut; c.translate(0, -textOut * 60);
    if (k1 < .98) c.filter = `blur(${(1 - k1) * 12}px)`;
    font(c, 600, 76, 'Cinzel');
    glowText(c, 'SPECIAL', W / 2, 1235, { fill: silver(c, 1200, 1270), glow: 'rgba(255,255,255,.25)', blur: 20, alpha: k1, spacing: lerp(60, 26, k1) });
    c.filter = 'none';
    const k2 = eOutExpo(prog(t, 3.65, 4.6));
    if (k2 < .98) c.filter = `blur(${(1 - k2) * 14}px)`;
    c.save(); const sc = lerp(1.25, 1, k2); c.translate(W / 2, 1360); c.scale(sc, sc); c.translate(-W / 2, -1360);
    font(c, 900, 150, 'Cinzel');
    glowText(c, 'OFFERS', W / 2, 1360, { fill: gold(c, 1290, 1430), alpha: k2, spacing: lerp(40, 12, k2), blur: 45 });
    c.restore(); c.filter = 'none';
    // shine across OFFERS
    const sk = Math.max(prog(t, 4.4, 5.1), prog(t, 6.1, 6.8) % 1);
    if (sk > 0 && sk < 1) {
      bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, W, H);
      font(bctx, 900, 150, 'Cinzel'); bctx.letterSpacing = '12px'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillStyle = '#fff'; bctx.fillText('OFFERS', W / 2 + 6, 1360); bctx.letterSpacing = '0px';
      bctx.globalCompositeOperation = 'source-in';
      const px = lerp(-300, W + 100, sk);
      const g = bctx.createLinearGradient(px, 1280, px + 220, 1440);
      g.addColorStop(0, 'rgba(255,255,240,0)'); g.addColorStop(.5, 'rgba(255,255,240,.9)'); g.addColorStop(1, 'rgba(255,255,240,0)');
      bctx.fillStyle = g; bctx.fillRect(0, 0, W, H); bctx.globalCompositeOperation = 'source-over';
      c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(buf, 0, 0); c.restore();
    }
    const k3 = eOutCubic(prog(t, 4.1, 4.8));
    goldRule(c, W / 2, 1462, 300 * k3, k3);
    font(c, 600, 44, 'Playfair');
    glowText(c, CFG.handle, W / 2, 1530 + (1 - k3) * 18, { fill: silver(c, 1505, 1555), glow: null, alpha: k3, spacing: 2 });
    c.restore();
  }
}

const STATS = [
  { kind: 'followers', t0: 7.65, to: CFG.followers, unit: 'K', dec: 1, en: 'FOLLOWERS', ar: 'متابعين' },
  { kind: 'likes', t0: 8.35, to: CFG.likes, unit: 'M', dec: 1, en: 'LIKES', ar: 'إعجاب' },
  { kind: 'following', t0: 9.05, to: CFG.following, unit: '', dec: 0, en: 'FOLLOWING', ar: 'يتابع' },
];

function scene3(c, t) { // 6-10 animated stats
  if (t < 7.4 || t > 10.55) return;
  const out = eInCubic(prog(t, 10.1, 10.5));
  const hk = eOutCubic(prog(t, 7.5, 8.1)) * (1 - out);
  font(c, 600, 50, 'Playfair');
  glowText(c, CFG.handle, W / 2, 520 + (1 - hk) * 20, { fill: silver(c, 495, 545), glow: null, alpha: hk, spacing: 2 });
  font(c, 600, 30, 'Cinzel');
  glowText(c, 'ACCOUNT  STATS', W / 2, 590, { fill: 'rgba(217,190,130,.9)', glow: null, alpha: hk, spacing: 12 });
  goldRule(c, W / 2, 632, 220 * hk, hk);
  const cw = 840, ch = 196, x0 = (W - cw) / 2;
  STATS.forEach((st, i) => {
    const y = 690 + i * 236;
    const k = eOutCubic(prog(t, st.t0, st.t0 + .7));
    if (k <= 0) return;
    c.save();
    const dx = (1 - k) * 140 + out * (i % 2 ? -1 : 1) * 160;
    c.translate(dx, out * -40); c.globalAlpha = k * (1 - out);
    if (out > 0) c.filter = `blur(${out * 10}px)`;
    glassCard(c, x0, y, cw, ch, 34);
    const ck = eOutCubic(prog(t, st.t0 + .15, st.t0 + 1.05));
    const done = prog(t, st.t0 + 1.05, st.t0 + 1.6);
    const pulse = Math.sin(Math.PI * done);
    icon(c, st.kind, x0 + 112, y + ch / 2, 54, 1);
    // counter
    const val = st.dec ? fmtK(st.to * ck, st.unit, st.dec) : Math.round(st.to * ck).toString();
    font(c, 900, 92, 'Cinzel');
    c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.direction = 'ltr';
    c.shadowColor = `rgba(240,200,110,${.45 + .5 * pulse})`; c.shadowBlur = 24 + 40 * pulse;
    c.fillStyle = gold(c, y + 40, y + 122); c.fillText(val, x0 + 200, y + 118);
    c.restore();
    font(c, 600, 28, 'Cinzel');
    c.save(); c.textAlign = 'left'; c.direction = 'ltr'; c.letterSpacing = '9px'; c.fillStyle = '#c4c7cd';
    c.fillText(st.en, x0 + 204, y + 162); c.restore();
    // arabic label right side
    font(c, 500, 40, 'Messiri');
    c.save(); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(232,212,160,.9)';
    c.fillText(st.ar, x0 + cw - 50, y + ch / 2 + 4); c.restore();
    // separator
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x0 + cw - 190, y + 50, 1.5, ch - 100);
    c.save(); roundRect(c, x0, y, cw, ch, 34); c.clip(); sweep(c, x0, y, cw, ch, prog(t, st.t0 + 1.0, st.t0 + 1.7), 200, .28); c.restore();
    c.restore();
  });
}

function priceText(c, cx, cy, size) {
  font(c, 900, size, 'Cinzel');
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.direction = 'ltr';
  const depth = 26;
  // extrusion
  for (let i = depth; i > 0; i--) {
    const sh = 0.35 + .45 * (1 - i / depth);
    c.fillStyle = `rgb(${Math.round(120 * sh)},${Math.round(84 * sh)},${Math.round(26 * sh)})`;
    c.fillText(CFG.price, cx + i * .55, cy + i * 1.05);
  }
  c.save(); c.shadowColor = 'rgba(255,205,110,.65)'; c.shadowBlur = 70;
  c.fillStyle = gold(c, cy - size * .72, cy + size * .02); c.fillText(CFG.price, cx, cy); c.restore();
  // bevel highlight
  c.save(); c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,248,220,.55)'; c.strokeText(CFG.price, cx, cy); c.restore();
}

function scene4(c, t) { // 10-13 price
  if (t < 10.45 || t > 13.05) return;
  const out = eInCubic(prog(t, 12.62, 13.0));
  const k = prog(t, 10.5, 11.05), e = eOutExpo(k);
  const cy = 1000;
  rays(c, W / 2, 820, 1300, t * .18, eOutCubic(prog(t, 10.5, 11.3)) * (1 - out), 18);
  halo(c, W / 2, 820, 950, eOutCubic(prog(t, 10.5, 11.1)) * (1 - out) * .9);
  burstFx(c, t, 10.5, W / 2, 820);
  c.save();
  const s = lerp(1.9, 1, e) * (1 + (t - 11.05) * .012 * (t > 11.05)) * lerp(1, 1.35, out);
  c.translate(W / 2, 820); c.scale(s, s); c.translate(-W / 2, -820);
  c.globalAlpha = clamp(k * 3) * (1 - out);
  const bl = (1 - e) * 26 + out * 22;
  if (bl > .3) c.filter = `blur(${bl}px)`;
  priceText(c, W / 2, cy, 420);
  c.filter = 'none';
  // specular sweeps clipped to the glyphs
  for (const [a, b] of [[11.05, 11.8], [12.0, 12.55]]) {
    const sk = prog(t, a, b);
    if (sk <= 0 || sk >= 1) continue;
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, W, H);
    font(bctx, 900, 420, 'Cinzel'); bctx.textAlign = 'center'; bctx.textBaseline = 'alphabetic';
    bctx.fillStyle = '#fff'; bctx.fillText(CFG.price, W / 2, cy);
    bctx.globalCompositeOperation = 'source-in';
    const px = lerp(-200, W + 200, sk);
    const g = bctx.createLinearGradient(px - 160, cy - 300, px + 160, cy);
    g.addColorStop(0, 'rgba(255,255,245,0)'); g.addColorStop(.5, 'rgba(255,255,245,.95)'); g.addColorStop(1, 'rgba(255,255,245,0)');
    bctx.fillStyle = g; bctx.fillRect(0, 0, W, H); bctx.globalCompositeOperation = 'source-over';
    c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(buf, 0, 0); c.restore();
  }
  c.restore();

  c.save(); c.globalAlpha = 1 - out; c.translate(0, out * 50);
  const k2 = eOutExpo(prog(t, 10.85, 11.6));
  font(c, 600, 84, 'Cinzel');
  glowText(c, 'ONLY', W / 2, 1150, { fill: silver(c, 1115, 1185), glow: 'rgba(255,255,255,.3)', blur: 22, alpha: k2, spacing: lerp(90, 40, k2) });
  const k3 = eOutBack(clamp(prog(t, 11.2, 11.85)));
  const a3 = clamp(prog(t, 11.2, 11.5));
  if (a3 > 0) {
    const pw = 520, ph = 112, px = (W - pw) / 2, py = 1290;
    c.save(); c.translate(W / 2, py + ph / 2); c.scale(lerp(.8, 1, k3), lerp(.8, 1, k3)); c.translate(-W / 2, -(py + ph / 2));
    c.globalAlpha *= a3;
    glassCard(c, px, py, pw, ph, ph / 2);
    icon(c, 'globe', px + 64, py + ph / 2, 36, 1);
    font(c, 600, 40, 'Cinzel');
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.letterSpacing = '8px'; c.fillStyle = gold(c, py + 30, py + 82);
    c.fillText('ASIA REGION', px + 120, py + ph / 2 + 2); c.restore();
    c.save(); roundRect(c, px, py, pw, ph, ph / 2); c.clip(); sweep(c, px, py, pw, ph, prog(t, 11.9, 12.5), 140, .35); c.restore();
    c.restore();
  }
  c.restore();
}

function scene5(c, t) { // 13-15 CTA
  if (t < 12.85) return;
  const k1 = eOutExpo(prog(t, 13.0, 13.8));
  const k2 = eOutExpo(prog(t, 13.2, 14.0));
  const k3 = eOutCubic(prog(t, 13.45, 14.1));
  halo(c, W / 2, 900, 800, k1 * .7);
  // profile photo returns for the closing shot
  const ka = prog(t, 12.95, 13.9);
  if (ka > 0) {
    const ea = eOutCubic(ka);
    rays(c, W / 2, 420, 760, t * .12, ea * .6, 12);
    drawProfileCard(c, t, W / 2, 420 - Math.sin(t * 1.1) * 5, 720 * lerp(.75, 1, ea), eOutCubic(prog(t, 12.95, 13.5)),
      lerp(-1.1, 0, ea) + Math.sin((t - 13) * 1.6) * .06, eOutCubic(prog(t, 13.1, 14.1)));
  }
  c.save();
  if (k1 < .98) c.filter = `blur(${(1 - k1) * 12}px)`;
  font(c, 500, 74, 'Messiri');
  glowText(c, 'للحجز والاستفسار', W / 2, 790 + (1 - k1) * 30, { fill: silver(c, 750, 830), glow: 'rgba(255,255,255,.2)', blur: 18, alpha: k1, rtl: true });
  c.filter = 'none';
  if (k2 < .98) c.filter = `blur(${(1 - k2) * 14}px)`;
  c.save(); const sc = lerp(1.15, 1, k2); c.translate(W / 2, 930); c.scale(sc, sc); c.translate(-W / 2, -930);
  font(c, 700, 128, 'Messiri');
  glowText(c, 'راسلنا الآن', W / 2, 930, { fill: gold(c, 860, 1000), alpha: k2, rtl: true, blur: 50 });
  c.restore(); c.filter = 'none';
  goldRule(c, W / 2, 1060, 260 * k3, k3);
  // contact pill (editable via ?contact=)
  const pw = 760, ph = 138, px = (W - pw) / 2, py = 1130 + (1 - k3) * 40;
  c.globalAlpha = k3;
  glassCard(c, px, py, pw, ph, ph / 2);
  icon(c, 'chat', px + 76, py + ph / 2, 44, 1);
  font(c, 700, 54, 'Playfair');
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr'; c.fillStyle = silver(c, py + 40, py + 100);
  c.fillText(CFG.contact, px + pw / 2 + 40, py + ph / 2 + 2); c.restore();
  c.save(); roundRect(c, px, py, pw, ph, ph / 2); c.clip(); sweep(c, px, py, pw, ph, prog(t, 14.0, 14.7), 160, .35); c.restore();
  font(c, 600, 26, 'Cinzel');
  glowText(c, 'TIKTOK  ·  18.6K  ·  $10  ·  ASIA', W / 2, 1340, { fill: 'rgba(214,190,130,.85)', glow: null, alpha: k3, spacing: 6 });
  c.restore();
}

/* ---------- master ---------- */
function shake(t) {
  let a = 0;
  for (const [t0, amp, len] of [[.5, 9, .35], [10.5, 22, .55]]) {
    const k = prog(t, t0, t0 + len);
    if (k > 0 && k < 1) a += amp * Math.pow(1 - k, 2);
  }
  return [Math.sin(t * 93) * a, Math.cos(t * 71) * a];
}

function render(t, frame = Math.round(t * 60)) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  background(ctx, t);
  const [sx, sy] = shake(t);
  // subtle continuous camera push for depth
  const zoom = 1 + .02 * Math.sin(t * .35);
  ctx.setTransform(zoom, 0, 0, zoom, W / 2 * (1 - zoom) + sx, H / 2 * (1 - zoom) + sy);
  particles(ctx, t, prog(t, .8, 2.5) * (1 - prog(t, 14.3, 15)));
  scene1(ctx, t);
  scene2(ctx, t);
  scene3(ctx, t);
  scene4(ctx, t);
  scene5(ctx, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1;
  // transition flashes (whoosh points)
  for (const [tf, amp, w] of [[2.5, .35, .22], [7.5, .25, .22], [10.5, 1.0, .28], [13.0, .3, .25]]) {
    const f = Math.max(0, 1 - Math.abs(t - tf) / w);
    if (f > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,226,170,${f * f * amp * .6})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  }
  finish(ctx, t, frame);
  // fade in from black / fade out to black
  const fadeOut = eInOutCubic(prog(t, 14.25, 15.0));
  if (fadeOut > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeOut})`; ctx.fillRect(0, 0, W, H); }
}

window.AD = { init, render, DUR, W, H, profilePNG: () => profile.toDataURL('image/png') };
