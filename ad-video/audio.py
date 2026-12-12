"""Original cinematic-luxury soundtrack, synthesised from scratch (no samples,
so it is free for commercial use). 15 s, 48 kHz stereo, 120 BPM so that every
scene cut (3, 6, 10, 13 s) lands on a beat.

usage: python3 audio.py out.wav
"""
import sys, wave
import numpy as np

SR = 48000
DUR = 15.0
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(11)
L = np.zeros(N); R = np.zeros(N)


def env(n, a, d, curve=6.0):
    x = np.arange(n) / SR
    e = np.minimum(1, x / max(a, 1e-4)) * np.exp(-curve * np.maximum(0, x - a) / max(d, 1e-4))
    return e


def add(sig, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= N:
        return
    sig = sig[: N - i]
    L[i:i + len(sig)] += sig * gain * np.sqrt(0.5 * (1 - pan))
    R[i:i + len(sig)] += sig * gain * np.sqrt(0.5 * (1 + pan))


def lowpass(x, fc):
    """FFT brick-ish low-pass with a smooth roll-off (fc may be an array -> not supported)."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (f / fc) ** 8)
    return np.fft.irfft(X, len(x))


def highpass(x, fc):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (fc / np.maximum(f, 1)) ** 8)
    return np.fft.irfft(X, len(x))


def bandsweep(n, f0, f1, q=0.25):
    """Noise swept through a moving band (used for whooshes)."""
    noise = rng.standard_normal(n)
    out = np.zeros(n)
    blk = 1024
    for s in range(0, n, blk // 2):
        seg = noise[s:s + blk]
        if len(seg) < 16:
            break
        k = s / n
        fc = f0 * (f1 / f0) ** k
        X = np.fft.rfft(seg * np.hanning(len(seg)))
        f = np.fft.rfftfreq(len(seg), 1 / SR)
        X *= np.exp(-((np.log(np.maximum(f, 1) / fc)) ** 2) / (2 * q))
        out[s:s + len(seg)] += np.fft.irfft(X, len(seg))
    return out / (np.abs(out).max() + 1e-9)


def saw(freq, n, detune=0.0):
    ph = np.cumsum(np.full(n, freq * (1 + detune)) / SR)
    return 2 * (ph % 1) - 1


def note(m):
    return 440 * 2 ** ((m - 69) / 12)


# ---------------------------------------------------------------- sound design
def impact(n_sec=3.0, f0=90, f1=32, noise_amt=0.6, tone_gain=1.0):
    n = int(SR * n_sec)
    x = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-x * 9)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 1.6) * tone_gain
    click = lowpass(rng.standard_normal(n), 3500) * np.exp(-x * 28) * noise_amt
    body = lowpass(rng.standard_normal(n), 400) * np.exp(-x * 4) * noise_amt * 0.8
    s = np.tanh(1.6 * (sub + click + body))
    return s


def whoosh(length, rise=True):
    n = int(SR * length)
    s = bandsweep(n, 250, 6000) if rise else bandsweep(n, 6000, 250)
    x = np.linspace(0, 1, n)
    shape = (x ** 2.2) if rise else ((1 - x) ** 2.2)
    return s * shape


def kick():
    n = int(SR * 0.5)
    x = np.arange(n) / SR
    f = 45 + 110 * np.exp(-x * 30)
    return np.tanh(2 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 7))


def hat(open_=False):
    n = int(SR * (0.25 if open_ else 0.06))
    x = np.arange(n) / SR
    return highpass(rng.standard_normal(n), 7000) * np.exp(-x * (14 if open_ else 70))


def tick():
    n = int(SR * 0.03)
    x = np.arange(n) / SR
    return np.sin(2 * np.pi * 2400 * x) * np.exp(-x * 220)


def bell(freq=1318.5, length=2.2):
    n = int(SR * length)
    x = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * freq * m * x) * np.exp(-x * d)
            for m, a, d in [(1, 1, 2.2), (2.01, .45, 3.5), (3.0, .25, 5), (4.2, .12, 7)])
    return s * np.minimum(1, x / 0.003)


def pad(chord, start, length, gain=0.12):
    n = int(SR * length)
    x = np.arange(n) / SR
    a = np.minimum(1, x / 0.6) * np.minimum(1, (length - x) / 0.5)
    l = np.zeros(n); r = np.zeros(n)
    for m in chord:
        fr = note(m)
        l += saw(fr, n, -0.004) + saw(fr, n, 0.003)
        r += saw(fr, n, 0.004) + saw(fr, n, -0.002)
    l = lowpass(l, 1400) * a * gain / len(chord)
    r = lowpass(r, 1400) * a * gain / len(chord)
    i = int(start * SR)
    L[i:i + n] += l[: N - i]; R[i:i + n] += r[: N - i]


def pluck(m, at, gain=0.12, pan=0.0):
    n = int(SR * 0.9)
    x = np.arange(n) / SR
    fr = note(m)
    s = (saw(fr, n) * 0.6 + np.sin(2 * np.pi * fr * x)) * np.exp(-x * 5)
    add(lowpass(s, 2600), at, gain, pan)


# ---------------------------------------------------------------- arrangement
BEAT = 0.5

# 0-3: dark drone + rising shimmer
n = int(SR * 3.4)
x = np.arange(n) / SR
drone = (np.sin(2 * np.pi * note(33) * x) + 0.5 * np.sin(2 * np.pi * note(40) * x)
         + 0.25 * lowpass(saw(note(45), n), 600))
drone *= np.minimum(1, x / 1.2) * np.minimum(1, (3.4 - x) / 0.6)
add(drone, 0.0, 0.22)
shim = sum(np.sin(2 * np.pi * note(m) * x + m) for m in (81, 88, 93)) * (x / 3.4) ** 2 * np.minimum(1, (3.4 - x) / 0.3)
add(shim, 0.0, 0.02, -0.3); add(shim[::-1][::-1], 0.03, 0.02, 0.3)

# cinematic impact when the headline lands
add(impact(3.2, 110, 30, 0.7), 0.5, 0.85)
add(bell(note(81), 2.5), 0.5, 0.05, 0.2)

# whooshes into each scene cut (peak on the cut)
for cut, ln, g in [(3.0, 0.9, 0.35), (6.0, 0.7, 0.22), (10.0, 1.2, 0.45), (13.0, 0.8, 0.3)]:
    w = whoosh(ln)
    add(w, cut - ln, g, -0.4); add(whoosh(ln), cut - ln + 0.01, g, 0.4)
    add(whoosh(0.5, rise=False), cut, g * 0.5)

# soft hits on scene 2 and scene 5
add(impact(2.0, 80, 35, 0.35, 0.6), 3.0, 0.45)
add(impact(2.5, 80, 35, 0.35, 0.6), 13.0, 0.4)

# 3-10: pulse (A minor - F - C - G)
prog_ = [(3.0, [57, 60, 64, 69]), (5.0, [53, 57, 60, 65]), (7.0, [48, 55, 60, 64]), (9.0, [55, 59, 62, 67])]
for st, ch in prog_:
    pad(ch, st, 2.0 if st < 9 else 1.0, 0.11)
    bass = ch[0] - 24
    for b in range(4 if st < 9 else 2):
        at = st + b * BEAT
        nb = int(SR * 0.45); xb = np.arange(nb) / SR
        add(np.tanh(1.5 * np.sin(2 * np.pi * note(bass) * xb)) * np.exp(-xb * 5), at, 0.16)
arp = [0, 7, 12, 7, 15, 12, 7, 12]
for st, ch in prog_:
    steps = 8 if st < 9 else 4
    for k in range(steps):
        pluck(ch[0] + 12 + arp[k % 8], st + k * BEAT / 2, 0.05, -0.35 if k % 2 else 0.35)
for b in range(int(3.0 / BEAT), int(10.0 / BEAT)):
    at = b * BEAT
    add(kick(), at, 0.42 if b % 2 == 0 else 0.3)
    add(hat(), at + BEAT / 2, 0.06, 0.25)
    if b % 4 == 3:
        add(hat(True), at + BEAT / 2, 0.035, -0.25)

# counter ticks + chime for each stat (matches the video counters)
for t0 in (6.35, 7.35, 8.35):
    c0, c1 = t0 + 0.15, t0 + 1.05
    times = c0 + (c1 - c0) * (np.linspace(0, 1, 16) ** 0.6)
    for i, tt in enumerate(times):
        add(tick(), tt, 0.05, -0.2 + 0.4 * (i % 2))
    add(bell(note(88), 1.6), c1, 0.05, 0.1)

# 9.0-10: riser into the price
n = int(SR * 1.0); x = np.arange(n) / SR
riser = np.sin(2 * np.pi * np.cumsum(200 + 1600 * (x / 1.0) ** 2) / SR) * (x / 1.0) ** 2
add(riser, 9.0, 0.06)
add(np.zeros(1), 9.95)  # (breath)

# 10: BASS IMPACT for the price
add(impact(4.0, 140, 28, 0.9, 1.3), 10.0, 1.0)
n = int(SR * 3.0); x = np.arange(n) / SR
crash = highpass(rng.standard_normal(n), 4000) * np.exp(-x * 1.8)
add(crash, 10.0, 0.09, -0.3); add(highpass(rng.standard_normal(n), 4000) * np.exp(-x * 1.8), 10.0, 0.09, 0.3)
add(bell(note(76), 3.0), 10.0, 0.06)

# 10-13: half-time heavy groove
pad([45, 57, 60, 64, 69], 10.0, 3.0, 0.14)
for b in range(int(10.0 / BEAT), int(13.0 / BEAT)):
    at = b * BEAT
    if b % 2 == 0:
        add(kick(), at, 0.45)
    add(hat(), at + BEAT / 2, 0.05)
for k, m in enumerate([69, 72, 76, 81, 76, 72]):
    pluck(m, 10.5 + k * BEAT, 0.05, 0.3 if k % 2 else -0.3)

# 13-15: resolve and fade
pad([45, 52, 57, 60, 64], 13.0, 2.0, 0.13)
add(bell(note(81), 2.0), 13.0, 0.05, -0.2)
add(bell(note(88), 1.8), 13.5, 0.035, 0.2)

# ---------------------------------------------------------------- master bus
def reverb(x, length=2.4, mix=0.22):
    n = int(SR * length)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 3.2)
    ir = lowpass(ir, 6000); ir /= np.sqrt((ir ** 2).sum())
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return x + mix * y


L = reverb(L); R = reverb(R)
fade = np.minimum(1, t / 0.05) * np.clip((15.0 - t) / 0.9, 0, 1) ** 1.5
L *= fade; R *= fade
peak = max(np.abs(L).max(), np.abs(R).max())
L = np.tanh(1.3 * L / peak) * 0.89 / np.tanh(1.3); R = np.tanh(1.3 * R / peak) * 0.89 / np.tanh(1.3)
pcm = (np.stack([L, R], 1) * 32767).astype('<i2')
with wave.open(sys.argv[1] if len(sys.argv) > 1 else 'audio.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('audio ok', pcm.shape)
