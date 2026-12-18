"""Original music + sound design, fully synthesized with numpy (no samples, no licenses needed).
Writes 4 separate stereo stems (voices, sfx, music, ambience) and the final mix."""
import sys, json
from pathlib import Path
import numpy as np, scipy.signal as sg, scipy.io.wavfile as wav
sys.path.insert(0, str(Path(__file__).parent))
from timeline import SR, DURATION

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / "assets"
rng = np.random.default_rng(7)
N = int(DURATION * SR)
t_all = np.arange(N) / SR

def stereo(): return np.zeros((N, 2), np.float64)
def lp(x, f, o=2): b, a = sg.butter(o, min(f, SR/2-100) / (SR/2)); return sg.lfilter(b, a, x, axis=0)
def hp(x, f, o=2): b, a = sg.butter(o, f / (SR/2), "high"); return sg.lfilter(b, a, x, axis=0)
def bp(x, f1, f2, o=2): b, a = sg.butter(o, [f1/(SR/2), min(f2, SR/2-100)/(SR/2)], "band"); return sg.lfilter(b, a, x, axis=0)
def env(n, a, d, curve=4.0):
    e = np.ones(n); na = max(1, int(a*SR)); e[:na] = np.linspace(0, 1, na)
    tail = np.arange(n - na) / SR; e[na:] = np.exp(-curve * tail / max(d, 1e-3)); return e
def noise(n): return rng.standard_normal(n)
def place(bus, x, t, pan=0.0, gain=1.0):
    if x.ndim == 1: x = np.stack([x * np.sqrt(0.5*(1-pan)), x * np.sqrt(0.5*(1+pan))], 1) * 1.414
    i = int(t * SR); j = min(N, i + len(x))
    if i >= N or j <= i: return
    bus[i:j] += gain * x[: j - i]

def reverb_ir(seconds=3.5, damp=3000, predelay=0.03, seed=1):
    r = np.random.default_rng(seed); n = int(seconds*SR)
    tt = np.arange(n)/SR; e = np.exp(-6.9*tt/seconds)
    ir = np.stack([r.standard_normal(n)*e, r.standard_normal(n)*e], 1)
    ir = lp(ir, damp); ir = np.concatenate([np.zeros((int(predelay*SR), 2)), ir])
    return ir / np.sqrt((ir**2).sum(0)).max()
