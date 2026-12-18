"""2.5D anime compositing engine: camera, layers, FX, lip sync, render to MP4 segments.
Everything is procedural on top of generated key-art plates (numpy + OpenCV)."""
import math, subprocess, sys
from functools import lru_cache
from pathlib import Path
import numpy as np, cv2
import scipy.io.wavfile as wav

sys.path.insert(0, str(Path(__file__).parent))
from timeline import W, H, FPS, SR

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "assets/images"
rng = np.random.default_rng(3)

# ----------------------------------------------------------------- easing / util
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def lerp(a, b, t): return a + (b - a) * t
def ease_io(t): t = clamp(t); return t * t * (3 - 2 * t)
def ease_out(t): t = clamp(t); return 1 - (1 - t) ** 3
def ease_in(t): t = clamp(t); return t ** 3
def ramp(t, a, b): return clamp((t - a) / max(1e-6, b - a))

# ----------------------------------------------------------------- plates
WATERMARK_CROP = 0.045   # free-tier logo sits in the bottom ~4% → cropped away

@lru_cache(maxsize=64)
def plate(name, margin=1.25, crop_wm=True):
    """Load a key-art plate as float32 RGB 0..1, upscaled so it covers (W,H)*margin."""
    im = cv2.imread(str(IMG / f"{name}.png"), cv2.IMREAD_COLOR)[:, :, ::-1]
    if crop_wm:
        h = im.shape[0]; im = im[: int(h * (1 - WATERMARK_CROP))]
    h, w = im.shape[:2]
    s = max(W * margin / w, H * margin / h)
    big = cv2.resize(im, (int(w * s), int(h * s)), interpolation=cv2.INTER_LANCZOS4).astype(np.float32) / 255
    # light unsharp mask + edge-preserving smoothing to hide upscale softness / jpeg blocks
    return animeify(big)

def animeify(img, levels=10, line=0.7, flat=0.28):
    """Unify every plate into one cel-shaded look: flattened tones + XDoG ink lines + gentle sharpening."""
    sm = img
    sm = cv2.bilateralFilter(sm, 7, 0.06, 4)
    hsv = cv2.cvtColor(sm, cv2.COLOR_RGB2HSV)
    v = hsv[..., 2]
    q = np.round(v * levels) / levels                       # posterized value bands (cel shading)
    q = cv2.GaussianBlur(q, (0, 0), 1.2)
    hsv[..., 2] = v * (1 - flat) + q * flat
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.04, 0, 1)
    cel = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    g1 = cv2.GaussianBlur(g, (0, 0), 1.4); g2 = cv2.GaussianBlur(g, (0, 0), 1.4 * 1.6)
    d = g1 - 0.98 * g2
    ink = np.where(d >= -0.004, 1.0, 1 + np.tanh(160 * (d + 0.004))).astype(np.float32)
    ink = cv2.GaussianBlur(ink, (0, 0), 0.6)
    out = cel * (1 - line + line * ink[..., None])
    blur = cv2.GaussianBlur(out, (0, 0), 2.0)
    return np.clip(out + 0.45 * (out - blur), 0, 1).astype(np.float32)

def camera(img, cx=0.5, cy=0.5, zoom=1.0, rot=0.0, shake=(0, 0)):
    """Virtual camera over a plate. cx,cy = focus in plate-normalized coords. zoom 1 = plate's cover size / margin."""
    ph, pw = img.shape[:2]
    s = zoom * max(W / pw, H / ph)  # zoom 1 = plate exactly covers the frame
    a = math.radians(rot)
    M = cv2.getRotationMatrix2D((cx * pw, cy * ph), math.degrees(a), s)
    M[0, 2] += W / 2 - cx * pw + shake[0]
    M[1, 2] += H / 2 - cy * ph + shake[1]
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

def warp_layer(img, M, size=(W, H), border=cv2.BORDER_CONSTANT):
    return cv2.warpAffine(img, M, size, flags=cv2.INTER_LINEAR, borderMode=border)

