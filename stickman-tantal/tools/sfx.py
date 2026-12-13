"""Procedural horror sound design for the stickman Tantal story.

Every sound is synthesized here (noise shaping, oscillators, Karplus-Strong
plucked strings, convolution reverb), so no external sound library is needed.
Writes 44.1 kHz WAV files into public/sfx/.
"""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
OUT = Path(__file__).resolve().parent.parent / 'public' / 'sfx'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def t_(sec):
    return np.arange(int(sec * SR)) / SR


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'bandpass', fs=SR, output='sos'), x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, 'lowpass', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'highpass', fs=SR, output='sos'), x)


def env(n, a, r, sustain=None):
    """attack/release envelope in seconds over n samples"""
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    if na:
        e[:na] = np.linspace(0, 1, na)
    if nr:
        e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e


def smooth_noise(sec, rate, seed=0):
    """slow random control signal 0..1"""
    r = np.random.default_rng(seed)
    pts = r.random(int(sec * rate) + 3)
    x = np.linspace(0, len(pts) - 3, int(sec * SR))
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return pts[i] * (1 - f) + pts[i + 1] * f


def reverb(x, decay=2.5, mix=0.35, bright=4000, seed=1):
    r = np.random.default_rng(seed)
    n = int(decay * SR)
    ir = r.standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    ir = lp(ir, bright)
    ir /= np.sqrt(np.sum(ir ** 2))
    wet = fftconvolve(x, ir)
    dry = np.concatenate([x, np.zeros(len(wet) - len(x))])
    return dry * (1 - mix) + wet * mix


def loopify(x, fade=1.0):
    """crossfade tail into head so the file loops seamlessly"""
    n = int(fade * SR)
    head, tail = x[:n], x[-n:]
    w = np.linspace(0, 1, n)
    out = x[:-n].copy()
    out[:n] = head * w + tail * (1 - w)
    return out


def save(name, x, peak=0.89):
    x = np.asarray(x, dtype=np.float64)
    m = np.max(np.abs(x)) or 1
    wavfile.write(OUT / f'{name}.wav', SR, (x / m * peak * 32767).astype(np.int16))
    print(f'{name:16s} {len(x) / SR:5.1f}s')


# ---------------- ambiences (loops) ----------------
def wind(sec=32):
    n = rng.standard_normal(int(sec * SR))
    brown = np.cumsum(n)
    brown = hp(brown, 30)
    brown /= np.max(np.abs(brown))
    gust = smooth_noise(sec, 0.35, 3) ** 1.6
    whistle = bp(rng.standard_normal(len(n)), 600, 1400) * smooth_noise(sec, 0.5, 4) ** 3 * 0.25
    rustle = bp(rng.standard_normal(len(n)), 2500, 7000) * (smooth_noise(sec, 3, 5) ** 4) * 0.35 * gust
    x = brown * (0.35 + 0.65 * gust) + whistle + rustle
    return loopify(lp(x, 5000))


def crickets(sec=24):
    out = np.zeros(int(sec * SR))
    for k in range(6):
        f = 3900 + k * 260 + rng.random() * 120
        rate = 0.6 + rng.random() * 0.9
        amp = 0.3 + rng.random() * 0.7
        t = 0.2 + rng.random()
        while t < sec - 0.4:
            for p in range(3):  # three pulses per chirp
                s = int((t + p * 0.035) * SR)
                ln = int(0.022 * SR)
                tt = np.arange(ln) / SR
                out[s:s + ln] += amp * np.sin(2 * np.pi * f * tt) * np.sin(np.pi * tt / tt[-1])
            t += rate * (0.8 + rng.random() * 0.5)
    frogs = np.zeros_like(out)
    t = 1.0
    while t < sec - 1:
        s = int(t * SR)
        ln = int(0.18 * SR)
        tt = np.arange(ln) / SR
        frogs[s:s + ln] += np.sign(np.sin(2 * np.pi * 180 * tt)) * np.sin(np.pi * tt / tt[-1]) * 0.15
        t += 1.5 + rng.random() * 3
    return loopify(reverb(out + lp(frogs, 900), 1.2, 0.3)[: len(out)])