def conv_reverb(x, ir, wet):
    y = np.stack([sg.fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    return x + wet * y

# ------------------------------------------------------------------ SFX ------------
def s_whoosh(d=0.45, f0=300, f1=3000):
    n = int(d*SR); x = noise(n); out = np.zeros(n); k = 16
    for i in range(k):
        a, b = i*n//k, (i+1)*n//k; fc = f0 * (f1/f0) ** (i/k)
        out[a:b] = bp(x, fc*0.6, fc*1.6)[a:b]
    e = np.sin(np.pi*np.linspace(0, 1, n))**2; return out*e*2.2
def s_metal_ring(d=1.6, base=None):
    n = int(d*SR); tt = np.arange(n)/SR; base = base or rng.uniform(900, 1500); y = np.zeros(n)
    for r, amp, dec in [(1, 1, 1.0), (2.76, .6, .7), (5.40, .45, .5), (8.93, .3, .35), (13.3, .2, .25), (1.51, .4, .9)]:
        y += amp*np.sin(2*np.pi*base*r*tt + rng.uniform(0, 6))*np.exp(-tt*(3/dec))
    return y*0.35
def s_clash(big=False):
    d = 2.4 if big else 1.4; n = int(d*SR)
    click = hp(noise(n), 2000)*env(n, 0.0005, 0.05, 6)
    body = s_metal_ring(d)*(1.6 if big else 1)
    thump = np.sin(2*np.pi*np.cumsum(np.linspace(140, 45, n))/SR)*env(n, 0.001, 0.25)*(1.2 if big else .5)
    return np.tanh(1.5*(click*1.2 + body + thump))
def s_draw():
    n = int(1.1*SR); x = bp(noise(n), 3000, 9000)*np.linspace(0.2, 1, n)*env(n, .02, .9, 2)
    ring = s_metal_ring(1.1, 2200)*np.concatenate([np.zeros(int(.6*SR)), np.ones(n-int(.6*SR))])
    return x*0.6 + ring*0.8
def s_impact(heavy=1.0):
    n = int(1.8*SR); sweep = np.cumsum(np.linspace(110*heavy, 30, n))/SR
    boom = np.sin(2*np.pi*sweep)*env(n, .002, .5)*1.4
    crack = lp(noise(n), 4000)*env(n, .001, .12, 5)
    return np.tanh(2*(boom + crack))
def s_explosion(d=4.0):
    n = int(d*SR); x = noise(n); y = lp(x, 900, 4)*env(n, .01, d*.6, 3)*3
    rumble = lp(noise(n), 120, 4)*env(n, .05, d*.8, 2)*14
    imp = s_impact(0.8); y[:len(imp)] += 0.6*imp[:n]
    return np.tanh(y + rumble)
def s_crumble(d=2.0):
    n = int(d*SR); y = np.zeros(n)
    for _ in range(int(60*d)):
        i = rng.integers(0, n-4000); m = rng.integers(400, 3000); f = rng.uniform(200, 3000)
        y[i:i+m] += bp(noise(m), f*.7, f*1.4)*env(m, .0005, m/SR*.4, 5)*rng.uniform(.2, 1)
    y += lp(noise(n), 200)*env(n, .02, d*.7, 3)*3
    return y*np.linspace(1, .3, n)
def s_whip():
    n = int(0.7*SR); w = s_whoosh(0.5, 600, 5000); y = np.zeros(n); y[:len(w)] += w*0.7
    i = int(.42*SR); m = int(.08*SR); y[i:i+m] += hp(noise(m), 1500)*env(m, .0003, .02, 6)*2.5
    flesh = lp(noise(n), 500)*env(n, .05, .3)*0.8
    return y + flesh
def s_portal(d=5.0):
    n = int(d*SR); tt = np.arange(n)/SR
    src = noise(n); swell = np.zeros(n); k = 20
    for i in range(k):
        a, b = i*n//k, (i+1)*n//k; swell[a:b] = lp(src, 300 + 2500*(i/k)**2)[a:b]
    swell *= (tt/d)**1.5*2
    drone = sum(np.sin(2*np.pi*f*tt + 2*np.sin(2*np.pi*.3*tt)) for f in (41, 61.5, 82.4))*0.25*(tt/d)
    shimmer = bp(noise(n), 5000, 12000)*0.25*(0.5+0.5*np.sin(2*np.pi*7*tt))*(tt/d)
    return swell + drone + shimmer
def s_army_rise(d=5.5):
    n = int(d*SR); tt = np.arange(n)/SR; growl = np.zeros(n)
    for k in range(10):
        f = rng.uniform(38, 75); ph = rng.uniform(0, 6)
        growl += sg.sawtooth(2*np.pi*f*tt + ph + 0.8*np.sin(2*np.pi*rng.uniform(3, 9)*tt))
    growl = lp(growl, 380, 3)*0.18*np.clip(tt/1.2, 0, 1)
    whispers = bp(noise(n), 1500, 6000)*0.15*(0.5+0.5*np.sin(2*np.pi*3.3*tt))
    rumble = lp(noise(n), 90, 4)*6*np.clip(tt/2, 0, 1)
    return (growl + whispers + rumble)*np.minimum(1, (d-tt)/0.8)
def s_step(soft=1.0):
    n = int(.25*SR); tt = np.arange(n)/SR
    knock = np.sin(2*np.pi*rng.uniform(140, 190)*tt)*env(n, .001, .05, 5)
    scuff = bp(noise(n), 800, 3000)*env(n, .002, .04, 5)*0.4
    return (knock + scuff)*soft
def s_biwa(f=146.8, d=2.5):
    n = int(d*SR); p = int(SR/f); buf = rng.uniform(-1, 1, p); y = np.zeros(n)
    for i in range(n):
        y[i] = buf[i % p]; buf[i % p] = 0.4985*(buf[i % p] + buf[(i+1) % p])
    y += 0.3*np.sin(2*np.pi*f*2.01*np.arange(n)/SR)*env(n, .001, .4)  # buzzing sawari
    return np.tanh(2*y)*0.6
def s_heartbeat():
    n = int(.9*SR); tt = np.arange(n)/SR
    b = lambda o: np.sin(2*np.pi*50*(tt-o))*np.exp(-np.clip(tt-o, 0, None)*25)*(tt >= o)
    return (b(0)+0.7*b(0.22))*1.2
def s_riser(d=3.0):
    n = int(d*SR); tt = np.arange(n)/SR; f = 200*(20**(tt/d))
    tone = sg.sawtooth(2*np.pi*np.cumsum(f)/SR)*0.2
    return (lp(tone, 6000) + bp(noise(n), 2000, 9000)*0.3)*(tt/d)**2
def s_sub_drop():
    n = int(2.5*SR); return np.sin(2*np.pi*np.cumsum(np.linspace(80, 25, n))/SR)*env(n, .005, 1.6, 3)*1.2
def s_slowmo_whoosh(d=2.5):
    w = s_whoosh(d, 80, 700); return lp(w, 1200)*1.6

# ------------------------------------------------------------------ MUSIC ----------
BPM = 96; BEAT = 60/BPM
def taiko(big=False):
    n = int(1.2*SR); tt = np.arange(n)/SR
    f = (70 if big else 95)*np.exp(-tt*6) + (45 if big else 60)
    body = np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-tt*(4 if big else 7))
    skin = lp(noise(n), 1500)*np.exp(-tt*35)*0.5
    return np.tanh((body+skin)*(1.8 if big else 1.2))
def shime():  # small high drum
    n = int(.25*SR); tt = np.arange(n)/SR
    return (np.sin(2*np.pi*420*tt)*np.exp(-tt*30) + hp(noise(n), 2000)*np.exp(-tt*60)*0.5)*0.5
def ks_pluck(f, d=1.2, bright=0.5):  # shamisen-ish
    n = int(d*SR); p = max(2, int(SR/f)); buf = rng.uniform(-1, 1, p); y = np.zeros(n); g = 0.497 + 0.0015*bright
    for i in range(n):
        y[i] = buf[i % p]; buf[i % p] = g*(buf[i % p] + buf[(i+1) % p])
    return y*0.5
def pad(freqs, d, bright=1200, detune=0.25):
    n = int(d*SR); tt = np.arange(n)/SR; y = np.zeros(n)
    for f in freqs:
        for dt in (-detune, 0, detune):
            y += sg.sawtooth(2*np.pi*(f+dt)*tt + rng.uniform(0, 6))
    y = lp(y, bright, 2)/(len(freqs)*3)
    e = np.minimum(1, tt/1.5)*np.minimum(1, (d-tt)/1.5); return y*e
def choir(freqs, d):
    n = int(d*SR); tt = np.arange(n)/SR; src = np.zeros(n)
    for f in freqs:
        src += sg.sawtooth(2*np.pi*f*tt*(1+0.004*np.sin(2*np.pi*5*tt + f)))
    y = sum(bp(src, fc*0.85, fc*1.15)*g for fc, g in ((700, 1), (1150, .6), (2600, .25)))  # "ah" formants
    e = np.minimum(1, tt/2)*np.minimum(1, (d-tt)/1.5); return y*e/len(freqs)*1.5
def brass_stab(freqs, d=0.6):
    n = int(d*SR); tt = np.arange(n)/SR
    y = sum(sg.sawtooth(2*np.pi*f*tt) for f in freqs)/len(freqs)
    return lp(y, 2500)*env(n, .01, d*.6, 3)*0.8

# D "in" scale (miyako-bushi): D Eb G A Bb
def hz(m): return 440*2**((m-69)/12)
D2, D3, D4 = 38, 50, 62
SCALE = [0, 1, 5, 7, 8]

def build_music():
    L = stereo(); M = stereo()
    # 0–3 hook: big hits
    for t0 in (0.05, 0.55, 1.05): place(M, taiko(True), t0, gain=0.9)
    place(M, brass_stab([hz(D3), hz(D3+7), hz(D4)], 1.6), 0.05, gain=.6)
    # 3–20 mysterious: drone + biwa phrases + sparse choir
    place(M, pad([hz(D2), hz(D2+7), hz(D3+1)], 18, 700), 3.0, gain=0.55)
    place(M, choir([hz(D3+1), hz(D3+5)], 10), 9.0, gain=0.25)
    for i, (tt, deg) in enumerate([(3.2, 0), (4.4, 1), (5.0, 4), (7.5, 2), (9.8, 1), (10.4, 0), (15.0, 3), (17.2, 1)]):
        place(M, ks_pluck(hz(D3+SCALE[deg]), 2.0, .3), tt, pan=-0.3, gain=0.55)
    for tt in np.arange(14.5, 20, BEAT*2): place(M, taiko(), tt, gain=0.25)
    # 20–30 face-off: tense pulse, low
    place(M, pad([hz(D2), hz(D2+1), hz(D3+8)], 11, 600), 19.5, gain=0.5)
    for tt in np.arange(20, 30, BEAT): place(M, s_heartbeat()*0.6, tt, gain=0.3)
    place(M, s_riser(2.0), 28.0, gain=.35)
    # 30–42 battle: 96 bpm groove, shamisen riff, taiko pattern
    riff = [0, 0, 1, 0, 4, 3, 1, 0, 2, 0, 1, 4, 3, 2, 1, 0]
    for bar_t in np.arange(30, 66, BEAT*4):
        for k, off in enumerate([0, 0.75, 1.5, 2, 3, 3.5]):
            place(M, taiko(k == 0), bar_t + off*BEAT, pan=(-.2 if k % 2 else .2), gain=0.55 if bar_t < 42 else 0.7)
        for k in range(8): place(M, shime(), bar_t + k*BEAT/2, pan=.4, gain=.35)
    for i, tt in enumerate(np.arange(30, 66, BEAT/2)):
        deg = riff[i % 16]; octv = 12 if (i // 16) % 2 else 0
        place(M, ks_pluck(hz(D4+SCALE[deg]+octv-12), .5, .8), tt, pan=-0.35, gain=0.32)
    # bass ostinato
    for i, tt in enumerate(np.arange(30, 66, BEAT)):
        n = int(BEAT*SR*.95); x = sg.sawtooth(2*np.pi*hz(D2+(0 if i % 8 < 6 else 1))*np.arange(n)/SR)
        place(M, lp(x, 300)*env(n, .005, .3, 2)*0.5, tt, gain=.5)
    # 42–55 escalation: choir + strings swell, shadow-army theme
    place(M, choir([hz(D3), hz(D3+5), hz(D3+8), hz(D4)], 13), 42, gain=.55)
    place(M, pad([hz(D2), hz(D3), hz(D3+7), hz(D4+1)], 13, 2200), 42, gain=.45)
    place(M, s_riser(3.6), 45.5, gain=.5)
    for tt, ch in [(50.2, [hz(D3), hz(D3+7)]), (51.45, [hz(D3+1), hz(D3+8)]), (52.7, [hz(D3+5), hz(D4)]), (53.95, [hz(D3), hz(D3+7)])]:
        place(M, brass_stab(ch, 1.0), tt, gain=.55)
    # 55–66 climax: double-time, brass, then slowmo drop at 63
    place(M, choir([hz(D3+1), hz(D3+8), hz(D4+1)], 8), 55, gain=.6)
    for tt in np.arange(55, 63, BEAT/2): place(M, taiko(), tt, gain=.35)
    for tt in np.arange(55, 63, BEAT*2): place(M, brass_stab([hz(D3), hz(D3+7), hz(D4)], .5), tt, gain=.4)
    place(M, s_riser(2.0), 61.2, gain=.6)
    # 66–81 aftermath + to be continued
    place(M, pad([hz(D2), hz(D2+7), hz(D3+3)], 15, 900), 66.3, gain=.55)
    place(M, choir([hz(D3), hz(D3+7)], 9), 69, gain=.3)
    for tt, deg in [(69, 0), (70.5, 1), (72, 4), (75.5, 2), (78, 0)]:
        place(M, ks_pluck(hz(D3+SCALE[deg]), 2.5, .2), tt, pan=.25, gain=.5)
    place(M, taiko(True), 78.3, gain=.9); place(M, brass_stab([hz(D3), hz(D3+1), hz(D4)], 2.0), 78.3, gain=.5)
    # slow-motion dip 63–66: muffle the music
    seg = slice(int(63*SR), int(66.2*SR)); M[seg] = lp(M[seg], 500)*0.6
    return M

# ------------------------------------------------------------------ SFX timeline ---
def build_sfx():
    S = stereo()
    # hook
    place(S, s_whoosh(.4), 0.0, -.5); place(S, s_clash(True), 0.35, 0, 1.0); place(S, s_impact(), 0.35, 0, .8)
    place(S, s_whip(), 1.1, .6, .6); place(S, s_clash(), 1.5, .3, .8); place(S, s_sub_drop(), 2.2, 0, .9)
    # castle
    for tt, f in [(3.0, 146.8), (6.4, 110), (8.2, 164.8)]: place(S, s_biwa(f), tt, -.4, .8)   # biwa = rooms shifting
    place(S, s_crumble(1.5)*0.25, 3.2, .5); place(S, s_crumble(1.5)*0.25, 6.6, -.5); place(S, s_crumble(1.5)*0.25, 8.4, .4)
    for k, tt in enumerate(np.arange(9.2, 11.4, .62)): place(S, s_step(.6), tt, (-.2 if k % 2 else .2))
    place(S, s_heartbeat(), 12.8, 0, .9); place(S, s_whoosh(.3, 2000, 8000)*0.5, 13.2)
    # portal + jin-woo entrance
    place(S, s_portal(5.5), 14.4, 0, .8)
    for tt in (15.3, 16.9, 18.2): place(S, s_impact(.6)*0.25, tt, rng.uniform(-.6, .6))
    for k, tt in enumerate(np.arange(17.4, 20.2, .7)): place(S, s_step(.9), tt, (-.15 if k % 2 else .15))
    # face-off
    place(S, s_draw(), 24.3, .4, .8)                      # jin-woo draws daggers
    place(S, s_whip()*0.4, 27.9, -.4)
    # fight
    hits = [(30.2, "whip", -.6), (30.6, "whoosh", .5), (31.3, "clash", .2), (32.0, "whip", .6), (32.3, "whoosh", -.6),
            (33.0, "clash", -.2), (33.5, "impact", 0), (34.8, "whoosh", .7), (35.1, "whoosh", -.7), (35.6, "clash", 0),
            (36.2, "crumble", .5), (36.8, "whip", -.3), (37.3, "clash", .3), (37.9, "impact", -.3), (38.4, "whoosh", .6),
            (40.4, "whip", .7), (40.8, "whip", -.7), (41.2, "clash", 0), (41.5, "explosion", 0)]
    # escalation
    hits += [(42.4, "impact", 0), (43.3, "crumble", -.3), (44.2, "crumble", .4), (48.4, "portal", 0),
             (50.6, "army", 0), (52.0, "impact", -.4), (53.0, "whip", .5), (53.6, "clash", -.5), (54.2, "explosion", 0)]
    # climax rapid exchange
    for k, tt in enumerate(np.arange(55.0, 63.0, 0.4)):
        hits.append((tt, ["whoosh", "clash", "whip", "clash", "impact"][k % 5], [-.6, .6][k % 2]))
    hits += [(63.0, "slowmo", 0), (65.9, "bigclash", 0), (66.0, "explosion", 0), (66.1, "sub", 0), (66.4, "crumble", 0)]
    # ending
    hits += [(69.5, "crumble_soft", .3), (71.0, "steps", 0), (75.8, "whoosh_soft", 0), (78.3, "sub", 0)]
    for tt, kind, pan in hits:
        x = {"whoosh": lambda: s_whoosh(rng.uniform(.3, .5), rng.uniform(200, 500), rng.uniform(2500, 5000)),
             "clash": lambda: s_clash(), "bigclash": lambda: s_clash(True), "whip": s_whip,
             "impact": lambda: s_impact(rng.uniform(.8, 1.2)), "explosion": lambda: s_explosion(3.5),
             "crumble": lambda: s_crumble(2.0), "crumble_soft": lambda: s_crumble(3.0)*.4,
             "portal": lambda: s_portal(3.0), "army": lambda: s_army_rise(5.5), "slowmo": lambda: s_slowmo_whoosh(2.8),
             "sub": s_sub_drop, "whoosh_soft": lambda: s_whoosh(1.0, 100, 900)*.5,
             "steps": lambda: np.concatenate([np.pad(s_step(.7), (0, int(.45*SR))) for _ in range(4)])}[kind]()
        place(S, x, tt, pan, 0.75)
    return S

def build_ambience():
    B = stereo(); tt = t_all
    room = np.stack([lp(noise(N), 180, 3), lp(noise(N), 180, 3)], 1)*2.0          # castle air
    wind = np.stack([bp(noise(N), 300, 900), bp(noise(N), 300, 900)], 1)*0.10*(0.6+0.4*np.sin(2*np.pi*0.07*tt))[:, None]
    B += room + wind
    # fire crackle after destruction
    cr = np.zeros(N)
    for _ in range(900):
        i = rng.integers(int(41*SR), N-2000); m = rng.integers(80, 600)
        cr[i:i+m] += hp(noise(m), 1500)*env(m, .0002, m/SR*.3, 6)*rng.uniform(.05, .3)
    B += np.stack([cr, np.roll(cr, 300)], 1)
    return B

def build_voices(meta):
    V = stereo(); duck = np.zeros(N)
    for lid, m in meta.items():
        sr, y = wav.read(A / "voices" / f"{lid}.wav"); y = y.astype(np.float64)
        pan = -0.12 if m["who"] == "muzan" else 0.12
        place(V, y, m["start"], pan, 1.0 if m["ar"] else 0.8)
        if m["ar"]:
            i = int((m["start"]-.15)*SR); j = int((m["start"]+m["dur"]+.25)*SR); duck[i:j] = 1
    k = int(.12*SR); duck = np.convolve(duck, np.ones(k)/k, "same")
    return V, duck

def norm_peak(x, peak):
    return x * (peak / max(1e-9, np.abs(x).max()))

def main():
    meta = json.loads((A / "voices" / "voices.json").read_text())
    ir_castle = reverb_ir(3.8, 2600, .04, 1)
    M = build_music(); S = build_sfx(); B = build_ambience(); V, duck = build_voices(meta)
    # castle reverb (Infinity Castle echo): bigger on voices, moderate on sfx
    V = conv_reverb(V, ir_castle, 0.22); S = conv_reverb(S, ir_castle, 0.16); M = conv_reverb(M, reverb_ir(2.5, 5000, .02, 2), 0.18)
    M = norm_peak(M, 0.5); S = norm_peak(S, 0.75); B = norm_peak(B, 0.08); V = norm_peak(V, 0.85)
    # ducking: music -9 dB and sfx -4 dB under dialogue
    M *= (1 - 0.65*duck)[:, None]; S *= (1 - 0.35*duck)[:, None]
    stems = {"voices": V, "sfx": S, "music": M, "ambience": B}
    out = A / "stems"; out.mkdir(exist_ok=True)
    for k, x in stems.items(): wav.write(out / f"{k}.wav", SR, x.astype(np.float32))
    mix = V + S + M + B
    mix = np.tanh(1.1*mix)/np.tanh(1.1)            # soft clip / glue
    mix = norm_peak(mix, 0.89)                       # ~ -1 dBFS peak
    wav.write(A / "final_mix.wav", SR, (mix*32767).astype(np.int16))
    print("ok", mix.shape, "rms dB", 20*np.log10(np.sqrt((mix**2).mean())))

if __name__ == "__main__": main()
