"""Short test scene (~9.5 s): castle shifting -> Muzan close-up w/ lip sync -> Jin-Woo portal entrance."""
import json, subprocess, sys
from pathlib import Path
import numpy as np, scipy.io.wavfile as wav
sys.path.insert(0, str(Path(__file__).parent))
from engine import *
import make_audio as MA
from timeline import SR

ROOT = Path(__file__).resolve().parent.parent
RIG = json.loads((ROOT / "rigs/rigs.json").read_text())
OUT = ROOT / "renders"; OUT.mkdir(exist_ok=True)
T_END = 9.5
LINES = [("m02", 3.7), ("j01", 7.5)]
emb = Particles(70, 1, "ember"); wisps = Particles(60, 2, "wisp", (200, 900, 880, 1900))

def eye_glow(img, rig, cam, color, amt):
    for key in ("eye_l", "eye_r"):
        x, y, s = cam_point(*cam[:1], *rig[key], *cam[1:])
        img = radial_glow(img, x, y, rig.get("eye_r_px", 22) * s, color, amt)
    return img

def frame(t, f):
    if t < 3.0:                                      # T1 castle shifting
        k = t / 3.0
        p = plate("bg_castle_hall")
        strength = (1 - ease_io(ramp(t, 0.2, 1.4))) * 0.9 + 0.6 * math.sin(math.pi * ramp(t, 1.6, 2.6)) ** 2
        img = shifting_castle(p, t, 0.5, lerp(0.42, 0.55, ease_io(k)), lerp(1.08, 1.0, ease_io(k)), strength, seed=int(t > 1.5))
        img = smoke(img, t, 0.35, (0.25, 0.03, 0.03), (10, -40), ymask=np.linspace(0, 1, H, dtype=np.float32)[:, None] ** 2)
        img = emb.draw(img, t, (1, .5, .2), gain=.9)
        img = grade(img, gain=(1.05, .95, .9), sat=1.1, contrast=1.08)
        img = flash(img, 1 - ease_out(ramp(t, 0, .35)), (0, 0, 0))
        return finish(letterbox(glow(img, .7, 20, .6), 1.0), f)
    if t < 6.0:                                      # T2 Muzan close-up (lip sync)
        lt = t - 3.0; r = RIG["muzan_closeup"]; p = plate("muzan_closeup")
        cx, cy, z = lerp(0.5, r["mouth"][0], .15), lerp(0.46, .44, ease_io(lt / 3)), lerp(1.0, 1.12, ease_io(lt / 3))
        bob = 3 * math.sin(lt * 2.2)
        img = camera(p, cx, cy, z, 0, (0, bob))
        mx, my, s = cam_point(p, *r["mouth"], cx, cy, z, 0, (0, bob))
        img = lipsync_warp(img, mx, my, r["mouth_w"] * p.shape[1] * s / 2, mouth_open("m02", t - 3.7))
        img = eye_glow(img, r, (p, cx, cy, z, 0, (0, bob)), (1, .1, .05), .5 + .5 * ramp(lt, .2, .5))
        img = smoke(img, t, 0.25, (0.2, 0.02, 0.02), (-15, -30), seed=9)
        img = emb.draw(img, t, (1, .45, .2), gain=.6)
        img = grade(img, gain=(1.08, .95, .92), sat=1.05, contrast=1.1)
        img = flash(img, 1 - ease_out(ramp(lt, 0, .15)), (1, .2, .1))
        return finish(letterbox(glow(img, .72, 16, .5), 1.0), f)
    lt = t - 6.0; r = RIG["jinwoo_portal"]; p = plate("jinwoo_portal")   # T3 portal entrance
    z = lerp(1.0, 1.15, ease_io(lt / 3.5)); cx, cy = 0.5, lerp(.55, .48, ease_io(lt / 3.5))
    sh = shake_offset(t, 6 * (1 - ramp(lt, 0.2, 1.2)))
    img = camera(p, cx, cy, z, 0, sh)
    pcx, pcy, s = cam_point(p, *r["portal"], cx, cy, z, 0, sh)
    reveal = ease_io(ramp(lt, 0.1, 1.4))
    sil = np.clip(img * (0.15 + 0.85 * reveal), 0, None)
    img = sil
    img = radial_glow(img, pcx, pcy, 420 * s, (.2, .4, 1.0), .5 + .25 * math.sin(lt * 5))
    for k in range(3):
        if (int(lt * 12) + k) % 5 == 0:
            ex = [60, W - 60, 140][k]; ey = [200, 260, 60][k]
            img = lightning(img, t, ex, ey, pcx + (-260 if ex < W / 2 else 260), pcy - 40, k * 13, color=(.5, .75, 1.0), amt=.7)
    img = wisps.draw(img, t, speed=1.0, gain=.55)
    img = eye_glow(img, r, (p, cx, cy, z, 0, sh), (.45, .8, 1), .9 * ramp(lt, 1.0, 1.4))
    img = smoke(img, t, .3, (.06, .02, .1), (0, -70), seed=4, ymask=np.linspace(0, 1, H, dtype=np.float32)[:, None])
    img = grade(img, gain=(.95, .92, 1.1), sat=1.1, contrast=1.1)
    img = flash(img, (1 - ease_out(ramp(lt, 0, .25))) * .8, (.4, .6, 1))
    img = flash(img, ramp(t, T_END - .4, T_END), (0, 0, 0))
    return finish(letterbox(glow(img, .68, 22, .7), 1.0), f)