def cafe(sec=24):
    # warm murmur of voices + tea glasses clinking
    n = rng.standard_normal(int(sec * SR))
    murmur = bp(n, 180, 900) * (0.5 + 0.5 * smooth_noise(sec, 4, 9))
    out = murmur * 0.6
    t = 0.7
    while t < sec - 1:
        s = int(t * SR)
        ln = int(0.6 * SR)
        tt = np.arange(ln) / SR
        f0 = 2400 + rng.random() * 900
        clink = sum(np.sin(2 * np.pi * f0 * m * tt) / m for m in (1, 2.4, 3.9)) * np.exp(-tt * 9)
        out[s:s + ln] += clink * 0.25
        t += 1.2 + rng.random() * 3.5
    return loopify(reverb(out, 1.0, 0.25)[: len(out)])


def dawn_birds(sec=20):
    out = np.zeros(int(sec * SR))
    t = 0.3
    while t < sec - 1:
        for _ in range(rng.integers(2, 5)):
            ln = int((0.06 + rng.random() * 0.08) * SR)
            tt = np.arange(ln) / SR
            f = np.linspace(3000 + rng.random() * 1500, 4500 + rng.random() * 2000, ln)
            if rng.random() > 0.5:
                f = f[::-1]
            s = int(t * SR)
            out[s:s + ln] += np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / tt[-1]) * 0.4
            t += 0.09 + rng.random() * 0.05
        t += 0.6 + rng.random() * 2
    breeze = lp(np.cumsum(rng.standard_normal(len(out))), 800)
    breeze = breeze / np.max(np.abs(breeze)) * 0.15
    return loopify(reverb(out, 1.5, 0.35)[: len(out)] + breeze)


def drone(sec=30):
    t = t_(sec)
    swell = 0.6 + 0.4 * smooth_noise(sec, 0.15, 11)
    x = (np.sin(2 * np.pi * 41.2 * t) + 0.8 * np.sin(2 * np.pi * 43.1 * t)
         + 0.5 * np.sin(2 * np.pi * 61.7 * t + np.sin(2 * np.pi * 0.07 * t))
         + 0.25 * np.sin(2 * np.pi * 87.3 * t))
    grit = bp(rng.standard_normal(len(t)), 90, 300) * 0.35
    metal = bp(rng.standard_normal(len(t)), 1800, 2400, 4) * smooth_noise(sec, 0.3, 12) ** 3 * 0.25
    return loopify(reverb((x * 0.6 + grit + metal) * swell, 3.0, 0.4)[: len(t)])


# ---------------- one-shots ----------------
def boom(sec=4.0, f0=70, f1=28):
    t = t_(sec)
    f = f1 + (f0 - f1) * np.exp(-t * 6)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6)
    crack = lp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 18)
    return reverb(sub + crack * 0.5, 3.0, 0.35)


def riser(sec=2.4):
    t = t_(sec)
    n = rng.standard_normal(len(t))
    out = np.zeros_like(t)
    steps = 24
    for k in range(steps):  # sweep a band upward
        a, b = int(k * len(t) / steps), int((k + 1) * len(t) / steps)
        c = 300 + 5000 * (k / steps) ** 2
        out[a:b] = bp(n, c * 0.7, c * 1.3)[a:b]
    tone = np.sin(2 * np.pi * np.cumsum(200 + 600 * (t / sec) ** 2) / SR) * 0.3
    return (out + tone) * (t / sec) ** 2


def hit(sec=4.0):
    r = riser(0.9)
    b = boom(sec)
    x = np.concatenate([r, np.zeros(len(b))])
    x[len(r) - int(0.02 * SR): len(r) - int(0.02 * SR) + len(b)] += b * 1.4
    return x


