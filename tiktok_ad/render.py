"""Luxury dark-cinematic TikTok ad renderer (1080x1920, 30 fps).

Frames are composited with Pillow + NumPy and piped straight into FFmpeg (H.264 + AAC).
The supplied profile screenshot is used untouched (no crop, no edits, no stretching):
it is placed 1:1 inside a 3D phone and only ever scaled uniformly by the camera.

Usage:  python3 render.py [--preview SECONDS ...] [--out FILE]
"""
import argparse
import math
import os
import subprocess
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "assets")
FONTS = os.path.join(ASSETS, "fonts")

W, H = 1080, 1920
FPS = 30
DURATION = 22.5
NFRAMES = int(DURATION * FPS)

GOLD_HI = np.array([255, 241, 196], np.float32) / 255
GOLD = np.array([226, 184, 90], np.float32) / 255
GOLD_LO = np.array([150, 110, 38], np.float32) / 255

RAQM = ImageFont.Layout.RAQM


def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size, layout_engine=RAQM)


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * x * (x * (x * 6 - 15) + 10)  # smootherstep


def ramp(t, a, b):
    return ease((t - a) / (b - a)) if b > a else float(t >= a)


def window(t, a, b, fin=0.6, fout=0.5):
    return ramp(t, a, a + fin) * (1 - ramp(t, b - fout, b))


# =========================================================== phone layer (built once)
SRC = Image.open(os.path.join(ASSETS, "profile.jpg")).convert("RGB")
SSW, SSH = SRC.size  # 1220 x 777 — used 1:1, never cropped
PAD = 44
BEZEL = 44
STATUS = 150
SCR_W = SSW
SCR_H = 2640
BODY_W = SCR_W + 2 * BEZEL
BODY_H = SCR_H + 2 * BEZEL
LW, LH = BODY_W + 2 * PAD, BODY_H + 2 * PAD
SS_X, SS_Y = PAD + BEZEL, PAD + BEZEL + STATUS  # screenshot origin in layer coords
PIVOT = (LW / 2, LH / 2)


def ss(x, y):
    """Screenshot pixel -> phone layer pixel."""
    return (SS_X + x, SS_Y + y)


def rounded_mask(size, box, r):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle(box, r, fill=255)
    return m