# ----------------------------------------------------------------- cutouts (characters on plain bg)
@lru_cache(maxsize=32)
def cutout(name, bg="white", tol=0.18, crop_wm=True):
    """Return (rgb, alpha) of a character generated on a flat background (flood-fill from borders)."""
    im = cv2.imread(str(IMG / f"{name}.png"))[:, :, ::-1].astype(np.float32) / 255
    if crop_wm: im = im[: int(im.shape[0] * (1 - WATERMARK_CROP))]
    h, w = im.shape[:2]
    ref = np.median(np.concatenate([im[0], im[:, 0], im[:, -1]]), axis=0)
    dist = np.linalg.norm(im - ref, axis=2)
    cand = (dist < tol).astype(np.uint8)
    mask = np.zeros((h + 2, w + 2), np.uint8); bgmask = np.zeros((h, w), np.uint8)
    num, lab = cv2.connectedComponents(cand)
    border_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    for l in border_labels: bgmask[lab == l] = 1
    alpha = 1 - bgmask.astype(np.float32)
    alpha = cv2.erode(alpha, np.ones((3, 3), np.uint8))
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.2)
    # despill: pull edge colors toward darker interior
    return im, alpha

def over(dst, src, alpha):
    a = alpha[..., None] if alpha.ndim == 2 else alpha
    return dst * (1 - a) + src * a

def place_cutout(frame, name, x, y, height_px, rot=0.0, alpha_mul=1.0, flip=False, squash=1.0, tint=None):
    """Composite a cutout so that its bottom-center lands at (x,y) with given on-screen height."""
    rgb, a = cutout(name)
    if flip: rgb, a = rgb[:, ::-1], a[:, ::-1]
    h, w = a.shape; s = height_px / h
    M = cv2.getRotationMatrix2D((w / 2, h), rot, s)
    M[1] *= 1  # vertical
    M[0, 2] += x - w / 2; M[1, 2] += y - h
    if squash != 1.0:
        S = np.array([[1 / squash ** .5, 0, x * (1 - 1 / squash ** .5)], [0, squash, y * (1 - squash)]])
        M = S @ np.vstack([M, [0, 0, 1]])
    lay = warp_layer(rgb, M); la = warp_layer(a, M) * alpha_mul
    if tint is not None: lay = lay * np.array(tint, np.float32)
    return over(frame, lay, la), la

# ----------------------------------------------------------------- FX
def add(a, b): return np.clip(a + b, 0, 1.5)
def screen(a, b): return 1 - (1 - a) * (1 - np.clip(b, 0, 1))

def glow(img, thresh=0.75, sigma=18, gain=0.8):
    lum = img.max(axis=2, keepdims=True)
    bright = img * np.clip((lum - thresh) / (1 - thresh), 0, 1)
    small = cv2.resize(bright, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    bl = cv2.GaussianBlur(small, (0, 0), sigma / 4)
    return img + gain * cv2.resize(bl, (W, H), interpolation=cv2.INTER_LINEAR)

def grade(img, lift=(0.0, 0.0, 0.02), gamma=1.0, gain=(1, 1, 1), sat=1.0, contrast=1.0):
    x = np.clip(img, 0, None)
    lum = x.mean(axis=2, keepdims=True)
    x = lum + (x - lum) * sat
    x = (x - 0.5) * contrast + 0.5
    x = x * np.array(gain, np.float32) + np.array(lift, np.float32)
    return np.clip(x, 0, None) ** (1 / gamma)

@lru_cache(maxsize=1)
def _vignette():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H / 2) / (H * 0.62)) ** 2)
    return np.clip(1 - 0.55 * d ** 2.2, 0.25, 1)[..., None]
def vignette(img, k=1.0): return img * (1 - k + k * _vignette())