def test_audio(path):
    n = int(T_END * SR); bus = {"m": np.zeros((n, 2)), "s": np.zeros((n, 2)), "v": np.zeros((n, 2))}
    def put(b, x, t, pan=0, g=1):
        if x.ndim == 1: x = np.stack([x * np.sqrt(.5 * (1 - pan)), x * np.sqrt(.5 * (1 + pan))], 1) * 1.414
        i = int(t * SR); j = min(n, i + len(x)); bus[b][i:j] += g * x[:j - i]
    put("m", MA.pad([MA.hz(38), MA.hz(45), MA.hz(51)], 9.5, 700), 0, 0, .5)
    put("m", MA.choir([MA.hz(51), MA.hz(55)], 6), 3.0, 0, .25)
    for tt, d in [(0.1, 0), (1.0, 1), (1.6, 4), (2.6, 2)]: put("m", MA.ks_pluck(MA.hz(50 + MA.SCALE[d]), 2, .3), tt, -.3, .5)
    for tt in (3.0, 6.0): put("m", MA.taiko(True), tt, 0, .7)
    for tt in np.arange(3.2, 6, .625): put("m", MA.s_heartbeat() * .6, tt, 0, .3)
    put("s", MA.s_biwa(146.8), 0.1, -.4, .8); put("s", MA.s_biwa(110), 1.6, .4, .7)
    put("s", MA.s_crumble(1.5) * .3, 0.2, .5); put("s", MA.s_crumble(1.5) * .3, 1.7, -.5)
    put("s", MA.s_whoosh(.3, 2000, 8000) * .6, 3.0); put("s", MA.s_portal(3.5), 6.0, 0, .9)
    for tt in (6.05, 7.0): put("s", MA.s_impact(.6) * .35, tt)
    for k, tt in enumerate(np.arange(6.9, 9.2, .7)): put("s", MA.s_step(.9), tt, (-.15 if k % 2 else .15))
    put("s", MA.s_draw(), 8.7, .4, .7)
    duck = np.zeros(n)
    for lid, st in LINES:
        _, y = wav.read(ROOT / "assets/voices" / f"{lid}.wav"); put("v", y.astype(float), st, -.1 if lid[0] == "m" else .1)
        duck[int((st - .15) * SR):int((st + len(y) / SR + .25) * SR)] = 1
    duck = np.convolve(duck, np.ones(4800) / 4800, "same")
    ir = MA.reverb_ir(3.8, 2600, .04, 1)
    V = MA.conv_reverb(bus["v"], ir, .22); S = MA.conv_reverb(bus["s"], ir, .16); M = MA.conv_reverb(bus["m"], MA.reverb_ir(2.5, 5000, .02, 2), .18)
    M = MA.norm_peak(M, .45) * (1 - .65 * duck)[:, None]; S = MA.norm_peak(S, .7) * (1 - .35 * duck)[:, None]; V = MA.norm_peak(V, .85)
    mix = np.tanh(1.1 * (V + S + M)) / np.tanh(1.1); mix = MA.norm_peak(mix, .89)
    wav.write(path, SR, (mix * 32767).astype(np.int16))

def test_subs(path):
    meta = json.loads((ROOT / "assets/voices/voices.json").read_text())
    full = (ROOT / "subtitles/muzan_vs_jinwoo_ar.ass").read_text().split("[Events]")[0]
    ev = ["[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    ass_t = lambda x: f"{int(x*100)//360000}:{int(x*100)//6000%60:02}:{int(x*100)//100%60:02}.{int(x*100)%100:02}"
    from timeline import MUZAN, JINWOO
    for lid, st in LINES:
        v = meta[lid]; pp = MUZAN if v["who"] == "muzan" else JINWOO; en = st + v["dur"] + .45
        ev.append(f"Dialogue: 0,{ass_t(st-.05)},{ass_t(en)},JP,,0,0,0,,{v['jp']}")
        ev.append(f"Dialogue: 1,{ass_t(st-.05)},{ass_t(en)},AR,,0,0,0,,{{\\c{pp['color']}&}}{pp['name']}: {v['ar']}\u200f")
    path.write_text(full + "\n".join(ev) + "\n", encoding="utf-8")

if __name__ == "__main__":
    tmp = OUT / "_test_video.mp4"; a = OUT / "_test_audio.wav"; s = OUT / "_test.ass"
    render_segment(frame, 0, T_END, tmp)
    test_audio(a); test_subs(s)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp), "-i", str(a), "-vf", f"subtitles={s}",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k",
                    "-movflags", "+faststart", "-shortest", str(OUT / "test_scene.mp4")], check=True)
    print("done", OUT / "test_scene.mp4")