def build_phone():
    size = (LW, LH)
    yy, xx = np.mgrid[0:LH, 0:LW].astype(np.float32)
    # brushed dark-gold metal: diagonal gradient + fine vertical brushing
    d = (xx / LW * 0.55 + yy / LH * 0.45)
    metal = 0.5 + 0.5 * np.cos(d * 2 * np.pi * 1.5 + 0.6)
    metal = metal ** 2.2
    brush = np.random.default_rng(3).normal(0, 1, (1, LW)).astype(np.float32)
    brush = np.repeat(brush, LH, 0)
    base = np.array([42, 31, 14], np.float32) / 255
    hi = np.array([214, 172, 86], np.float32) / 255
    rgb = base[None, None] + (hi - base)[None, None] * metal[..., None]
    rgb += brush[..., None] * 0.012
    # lower body falls into shadow (top-lit, cinematic)
    fall = np.clip(1.15 - yy / LH * 0.95, 0.18, 1.0)
    rgb *= fall[..., None]

    body_box = (PAD, PAD, PAD + BODY_W - 1, PAD + BODY_H - 1)
    outer = np.array(rounded_mask(size, body_box, 190), np.float32) / 255
    inner_box = (PAD + 9, PAD + 9, PAD + BODY_W - 10, PAD + BODY_H - 10)
    inner = np.array(rounded_mask(size, inner_box, 181), np.float32) / 255
    scr_box = (PAD + BEZEL, PAD + BEZEL, PAD + BEZEL + SCR_W - 1, PAD + BEZEL + SCR_H - 1)
    screen = np.array(rounded_mask(size, scr_box, 140), np.float32) / 255

    out = rgb.copy()
    glass = np.array([6, 6, 7], np.float32) / 255
    out = out * (1 - inner[..., None]) + glass * inner[..., None]
    # thin inner highlight on the rim edge
    rim_edge = np.clip(outer - np.array(rounded_mask(size, (PAD + 3, PAD + 3, PAD + BODY_W - 4, PAD + BODY_H - 4), 187), np.float32) / 255, 0, 1)
    out += rim_edge[..., None] * hi * 0.35 * fall[..., None]
    out = out * (1 - screen[..., None])  # screen is pure black

    img = Image.fromarray((out.clip(0, 1) * 255).astype(np.uint8), "RGB").convert("RGBA")
    img.putalpha(Image.fromarray((outer * 255).astype(np.uint8)))
    # screenshot, pasted 1:1 (no scaling, no crop) — rounded only where it meets the screen corners
    shot = SRC.copy().convert("RGBA")
    img.alpha_composite(shot, (SS_X, SS_Y))
    # re-apply screen corner mask so the screenshot never pokes out of the glass
    # (status area of 150 px keeps the screenshot well inside the rounded corners)
    dr = ImageDraw.Draw(img)
    # camera island (sits in the status area, above the screenshot)
    cx = LW // 2
    dr.rounded_rectangle((cx - 150, PAD + BEZEL + 38, cx + 150, PAD + BEZEL + 118), 40, fill=(0, 0, 0, 255))
    dr.ellipse((cx + 88, PAD + BEZEL + 60, cx + 124, PAD + BEZEL + 96), fill=(14, 16, 22, 255))
    dr.ellipse((cx + 99, PAD + BEZEL + 71, cx + 109, PAD + BEZEL + 81), fill=(40, 50, 70, 255))
    # side buttons
    btn = (120, 92, 42, 255)
    for y0, y1 in [(560, 700), (760, 960), (1000, 1200)]:
        dr.rounded_rectangle((PAD - 10, y0, PAD + 2, y1), 5, fill=btn)
    dr.rounded_rectangle((PAD + BODY_W - 2, 820, PAD + BODY_W + 10, 1120), 5, fill=btn)
    masks = {"screen": screen, "outer": outer}
    return img, masks


PHONE, MASKS = build_phone()
LEVELS = [1.0, 0.8, 0.64, 0.5, 0.4]
PHONE_MIPS = {1.0: PHONE}
for lv in LEVELS[1:]:
    PHONE_MIPS[lv] = PHONE.resize((round(LW * lv), round(LH * lv)), Image.LANCZOS)


def pick_level(s):
    best = 1.0
    for lv in LEVELS:
        if lv >= s * 0.98:
            best = lv
    return best


# =========================================================== camera
# (t, scale, focus_x, focus_y (layer px), out_y, rotY deg, rotX deg, opacity, floor)
C_PH = (PIVOT[0], PIVOT[1])
FULL = ss(610, 388)
KEYS = [
    (2.25, 0.46, *C_PH, 1010, -24, 9, 0.0, 0.0),
    (4.3, 0.585, *C_PH, 975, -8, 4, 1.0, 0.0),
    (6.6, 0.62, C_PH[0], C_PH[1] - 80, 955, 7, 2, 1.0, 0.15),
    (7.7, 0.80, *FULL, 760, 0, 0, 1.0, 1.0),
    (8.4, 0.82, *FULL, 760, 0, 0, 1.0, 1.0),
    (9.15, 0.89, *ss(610, 360), 800, 0, 0, 1.0, 1.0),
    (9.85, 0.905, *ss(610, 360), 800, 0, 0, 1.0, 1.0),
    (10.55, 1.3, *ss(815, 490), 820, 0, 0, 1.0, 1.0),
    (11.15, 1.32, *ss(815, 490), 820, 0, 0, 1.0, 1.0),
    (11.85, 1.3, *ss(930, 700), 780, 0, 0, 1.0, 1.0),
    (12.75, 1.33, *ss(930, 700), 780, 0, 0, 1.0, 1.0),
    (13.6, 0.8, *ss(610, 470), 840, -7, 3, 1.0, 1.0),
    (15.5, 0.83, *ss(610, 470), 830, 7, 2, 1.0, 1.0),
    (17.3, 0.8, *ss(610, 470), 840, 0, 1, 1.0, 1.0),
    (19.0, 0.52, C_PH[0], C_PH[1] - 300, 880, -16, 7, 0.0, 1.0),
]