def stinger(sec=3.0):
    """dissonant string-like screech cluster"""
    t = t_(sec)
    x = np.zeros_like(t)
    for f in (880, 932, 987, 1046, 1108):
        saw = 2 * ((t * f * (1 + 0.003 * np.sin(2 * np.pi * 5.5 * t))) % 1) - 1
        x += saw
    x = bp(x, 500, 5000) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t))
    e = np.minimum(1, t / 0.15) * np.exp(-np.maximum(0, t - 1.2) * 2.5)
    return reverb(x * e, 2.5, 0.4)


def footstep(seed=0):
    r = np.random.default_rng(seed)
    t = t_(0.22)
    n = r.standard_normal(len(t))
    crunch = bp(n, 400, 3500) * np.exp(-t * 28) * (0.6 + 0.4 * (r.random(len(t)) > 0.6))
    thud = np.sin(2 * np.pi * 70 * t) * np.exp(-t * 30)
    return crunch * 0.8 + thud * 0.6


def steps(count=6, interval=0.55, heavy=False, seed=0):
    out = np.zeros(int((count * interval + 0.6) * SR))
    for k in range(count):
        s = footstep(seed + k)
        if heavy:
            s = lp(s, 1200) * 1.4
        a = int(k * interval * SR)
        out[a:a + len(s)] += s * (0.8 + 0.2 * rng.random())
    return reverb(out, 0.8 if not heavy else 1.6, 0.25 if not heavy else 0.45)


def heartbeat(beats=8, bpm=80, accel=1.5):
    out = np.zeros(int(beats * 60 / bpm * SR + SR))
    t0 = 0.0
    for k in range(beats):
        for off, amp in ((0, 1.0), (0.16, 0.7)):
            tt = t_(0.18)
            th = np.sin(2 * np.pi * 52 * tt) * np.exp(-tt * 22) * amp
            a = int((t0 + off) * SR)
            out[a:a + len(th)] += th
        t0 += 60 / (bpm * (1 + (accel - 1) * k / beats))
    return lp(out[: int((t0 + 0.4) * SR)], 200)


def whisper(sec=3.5):
    t = t_(sec)
    n = rng.standard_normal(len(t))
    hiss = bp(n, 1800, 7000)
    formant = bp(n, 500, 1500) * 0.5
    syll = (np.sin(2 * np.pi * 2.3 * t) * 0.5 + 0.5) ** 2 * smooth_noise(sec, 6, 21)
    x = (hiss + formant) * syll * env(len(t), 0.6, 1.2)
    return reverb(x, 3.5, 0.55)


def owl():
    out = np.zeros(int(2.2 * SR))
    for s0, ln in ((0.0, 0.35), (0.55, 0.2), (0.8, 0.6)):
        tt = t_(ln)
        f = 380 + 15 * np.sin(2 * np.pi * 6 * tt)
        h = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / ln) ** 1.5
        a = int(s0 * SR)
        out[a:a + len(h)] += h
    return reverb(out, 2.5, 0.5)


def phone_beep():
    out = np.zeros(int(0.9 * SR))
    for s0, f in ((0, 880), (0.22, 660)):
        tt = t_(0.14)
        b = np.sin(2 * np.pi * f * tt) * env(len(tt), 0.005, 0.05)
        a = int(s0 * SR)
        out[a:a + len(b)] += b
    return out


def phone_off():
    t = t_(0.9)
    f = 900 * np.exp(-t * 2.2)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(t), 0.005, 0.4) * 0.6
    click = lp(rng.standard_normal(int(0.02 * SR)), 2000)
    x[: len(click)] += click
    return x


def notification():
    out = np.zeros(int(1.2 * SR))
    for s0, f in ((0, 1318), (0.12, 1760)):
        tt = t_(0.35)
        b = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 2 * f * tt)) * np.exp(-tt * 9)
        a = int(s0 * SR)
        out[a:a + len(b)] += b
    return reverb(out, 1.0, 0.2)


def whoosh(sec=1.0):
    t = t_(sec)
    n = rng.standard_normal(len(t))
    out = np.zeros_like(t)
    steps_ = 16
    for k in range(steps_):
        a, b = int(k * len(t) / steps_), int((k + 1) * len(t) / steps_)
        c = 400 + 3000 * np.sin(np.pi * k / steps_)
        out[a:a + (b - a)] = bp(n, c * 0.6, c * 1.4)[a:b]
    return out * np.sin(np.pi * t / sec) ** 2