@lru_cache(maxsize=8)
def _grain(i):
    g = np.random.default_rng(i).standard_normal((H // 2, W // 2, 1)).astype(np.float32)
    return cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]
def grain(img, f, amt=0.025): return img + amt * _grain(f % 8)

def chroma(img, px=4):
    if px <= 0: return img
    out = img.copy(); px = int(px)
    out[:, px:, 0] = img[:, :-px, 0]; out[:, :-px, 2] = img[:, px:, 2]; return out

def flash(img, amt, color=(1, 1, 1)):
    return img * (1 - amt) + amt * np.array(color, np.float32)

def impact_frame(img, invert=True):
    """Classic anime impact frame: high-contrast mono, optionally inverted, with red tint."""
    lum = img.mean(axis=2)
    m = (lum > np.percentile(lum, 55)).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 1.0)
    if invert: m = 1 - m
    return np.stack([m, m * 0.12, m * 0.12], 2) * 0.9 + np.stack([m] * 3, 2) * 0.1

def speed_lines(img, t, cx=W / 2, cy=H / 2, n=90, strength=0.6, color=(1, 1, 1), seed=0):
    r = np.random.default_rng(seed + int(t * 30))
    lay = np.zeros((H, W), np.float32)
    for _ in range(n):
        ang = r.uniform(0, 2 * np.pi); r0 = r.uniform(380, 700); r1 = r0 + r.uniform(400, 1400)
        w = int(r.integers(1, 5))
        p0 = (int(cx + r0 * np.cos(ang)), int(cy + r0 * np.sin(ang)))
        p1 = (int(cx + r1 * np.cos(ang)), int(cy + r1 * np.sin(ang)))
        cv2.line(lay, p0, p1, float(r.uniform(.4, 1)), w, cv2.LINE_AA)
    return img * (1 - strength * lay[..., None]) + strength * lay[..., None] * np.array(color, np.float32)

def shake_offset(t, amp, freq=28.0, seed=0):
    return (amp * math.sin(t * freq * 2.1 + seed) * math.cos(t * freq * 1.3),
            amp * math.sin(t * freq * 1.7 + 2 + seed))

class Particles:
    """Deterministic particle system (embers, sparks, debris, shadow wisps)."""
    def __init__(self, n, seed, kind="ember", box=(0, 0, W, H)):
        r = np.random.default_rng(seed); self.kind = kind; self.n = n
        x0, y0, x1, y1 = box
        self.p0 = np.stack([r.uniform(x0, x1, n), r.uniform(y0, y1, n)], 1)
        self.v = r.normal(0, 1, (n, 2)); self.life = r.uniform(1.0, 4.0, n); self.phase = r.uniform(0, 4, n)
        self.size = r.uniform(1.5, 5, n); self.r = r
    def draw(self, img, t, color=(1.0, 0.55, 0.2), speed=1.0, gain=1.0):
        lay = np.zeros((H, W), np.float32)
        tt = ((t * speed + self.phase) % self.life)
        if self.kind == "ember":
            pos = self.p0 + np.stack([30 * np.sin(tt * 1.3 + self.phase * 3), -90 * tt], 1)
            br = np.sin(np.pi * tt / self.life)
        elif self.kind == "wisp":  # shadow smoke going up, dark
            pos = self.p0 + np.stack([40 * np.sin(tt * 2 + self.phase * 5), -220 * tt], 1)
            br = np.sin(np.pi * tt / self.life)
        else:
            pos = self.p0; br = np.ones(self.n)
        for (x, y), b, s in zip(pos, br, self.size):
            if 0 <= x < W and 0 <= y < H: cv2.circle(lay, (int(x), int(y)), int(s), float(b), -1, cv2.LINE_AA)
        lay = cv2.GaussianBlur(lay, (0, 0), 1.5)
        c = np.array(color, np.float32)
        if self.kind == "wisp": return img * (1 - 0.8 * gain * lay[..., None])
        return img + gain * lay[..., None] * c