def camera(t):
    if t <= KEYS[0][0]:
        k = KEYS[0]
        return k[1:]
    for a, b in zip(KEYS, KEYS[1:]):
        if a[0] <= t <= b[0]:
            u = ease((t - a[0]) / (b[0] - a[0]))
            return tuple(x + (y - x) * u for x, y in zip(a[1:], b[1:]))
    return KEYS[-1][1:]


FOCAL = 3200.0


def project(u, v, ry, rx):
    x, y = u - PIVOT[0], v - PIVOT[1]
    cy, sy = math.cos(ry), math.sin(ry)
    cx, sx = math.cos(rx), math.sin(rx)
    x1, z1 = x * cy, -x * sy
    y2, z2 = y * cx - z1 * sx, y * sx + z1 * cx
    k = FOCAL / (FOCAL + z2)
    return x1 * k, y2 * k


def homography(src_pts, dst_pts):
    """Coefficients for PIL PERSPECTIVE: maps output(dst) -> input(src)."""
    A, b = [], []
    for (x, y), (X, Y) in zip(dst_pts, src_pts):
        A.append([x, y, 1, 0, 0, 0, -X * x, -X * y]); b.append(X)
        A.append([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b.append(Y)
    return np.linalg.solve(np.array(A, float), np.array(b, float)).tolist()


def render_phone(cam, gloss=None):
    s, fx, fy, oy, ryd, rxd, op, floor = cam
    ry, rx = math.radians(ryd), math.radians(rxd)
    px, py = project(fx, fy, ry, rx)
    tx, ty = W / 2 - s * px, oy - s * py
    corners = [(0, 0), (LW, 0), (LW, LH), (0, LH)]
    dst = []
    for u, v in corners:
        x, y = project(u, v, ry, rx)
        dst.append((s * x + tx, s * y + ty))
    lv = pick_level(s)
    src_img = PHONE_MIPS[lv]
    if gloss is not None:
        src_img = apply_gloss(src_img, lv, gloss)
    src = [(u * lv, v * lv) for u, v in corners]
    coeffs = homography(src, dst)
    return src_img.transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC), dst


def apply_gloss(img, lv, p):
    """Soft diagonal reflection sweeping across the glass. p in [0,1]. Very low opacity."""
    w, h = img.size
    sw, sh = w // 4, h // 4
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    d = (xx / sw) * 0.8 + (yy / sh) * 0.35
    c = -0.35 + 1.8 * p
    band = np.exp(-((d - c) / 0.07) ** 2) * 0.10 + np.exp(-((d - c - 0.13) / 0.025) ** 2) * 0.05
    band_img = Image.fromarray((band * 255).astype(np.uint8)).resize((w, h), Image.BILINEAR)
    arr = np.asarray(img).astype(np.float32)
    b = np.asarray(band_img).astype(np.float32)[..., None] / 255
    alpha = arr[..., 3:4] / 255
    arr[..., :3] = arr[..., :3] + (255 - arr[..., :3]) * b * alpha
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")


# =========================================================== backgrounds & light
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
nx, ny = (xx - W / 2) / W, (yy - H / 2) / H


def build_ambient():
    cover = SRC.crop((0, 0, SSW, 300)).resize((640, 160), Image.LANCZOS)
    big = cover.resize((int(W * 1.35), int(H * 1.35)), Image.BICUBIC).filter(ImageFilter.GaussianBlur(70))
    a = np.asarray(big).astype(np.float32) / 255
    lum = a.mean(axis=2, keepdims=True)
    warm = lum * np.array([1.0, 0.78, 0.48], np.float32)  # gold-graded, desaturated
    return np.clip(warm * 0.34, 0, 1)


AMBIENT = build_ambient()
VIGNETTE = np.clip(1.0 - (nx ** 2 * 1.25 + ny ** 2 * 0.95) * 1.35, 0.0, 1.0) ** 1.4
VIGNETTE = (0.25 + 0.75 * VIGNETTE)[..., None]
BEAM = (np.exp(-(nx / (0.10 + 0.55 * np.clip(ny + 0.5, 0, 1))) ** 2) * np.clip(0.9 - (ny + 0.5), 0, 1) ** 1.6)[..., None]
CENTER_GLOW = np.exp(-(nx ** 2 * 7 + ny ** 2 * 9))[..., None]
FLOOR = np.clip((yy - 1180) / 520, 0, 1) ** 1.3  # darkness rising from the bottom of frame
FLOOR = (FLOOR * 0.94)[..., None]
GRAIN = [np.random.default_rng(i).normal(0, 1, (H // 2, W // 2)).astype(np.float32) for i in range(6)]


def flare(t_strength, width, cy=H / 2):
    """Anamorphic gold flare: thin hot line + wide soft streak + core."""
    if t_strength <= 0.001:
        return 0.0
    dy = (yy - cy)
    dx = (xx - W / 2)
    line = np.exp(-(dy / 2.2) ** 2) * np.exp(-(dx / (width * 0.5 + 1)) ** 2)
    streak = np.exp(-(dy / 26) ** 2) * np.exp(-(dx / (width * 0.65 + 1)) ** 2) * 0.35
    core = np.exp(-(dx ** 2 + dy ** 2) / (2 * (60 + width * 0.05) ** 2)) * 0.8
    f = (line + streak + core)[..., None]
    return f * (GOLD_HI * 0.6 + GOLD * 0.4) * t_strength


# bokeh particles (all behind the phone so nothing ever covers the profile)
RNG = np.random.default_rng(11)
NP = 70
PART = {
    "x": RNG.uniform(-80, W + 80, NP), "y": RNG.uniform(0, H, NP),
    "depth": RNG.uniform(0.2, 1.0, NP), "phase": RNG.uniform(0, 2 * np.pi, NP),
    "speed": RNG.uniform(10, 34, NP),
}


def bokeh_sprite(r, soft):
    n = int(r * 2 + soft * 4 + 4)
    g = np.mgrid[0:n, 0:n].astype(np.float32) - n / 2
    d = np.sqrt(g[0] ** 2 + g[1] ** 2)
    a = np.clip((r - d) / max(soft, 1) + 0.5, 0, 1) * 0.6 + np.exp(-(d / (r * 0.55)) ** 2) * 0.4
    return a


SPRITES = [bokeh_sprite(r, s) for r, s in [(3, 1), (6, 2), (11, 5), (18, 9)]]


def draw_particles(acc, t, amount, ry):
    if amount <= 0.01:
        return
    for i in range(NP):
        dpt = PART["depth"][i]
        y = (PART["y"][i] - t * PART["speed"][i] * dpt) % (H + 100) - 50
        x = PART["x"][i] + math.sin(t * 0.4 + PART["phase"][i]) * 18 * dpt - ry * 9 * dpt
        sp = SPRITES[min(int(dpt * 4), 3)]
        tw = 0.55 + 0.45 * math.sin(t * 1.7 + PART["phase"][i] * 3)
        a = amount * tw * (0.10 + 0.22 * (1 - dpt))
        n = sp.shape[0]
        x0, y0 = int(x - n / 2), int(y - n / 2)
        xs, ys = max(x0, 0), max(y0, 0)
        xe, ye = min(x0 + n, W), min(y0 + n, H)
        if xe <= xs or ye <= ys:
            continue
        patch = sp[ys - y0:ye - y0, xs - x0:xe - x0][..., None]
        acc[ys:ye, xs:xe] += patch * a * GOLD_HI


# =========================================================== typography
def text_sprite(text, fnt, gold=True, tracking=0, glow=True, direction=None):
    """Render text as a premultiplied float RGBA sprite with gold gradient, soft shadow & glow."""
    kw = {"direction": direction, "language": "ar"} if direction else {}
    tmp = Image.new("L", (10, 10))
    bbox = ImageDraw.Draw(tmp).textbbox((0, 0), text, font=fnt, **kw)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    m = 60
    size = (tw + 2 * m, th + 2 * m)
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).text((m - bbox[0], m - bbox[1]), text, font=fnt, fill=255, **kw)
    a = np.asarray(mask).astype(np.float32) / 255
    if gold:
        gy = np.linspace(0, 1, size[1], dtype=np.float32)[:, None]
        g = (gy - m / size[1]) / max(th / size[1], 1e-3)
        g = np.clip(g, 0, 1)[..., None]
        col = np.where(g < 0.45, GOLD_HI + (GOLD - GOLD_HI) * (g / 0.45), GOLD + (GOLD_LO - GOLD) * ((g - 0.45) / 0.55))
        col = np.broadcast_to(col, (size[1], size[0], 3))
    else:
        col = np.broadcast_to(np.array([0.96, 0.94, 0.9], np.float32), (size[1], size[0], 3))
    rgb = col * a[..., None]
    alpha = a
    if glow:
        gl = np.asarray(mask.filter(ImageFilter.GaussianBlur(16))).astype(np.float32) / 255
        sh = np.asarray(mask.filter(ImageFilter.GaussianBlur(6))).astype(np.float32) / 255
        sh = np.roll(sh, 4, axis=0)
        # shadow darkens under, glow adds warm light — premultiplied composition
        alpha = np.clip(alpha + sh * 0.55 * (1 - alpha), 0, 1)
        rgb = rgb + (GOLD * gl[..., None] * 0.28) * (1 - a[..., None])
    return np.dstack([rgb, alpha]).astype(np.float32)


def place_sprite(frame, spr, cx, cy, opacity, blur=0.0):
    if opacity <= 0.003:
        return
    if blur > 0.3:
        im = Image.fromarray((np.clip(spr, 0, 1) * 255).astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(blur))
        spr = np.asarray(im).astype(np.float32) / 255
    h, w = spr.shape[:2]
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    xs, ys, xe, ye = max(x0, 0), max(y0, 0), min(x0 + w, W), min(y0 + h, H)
    if xe <= xs or ye <= ys:
        return
    p = spr[ys - y0:ye - y0, xs - x0:xe - x0]
    a = p[..., 3:4] * opacity
    region = frame[ys:ye, xs:xe]
    frame[ys:ye, xs:xe] = region * (1 - a) + p[..., :3] * opacity


F_AMIRI_B = lambda s: font("amiri-700.ttf", s)
F_KUFI = lambda s: font("noto-kufi-arabic-400.ttf", s)
F_KUFI_B = lambda s: font("noto-kufi-arabic-700.ttf", s)
F_LATIN = lambda s: font("cormorant-garamond-latin-600-normal.woff2", s)

RTL = "rtl"
TXT = {
    "handle": text_sprite("@oll7b", F_LATIN(92)),
    "handle_s": text_sprite("@oll7b", F_LATIN(58)),
    "profile": text_sprite("الملف الشخصي", F_KUFI(40), gold=False, direction=RTL),
    "followers": text_sprite("23.9 ألف متابع", F_AMIRI_B(84), direction=RTL),
    "likes": text_sprite("1.7 مليون تسجيل إعجاب", F_AMIRI_B(70), direction=RTL),
    "bio": text_sprite("نبذةٌ بلمسةٍ أدبيةٍ راقية", F_AMIRI_B(76), direction=RTL),
    "tag1": text_sprite("محتوى راقٍ", F_AMIRI_B(96), direction=RTL),
    "tag2": text_sprite("هويةٌ بصريةٌ فاخرة", F_KUFI(44), gold=False, direction=RTL),
    "end1": text_sprite("للاستفسارات والتعاون التجاري،", F_AMIRI_B(74), direction=RTL),
    "end2": text_sprite("تواصل معنا", F_AMIRI_B(132), direction=RTL),
}


def ornament(frame, cy, width, opacity):
    """Thin gold rule with a centre diamond."""
    if opacity <= 0.003:
        return
    half = width / 2
    x = np.arange(W, dtype=np.float32)
    fade = np.clip(1 - np.abs(x - W / 2) / max(half, 1), 0, 1) ** 0.6
    for yoff, a in [(-1, 0.35), (0, 0.9), (1, 0.35)]:
        y = int(cy + yoff)
        frame[y] = frame[y] * (1 - fade[:, None] * a * opacity) + GOLD * fade[:, None] * a * opacity
    gap = 22
    frame[int(cy) - 1:int(cy) + 2, int(W / 2 - gap):int(W / 2 + gap)] *= 1 - opacity  # gap for diamond
    r = 9
    for dy in range(-r, r + 1):
        w_ = r - abs(dy)
        frame[int(cy) + dy, int(W / 2 - w_):int(W / 2 + w_ + 1)] = (
            frame[int(cy) + dy, int(W / 2 - w_):int(W / 2 + w_ + 1)] * (1 - opacity) + GOLD_HI * opacity)


# =========================================================== frame
def caption(frame, key, cx, cy, t, a, b, rise=26):
    o = window(t, a, b, 0.7, 0.45)
    if o <= 0.003:
        return
    r = ramp(t, a, a + 0.9)
    place_sprite(frame, TXT[key], cx, cy + (1 - r) * rise, o, blur=(1 - r) * 6)


def render_frame(i):
    t = i / FPS
    frame = np.zeros((H, W, 3), np.float32)

    # ---- light build-up (scene 1) and atmosphere
    bg_amt = ramp(t, 1.8, 4.2) * (1 - ramp(t, 17.6, 19.2) * 0.75)
    cam = camera(t)
    s, fx, fy, oy, ryd, rxd, op, floor = cam
    if bg_amt > 0:
        ox = int(-ryd * 6 + (fx - PIVOT[0]) * -0.04 + (AMBIENT.shape[1] - W) / 2)
        oyy = int((AMBIENT.shape[0] - H) / 2 + (fy - PIVOT[1]) * -0.03 - t * 4)
        ox = int(np.clip(ox, 0, AMBIENT.shape[1] - W))
        oyy = int(np.clip(oyy, 0, AMBIENT.shape[0] - H))
        frame += AMBIENT[oyy:oyy + H, ox:ox + W] * bg_amt
    beam_amt = ramp(t, 0.4, 2.4) * 0.22 * (1 - ramp(t, 18.0, 19.5) * 0.6) * (0.9 + 0.1 * math.sin(t * 1.3))
    frame += BEAM * GOLD * beam_amt
    glow_amt = ramp(t, 0.2, 2.0) * (0.55 - 0.3 * ramp(t, 2.6, 4.0)) + 0.25 * ramp(t, 18.2, 19.5)
    frame += CENTER_GLOW * GOLD * glow_amt * (1 - ramp(t, 21.4, 22.5))

    draw_particles(frame, t, ramp(t, 0.8, 3.0) * (1 - ramp(t, 21.0, 22.5)), ryd)

    # ---- phone
    if op > 0.002:
        gloss = None
        for g0, g1 in [(3.7, 5.3), (13.9, 15.6)]:
            if g0 <= t <= g1:
                gloss = (t - g0) / (g1 - g0)
        ph, quad = render_phone(cam, gloss)
        pa = np.asarray(ph).astype(np.float32) / 255
        alpha = pa[..., 3:4] * op
        # warm rim-glow behind the phone
        small = ph.getchannel("A").resize((W // 6, H // 6), Image.BILINEAR).filter(ImageFilter.GaussianBlur(9))
        halo = np.asarray(small.resize((W, H), Image.BILINEAR)).astype(np.float32)[..., None] / 255
        frame += halo * GOLD * 0.30 * op
        # contact shadow (darkens the ambience right around the phone)
        frame *= 1 - np.clip(halo * 1.4, 0, 1) * 0.35 * op
        frame = frame * (1 - alpha) + pa[..., :3] * alpha

    # ---- floor darkness: lower phone dissolves into shadow, leaves room for captions
    if floor > 0.002:
        frame *= 1 - FLOOR * floor

    # ---- opening flare (scene 1 -> reveal) and outro flare
    f1 = ramp(t, 0.5, 2.2) * (1 - ramp(t, 2.4, 3.6))
    if f1 > 0:
        frame += flare(f1 * 0.95, 80 + 1100 * ramp(t, 0.5, 2.4), cy=H / 2 + 40)
    f2 = ramp(t, 17.7, 18.5) * (1 - ramp(t, 18.6, 19.8))
    if f2 > 0:
        frame += flare(f2 * 0.8, 200 + 900 * ramp(t, 17.7, 18.8), cy=H / 2 - 20)

    # ---- captions (always in the dark zone below the screenshot)
    cy = 1545
    caption(frame, "handle", W / 2, cy - 20, t, 8.05, 9.75)
    caption(frame, "profile", W / 2, cy + 70, t, 8.25, 9.75)
    caption(frame, "followers", W / 2, cy - 40, t, 10.1, 11.4)
    caption(frame, "likes", W / 2, cy + 70, t, 10.3, 11.4)
    caption(frame, "bio", W / 2, cy + 10, t, 11.6, 13.05)
    caption(frame, "tag1", W / 2, 1520, t, 14.0, 17.35)
    caption(frame, "tag2", W / 2, 1625, t, 14.3, 17.35)
    caption(frame, "handle_s", W / 2, 1720, t, 14.6, 17.35)
    orn_tag = window(t, 14.0, 17.35, 0.9, 0.45)
    ornament(frame, 1445, 360 * ramp(t, 14.0, 15.0) + 1, orn_tag)

    # ---- end card
    e = ramp(t, 18.7, 19.6)
    if e > 0:
        ornament(frame, 760, 520 * ramp(t, 18.5, 19.6) + 1, e * (1 - ramp(t, 22.0, 22.5)))
        caption(frame, "end1", W / 2, 880, t, 18.9, 22.6)
        caption(frame, "end2", W / 2, 1020, t, 19.25, 22.6, rise=34)
        caption(frame, "handle_s", W / 2, 1165, t, 19.7, 22.6)
        ornament(frame, 1250, 300 * ramp(t, 19.7, 20.6) + 1, ramp(t, 19.7, 20.6) * (1 - ramp(t, 22.0, 22.5)))

    # ---- grade: vignette, filmic shoulder, grain
    frame *= VIGNETTE
    frame = 1 - np.exp(-frame * 1.08)  # soft highlight roll-off
    frame /= (1 - math.exp(-1.08))
    g = GRAIN[i % len(GRAIN)]
    g = np.repeat(np.repeat(g, 2, 0), 2, 1)[..., None]
    frame += g * 0.006
    # global fade in from black / out to black
    frame *= ramp(t, 0.0, 0.25) * (1 - ramp(t, 22.15, 22.5))
    return (np.clip(frame, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes()


# =========================================================== main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", type=float, nargs="*", help="write PNG stills at these seconds and exit")
    ap.add_argument("--out", default=os.path.join(HERE, "..", "TikTok_Ad_Final.mp4"))
    ap.add_argument("--audio", default=os.path.join(HERE, "build", "music.wav"))
    ap.add_argument("--jobs", type=int, default=os.cpu_count())
    args = ap.parse_args()

    if args.preview is not None:
        os.makedirs(os.path.join(HERE, "build"), exist_ok=True)
        for sec in args.preview:
            i = int(round(sec * FPS))
            img = Image.frombytes("RGB", (W, H), render_frame(i))
            p = os.path.join(HERE, "build", f"still_{sec:05.2f}.png")
            img.save(p)
            print(p)
        return

    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", args.audio,
        "-map", "0:v", "-map", "1:a",
        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-profile:v", "high", "-level:v", "4.2",
        "-tune", "film", "-g", "60", "-bf", "2",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
        "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
        "-t", str(DURATION), "-movflags", "+faststart",
        os.path.abspath(args.out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    with Pool(args.jobs) as pool:
        for k, buf in enumerate(pool.imap(render_frame, range(NFRAMES), chunksize=3)):
            proc.stdin.write(buf)
            if k % 30 == 0:
                print(f"frame {k}/{NFRAMES}", flush=True)
    proc.stdin.close()
    sys.exit(proc.wait())


if __name__ == "__main__":
    main()