def laugh():
    """friends laughing murmur in the cafe"""
    out = np.zeros(int(1.6 * SR))
    for k in range(6):
        tt = t_(0.12)
        f = 220 + rng.random() * 120
        h = np.sign(np.sin(2 * np.pi * f * tt)) * 0.3 + np.sin(2 * np.pi * f * tt)
        h = bp(h * np.sin(np.pi * tt / tt[-1]), 300, 2500)
        a = int(k * 0.2 * SR)
        out[a:a + len(h)] += h * (1 - k / 8)
    return reverb(out, 0.8, 0.3)


# ---------------- music: Hijaz plucks + dark pad ----------------
def pluck(freq, sec=2.5, bright=0.5, seed=0):
    r = np.random.default_rng(seed)
    n = int(SR / freq)
    buf = r.uniform(-1, 1, n) * 0.8
    buf = lp(np.concatenate([buf, buf]), 1500 + bright * 4000)[:n]
    out = np.zeros(int(sec * SR))
    for i in range(len(out)):
        out[i] = buf[i % n]
        buf[i % n] = 0.996 * 0.5 * (buf[i % n] + buf[(i + 1) % n])
    body = bp(out, 150, 3500)
    return body * env(len(out), 0.002, 0.6)


def music(sec):
    t = t_(sec)
    # pad: D minor-ish with Hijaz colour (D, A, Eb), slow beating
    pad = np.zeros_like(t)
    for f, a in ((73.4, 1), (110, 0.6), (155.6, 0.35), (146.8, 0.5), (220.3, 0.2)):
        pad += a * np.sin(2 * np.pi * f * t + 0.8 * np.sin(2 * np.pi * 0.05 * t * a))
        pad += a * 0.5 * np.sin(2 * np.pi * f * 1.003 * t)
    pad = lp(pad, 900) * (0.5 + 0.5 * smooth_noise(sec, 0.08, 31))
    # oud-like plucked phrases in D Hijaz: D Eb F# G A Bb C D
    scale = [146.8, 155.6, 185.0, 196.0, 220.0, 233.1, 261.6, 293.7]
    phrases = [[0, 1, 2, 1, 0], [4, 3, 2, 1, 2], [7, 6, 5, 4], [2, 1, 0], [4, 5, 4, 3, 2, 1]]
    out = pad * 0.5
    cur = 6.0
    k = 0
    while cur < sec - 6:
        ph = phrases[k % len(phrases)]
        for j, deg in enumerate(ph):
            note = pluck(scale[deg], 2.2, 0.4, seed=k * 10 + j)
            a = int(cur * SR)
            ln = min(len(note), len(out) - a)
            out[a:a + ln] += note[:ln] * 0.55
            cur += 0.42 if j < len(ph) - 1 else 0.9
        cur += 7 + rng.random() * 6  # sparse: lots of space for the voice
        k += 1
    return reverb(out, 3.5, 0.4)[: len(t)] * env(len(t), 3, 5)


if __name__ == '__main__':
    import json, sys
    dur = json.loads((OUT.parent / 'timeline.json').read_text(encoding='utf8'))['duration']
    save('amb_wind', wind())
    save('amb_crickets', crickets())
    save('amb_cafe', cafe())
    save('amb_dawn', dawn_birds())
    save('drone', drone())
    save('hit', hit())
    save('boom', boom())
    save('riser', riser())
    save('stinger', stinger())
    save('steps_walk', steps(8, 0.5, seed=1))
    save('steps_heavy', steps(4, 0.75, heavy=True, seed=50))
    save('heartbeat', heartbeat(10, 78, 1.6))
    save('whisper', whisper())
    save('owl', owl())
    save('phone_beep', phone_beep())
    save('phone_off', phone_off())
    save('notification', notification())
    save('whoosh', whoosh())
    save('laugh', laugh())
    save('music', music(dur + 2), peak=0.8)