def burst(img, t, t0, cx, cy, n=140, seed=1, color=(1.0, 0.85, 0.5), spd=1400, dur=0.7, gravity=900, width=3):
    """Spark burst from (cx,cy) starting at t0 (sword clash)."""
    dt = t - t0
    if dt < 0 or dt > dur: return img
    r = np.random.default_rng(seed)
    ang = r.uniform(0, 2 * np.pi, n); sp = r.uniform(0.25, 1, n) * spd
    lay = np.zeros((H, W), np.float32)
    for a, s in zip(ang, sp):
        x = cx + np.cos(a) * s * dt; y = cy + np.sin(a) * s * dt + 0.5 * gravity * dt * dt
        tx = cx + np.cos(a) * s * max(0, dt - 0.035); ty = cy + np.sin(a) * s * max(0, dt - 0.035) + 0.5 * gravity * max(0, dt - .035) ** 2
        cv2.line(lay, (int(tx), int(ty)), (int(x), int(y)), 1.0 - dt / dur, width, cv2.LINE_AA)
    lay = lay + 0.6 * cv2.GaussianBlur(lay, (0, 0), 6)
    return img + lay[..., None] * np.array(color, np.float32) * 1.4

def shockwave(img, t, t0, cx, cy, dur=0.6, maxr=1300, color=(1, 1, 1), thick=40):
    dt = t - t0
    if dt < 0 or dt > dur: return img
    k = ease_out(dt / dur); r = int(30 + maxr * k)
    lay = np.zeros((H, W), np.float32)
    cv2.circle(lay, (int(cx), int(cy)), r, 1.0, max(2, int(thick * (1 - k))), cv2.LINE_AA)
    lay = cv2.GaussianBlur(lay, (0, 0), 4) * (1 - k)
    # refraction: slight radial displacement
    return img + lay[..., None] * np.array(color, np.float32) * 1.2

def radial_glow(img, cx, cy, radius, color, amt):
    yy, xx = np.ogrid[0:H, 0:W]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / radius
    g = np.exp(-d ** 2)[..., None].astype(np.float32)
    return img + amt * g * np.array(color, np.float32)

@lru_cache(maxsize=4)
def _noise_tex(seed, scale):
    r = np.random.default_rng(seed)
    acc = np.zeros((H, W), np.float32)
    for o, amp in [(1, 1), (2, .5), (4, .25), (8, .125)]:
        sm = r.random((max(2, H // (scale // o)), max(2, W // (scale // o)))).astype(np.float32)
        acc += amp * cv2.resize(sm, (W, H), interpolation=cv2.INTER_CUBIC)
    acc -= acc.min(); acc /= acc.max(); return acc

def smoke(img, t, density=0.5, color=(0.05, 0.02, 0.08), speed=(0, -60), seed=5, scale=320, ymask=None):
    tex = _noise_tex(seed, scale)
    sx, sy = int(speed[0] * t) % W, int(speed[1] * t) % H
    n = np.roll(np.roll(tex, sy, 0), sx, 1)
    m = np.clip((n - (1 - density)) / max(1e-3, density), 0, 1)
    if ymask is not None: m = m * ymask
    return img * (1 - m[..., None] * 0.9) + m[..., None] * np.array(color, np.float32)

def portal(img, t, cx, cy, radius, open_k, seed=0):
    """Swirling black/violet vortex."""
    if open_k <= 0: return img
    R = radius * ease_out(open_k)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = xx - cx, (yy - cy) * 1.25
    d = np.sqrt(dx * dx + dy * dy) / max(R, 1)
    ang = np.arctan2(dy, dx)
    swirl = 0.5 + 0.5 * np.sin(ang * 5 + d * 9 - t * 6 + seed)
    swirl2 = 0.5 + 0.5 * np.sin(ang * 3 - d * 14 + t * 4)
    core = np.clip(1.15 - d, 0, 1) ** 0.6
    rim = np.exp(-((d - 1) / 0.12) ** 2)
    col = (np.array([0.55, 0.15, 1.0], np.float32) * (swirl * 0.7 + 0.3) * rim[..., None] * 2.2 +
           np.array([0.25, 0.05, 0.5], np.float32) * (swirl2 * (1 - d).clip(0)[..., None]) * 0.9)
    dark = core[..., None] * 0.92
    out = img * (1 - dark) + col
    return out

def lightning(img, t, x0, y0, x1, y1, seed, color=(0.7, 0.4, 1.0), width=3, amt=1.0):
    r = np.random.default_rng(seed + int(t * 24))
    pts = [(x0, y0)]
    n = 14
    for i in range(1, n):
        k = i / n
        pts.append((x0 + (x1 - x0) * k + r.normal(0, 40), y0 + (y1 - y0) * k + r.normal(0, 40)))
    pts.append((x1, y1))
    lay = np.zeros((H, W), np.float32)
    cv2.polylines(lay, [np.array(pts, np.int32)], False, 1.0, width, cv2.LINE_AA)
    lay = lay + cv2.GaussianBlur(lay, (0, 0), 8) * 1.5
    return img + amt * lay[..., None] * np.array(color, np.float32)

def slash_arc(img, t, t0, cx, cy, r, a0, a1, color=(0.7, 0.45, 1.0), dur=0.28, thick=26):
    """Crescent blade trail (sweeps from a0 to a1 degrees)."""
    dt = t - t0
    if dt < 0 or dt > dur + 0.25: return img
    k = ease_out(dt / dur); fade = 1 - clamp((dt - dur) / 0.25)
    lay = np.zeros((H, W), np.float32)
    head = a0 + (a1 - a0) * k
    steps = 24
    for i in range(steps):
        aa = a0 + (head - a0) * i / steps; ab = a0 + (head - a0) * (i + 1) / steps
        w = max(1, int(thick * (i + 1) / steps))
        cv2.ellipse(lay, (int(cx), int(cy)), (int(r), int(r * 0.55)), -15, aa, ab, (i + 1) / steps, w, cv2.LINE_AA)
    lay = lay + cv2.GaussianBlur(lay, (0, 0), 10) * 1.2
    return img + fade * lay[..., None] * np.array(color, np.float32) * 1.5

def tendril(img, t, base, tip, wave, seed, thick=34, color=(0.35, 0.03, 0.05), glow_c=(1.0, 0.1, 0.1), extend=1.0):
    """Muzan's flesh-whip: a tapered, writhing bezier with thorns and red glow."""
    (bx, by), (tx, ty) = base, tip
    n = 40; pts = []
    for i in range(n + 1):
        k = i / n * extend
        x = bx + (tx - bx) * k; y = by + (ty - by) * k
        nx, ny = -(ty - by), (tx - bx); L = math.hypot(nx, ny) + 1e-6; nx, ny = nx / L, ny / L
        off = wave * math.sin(k * 7 + t * 9 + seed) * math.sin(k * math.pi)
        pts.append((x + nx * off, y + ny * off, thick * (1 - 0.85 * k / max(extend, 1e-3)) + 2))
    lay = np.zeros((H, W), np.float32); core = np.zeros((H, W), np.float32)
    for (x0, y0, w0), (x1, y1, w1) in zip(pts[:-1], pts[1:]):
        cv2.line(lay, (int(x0), int(y0)), (int(x1), int(y1)), 1.0, max(2, int(w0)), cv2.LINE_AA)
        cv2.line(core, (int(x0), int(y0)), (int(x1), int(y1)), 1.0, max(1, int(w0 * 0.25)), cv2.LINE_AA)
    for i in range(4, n, 5):  # thorns
        x, y, w = pts[i]
        cv2.line(lay, (int(x), int(y)), (int(x + w * 0.9), int(y - w * 0.9)), 1.0, max(1, int(w * 0.18)), cv2.LINE_AA)
    a = cv2.GaussianBlur(lay, (0, 0), 0.8)[..., None]
    shade = np.array(color, np.float32) * (0.6 + 0.6 * core[..., None])
    out = img * (1 - a) + a * shade
    g = cv2.GaussianBlur(lay, (0, 0), 14)[..., None]
    return out + 0.55 * g * np.array(glow_c, np.float32)

def letterbox(img, k):
    if k <= 0: return img
    bh = int(H * 0.09 * k); img[:bh] = 0; img[H - bh:] = 0; return img

# ----------------------------------------------------------------- lip sync
@lru_cache(maxsize=64)
def voice_env(lid):
    sr, y = wav.read(ROOT / "assets/voices" / f"{lid}.wav"); y = np.abs(y.astype(np.float32))
    hop = SR // FPS; n = len(y) // hop
    e = np.array([y[i * hop:(i + 1) * hop].mean() for i in range(n)])
    e = e / (e.max() + 1e-9)
    return np.convolve(e, np.ones(3) / 3, "same")

def mouth_open(lid, t_line):
    """0..1 openness at time since line start; quantized like anime (closed / half / open)."""
    e = voice_env(lid); i = int(t_line * FPS)
    if i < 0 or i >= len(e): return 0.0
    v = e[i]
    return 0.0 if v < 0.12 else (0.5 if v < 0.45 else 1.0)

def draw_mouth(img, cx, cy, w, openk, skin=None, lip=(0.45, 0.12, 0.14), inner=(0.18, 0.02, 0.04), angle=0.0):
    """Anime mouth flap painted over the plate at (cx,cy) in OUTPUT pixels."""
    if openk <= 0: return img
    h = w * (0.22 + 0.38 * openk)
    x0, y0 = int(cx - w), int(cy - h * 1.6); x1, y1 = int(cx + w), int(cy + h * 1.8)
    x0, y0 = max(0, x0), max(0, y0)
    roi = img[y0:y1, x0:x1]
    if roi.size == 0: return img
    if skin is None:
        skin = np.median(img[max(0, y0 - int(h)):y0, x0:x1].reshape(-1, 3), axis=0) if y0 > h else roi.reshape(-1, 3).mean(0)
    m = np.zeros(roi.shape[:2], np.float32)
    c = (int(cx - x0), int(cy - y0))
    cv2.ellipse(m, c, (int(w * 0.85), int(h * 1.15)), angle, 0, 360, 1.0, -1, cv2.LINE_AA)
    m = cv2.GaussianBlur(m, (0, 0), max(1, w * 0.08))[..., None]
    roi[:] = roi * (1 - m) + m * np.array(skin, np.float32)   # erase closed mouth line
    mm = np.zeros(roi.shape[:2], np.float32)
    # open mouth: rounded trapezoid (wider top), anime style
    pts = np.array([[c[0] - w * 0.55, c[1] - h * 0.35], [c[0] + w * 0.55, c[1] - h * 0.35],
                    [c[0] + w * 0.35, c[1] + h * 0.6], [c[0] - w * 0.35, c[1] + h * 0.6]], np.int32)
    cv2.fillConvexPoly(mm, pts, 1.0, cv2.LINE_AA)
    cv2.ellipse(mm, (c[0], int(c[1] + h * 0.15)), (int(w * 0.45), int(h * 0.5)), 0, 0, 360, 1.0, -1, cv2.LINE_AA)
    mm = cv2.GaussianBlur(mm, (0, 0), 1.0)[..., None]
    tongue = np.zeros(roi.shape[:2], np.float32)
    cv2.ellipse(tongue, (c[0], int(c[1] + h * 0.55)), (int(w * 0.3), int(h * 0.25)), 0, 180, 360, 1.0, -1, cv2.LINE_AA)
    col = np.array(inner, np.float32) * (1 - tongue[..., None]) + tongue[..., None] * np.array([0.5, 0.18, 0.2], np.float32)
    roi[:] = roi * (1 - mm) + mm * col
    edge = np.zeros(roi.shape[:2], np.float32)
    cv2.polylines(edge, [pts], True, 1.0, 2, cv2.LINE_AA)
    roi[:] = roi * (1 - 0.7 * edge[..., None]) + 0.7 * edge[..., None] * np.array(lip, np.float32)
    return img

# ----------------------------------------------------------------- render
def finish(img, f, vig=1.0, grain_amt=0.022):
    img = vignette(img, vig)
    img = grain(img, f, grain_amt)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)

def render_segment(fn, t0, t1, out_path, crf=18):
    """Render frames for global time [t0,t1) with fn(t_global, frame_idx)->uint8 HxWx3 into an MP4."""
    n = int(round((t1 - t0) * FPS))
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p", str(out_path)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        f0 = int(round(t0 * FPS)) + i
        p.stdin.write(fn(f0 / FPS, f0).tobytes())
    p.stdin.close(); p.wait()
    assert p.returncode == 0, out_path

def cam_point(img, px, py, cx=0.5, cy=0.5, zoom=1.0, rot=0.0, shake=(0, 0)):
    """Where plate-normalized point (px,py) lands on screen under camera()."""
    ph, pw = img.shape[:2]
    s = zoom * max(W / pw, H / ph)
    M = cv2.getRotationMatrix2D((cx * pw, cy * ph), rot, s)
    M[0, 2] += W / 2 - cx * pw + shake[0]; M[1, 2] += H / 2 - cy * ph + shake[1]
    x, y = px * pw, py * ph
    return M[0, 0] * x + M[0, 1] * y + M[0, 2], M[1, 0] * x + M[1, 1] * y + M[1, 2], s

def shifting_castle(img_plate, t, cx, cy, zoom, strength, seed=0):
    """Infinity-Castle effect: vertical strips of the room slide past each other and lock back in place."""
    base = camera(img_plate, cx, cy, zoom)
    if strength <= 0: return base
    n = 6; out = base.copy(); r = np.random.default_rng(seed)
    dirs = r.choice([-1, 1], n); amps = r.uniform(120, 420, n)
    for i in range(n):
        x0, x1 = i * W // n, (i + 1) * W // n
        off = int(dirs[i] * amps[i] * strength)
        out[:, x0:x1] = np.roll(base[:, x0:x1], off, axis=0)
        out[:, x0:x0 + 3] *= 0.2  # seam shadows
    return out

def lipsync_warp(img, cx, cy, hw, openk, inner=(0.13, 0.02, 0.03), teeth=True):
    """Natural lip sync for painted faces: the lower lip + jaw are pulled down by a smooth displacement
    field and the gap between the lips is filled with a soft dark mouth interior (corners stay closed)."""
    if openk <= 0: return img
    d = openk * hw * 0.38                       # jaw drop in px at the centre
    x0, x1 = int(cx - hw * 1.6), int(cx + hw * 1.6); y0, y1 = int(cy - hw * 0.4), int(cy + hw * 2.6)
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(W, x1), min(H, y1)
    roi = img[y0:y1, x0:x1].copy(); h, w = roi.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx + x0 - cx) / (hw * 1.25); v = (yy + y0 - cy)
    fx = np.clip(1 - u * u, 0, 1) ** 1.2                       # strongest at centre, 0 at corners
    fy = np.where(v < 0, 0, np.clip(1 - v / (hw * 2.4), 0, 1) ** 0.7)  # fades to 0 at the chin
    dy = d * fx * fy
    src = cv2.remap(roi, xx, (yy - dy).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    # mouth interior: lens between the (fixed) upper lip line and the displaced lower lip
    gap = d * np.clip(1 - ((xx + x0 - cx) / hw) ** 2, 0, 1) ** 0.9
    m = ((v >= -1) & (v <= gap) & (gap > 1.0)).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 1.3)[..., None]
    col = np.empty_like(src); col[:] = np.array(inner, np.float32)
    if teeth:   # faint upper teeth strip
        tm = ((v >= gap * 0.08) & (v <= gap * 0.3) & (np.abs(xx + x0 - cx) < hw * 0.45)).astype(np.float32)
        tm = cv2.GaussianBlur(tm, (0, 0), 1.6)[..., None]
        col = col * (1 - 0.45 * tm) + 0.45 * tm * np.array([0.8, 0.74, 0.72], np.float32)
    out = src * (1 - m) + col * m
    img[y0:y1, x0:x1] = out
    return img
