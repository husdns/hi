"""Original cinematic score for the ad, fully synthesized (no samples, no third-party music).

Output: 48 kHz stereo 16-bit WAV, length = DURATION seconds.
Timeline is locked to the video (see render.py):
  0.0  dark open, gold light rises  -> soft sub hit + shimmer
  2.5  phone reveal                 -> big boom, pad + pulse start
  7.0  camera move into profile     -> whoosh
 13.0  showcase                     -> whoosh + lift
 18.0  outro / end card             -> final boom, tail to silence
"""
import sys
import wave
import numpy as np

SR = 48000
DURATION = 22.5
N = int(SR * DURATION)
rng = np.random.default_rng(7)
t_all = np.arange(N) / SR


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env_adsr(n, a, d, s, r):
    a, d, r = int(a * SR), int(d * SR), int(r * SR)
    sustain = max(n - a - d - r, 0)
    e = np.concatenate([
        np.linspace(0, 1, a, endpoint=False) ** 2,
        np.linspace(1, s, d, endpoint=False),
        np.full(sustain, s),
        np.linspace(s, 0, r) ** 1.5,
    ])
    return e[:n] if len(e) >= n else np.pad(e, (0, n - len(e)))


def place(buf, sig, t0, gain=1.0):
    i = int(t0 * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def fft_lowpass(x, fc, slope=6.0):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (f / fc) ** (2 * slope / 6))
    return np.fft.irfft(X, len(x))


def fft_bandpass(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4) / np.sqrt(1 + (f / hi) ** 4)
    return np.fft.irfft(X, len(x))


# ---------------------------------------------------------------- instruments
def pad_voice(freq, dur, bright=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for det in (-0.11, 0.0, 0.13):  # detuned ensemble
        f = freq * 2 ** (det / 12)
        ph = rng.uniform(0, 2 * np.pi)
        for h in range(1, 9):
            sig += np.sin(2 * np.pi * f * h * t + ph * h) / h ** (1.6 / bright)
    sig *= env_adsr(n, 1.4, 0.8, 0.85, 1.6)
    return sig / 6


def bell(freq, dur=3.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    partials = [(1, 1.0, 1.6), (2.0, 0.35, 0.9), (3.01, 0.18, 0.6), (4.2, 0.08, 0.35), (5.4, 0.04, 0.25)]
    sig = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * freq * r * t) for r, a, d in partials)
    attack = np.minimum(t / 0.004, 1)
    return sig * attack * 0.5


def sub_boom(dur=3.5, f0=72, f1=30, noise=0.25):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.35)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 1.1)
    click = fft_lowpass(rng.standard_normal(n), 900) * np.exp(-t / 0.05) * noise
    return np.tanh(1.6 * (body + click)) * 0.9


def whoosh(dur=1.6, peak=0.65):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    e = np.where(t < peak * dur, (t / (peak * dur)) ** 2.2, np.exp(-(t - peak * dur) / 0.22))
    lo = fft_bandpass(x, 300, 1500)
    hi = fft_bandpass(x, 1500, 7000)
    mix = t / dur
    return (lo * (1 - mix) + hi * mix) * e * 0.35


def riser(dur=2.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = fft_bandpass(rng.standard_normal(n), 800, 9000)
    e = (t / dur) ** 3
    tone = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (2 * t / dur)) / SR) * 0.25
    return (x * 0.5 + tone) * e * 0.4


def shimmer(dur=2.5, base=midi(86)):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for k, r in enumerate([1, 1.5, 2, 2.5, 3]):
        sig += np.sin(2 * np.pi * base * r * t + k) * (0.5 + 0.5 * np.sin(2 * np.pi * (3 + k) * t))
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return sig * e * 0.05


# ---------------------------------------------------------------- arrangement
L = np.zeros(N)
R = np.zeros(N)
music = np.zeros(N)

# Opening: low drone + shimmer as the gold light appears
drone_n = int(2.8 * SR)
td = np.arange(drone_n) / SR
drone = (np.sin(2 * np.pi * midi(38) * td) + 0.4 * np.sin(2 * np.pi * midi(50) * td * 1.002)) * (td / 2.8) ** 1.5
place(music, drone * 0.35, 0.0)
place(music, sub_boom(2.5, 55, 28, 0.1), 0.25, 0.45)
place(music, shimmer(2.6), 0.2, 1.0)
place(music, riser(2.2), 0.3, 0.8)

# Progression in D minor, 80 bpm (beat = 0.75 s), 2 bars per chord (6 s)... we use 3 s per chord
BEAT = 0.75
chords = [  # (start, root-position notes)
    (2.5, [50, 57, 62, 65]),    # Dm
    (5.5, [46, 53, 58, 62]),    # Bb
    (8.5, [53, 57, 60, 65]),    # F
    (11.5, [48, 55, 60, 64]),   # C
    (14.5, [50, 57, 62, 65]),   # Dm
    (17.5, [46, 53, 58, 62]),   # Bb -> resolves on outro
]
for i, (st, notes) in enumerate(chords):
    dur = 3.6 if i < len(chords) - 1 else 5.0
    for m in notes:
        place(music, pad_voice(midi(m), dur, bright=0.9), st, 0.55)
    # sub bass
    nb = int(dur * SR)
    tb = np.arange(nb) / SR
    bass = np.sin(2 * np.pi * midi(notes[0] - 12) * tb) * env_adsr(nb, 0.3, 0.5, 0.8, 1.2)
    place(music, bass, st, 0.35)

# Bell motif (sparse, elegant) — D minor pentatonic phrases
motif = [(0, 74), (1, 77), (2, 81), (3, 79), (5, 77), (6, 74), (8, 72), (10, 74)]
for rep, base_t in enumerate([3.25, 9.25, 15.25]):
    for step, m in motif:
        tt = base_t + step * BEAT
        if tt < 19.5:
            place(music, bell(midi(m)), tt, 0.32 - 0.05 * rep)

# Pulse: soft low heartbeat on beats from reveal to outro
for k in range(int((18.0 - 3.25) / BEAT)):
    tt = 3.25 + k * BEAT
    n = int(0.5 * SR)
    tp = np.arange(n) / SR
    kick = np.sin(2 * np.pi * (45 + 40 * np.exp(-tp / 0.04)) * tp) * np.exp(-tp / 0.16)
    place(music, kick, tt, 0.28 if k % 2 == 0 else 0.16)

# Hits and transitions
place(music, sub_boom(4.0), 2.5, 0.9)
place(music, shimmer(3.0, midi(81)), 2.5, 1.2)
place(music, whoosh(1.4), 6.2, 1.0)
place(music, riser(1.5), 11.6, 0.7)
place(music, whoosh(1.4), 12.2, 0.9)
place(music, shimmer(3.0, midi(86)), 13.0, 1.0)
place(music, whoosh(1.6, 0.7), 17.0, 0.8)
# accents for the follower and like reveals
place(music, bell(midi(74), 4.0), 14.5, 0.4)
place(music, bell(midi(81), 4.0), 14.55, 0.22)
place(music, bell(midi(77), 4.0), 16.45, 0.4)
place(music, bell(midi(84), 4.0), 16.5, 0.22)
place(music, shimmer(1.8, midi(89)), 14.4, 0.7)
place(music, shimmer(1.8, midi(91)), 16.35, 0.7)
place(music, sub_boom(4.5, 65, 26), 18.0, 1.0)
place(music, bell(midi(62), 5.0), 18.0, 0.45)
place(music, bell(midi(69), 5.0), 18.05, 0.3)
place(music, bell(midi(74), 5.0), 18.1, 0.25)
place(music, shimmer(3.5, midi(93)), 18.4, 0.8)

# ---------------------------------------------------------------- reverb + stereo
def reverb_ir(seconds, decay, seed):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = r.standard_normal(n) * np.exp(-t / decay)
    ir = fft_lowpass(ir, 6000)
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
    return ir / np.sqrt(np.sum(ir ** 2))


def convolve(x, ir):
    n = len(x) + len(ir)
    nfft = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(ir, nfft), nfft)
    return y[: len(x)]


dry = fft_lowpass(music, 12000)
wetL = convolve(dry, reverb_ir(3.2, 0.9, 1))
wetR = convolve(dry, reverb_ir(3.2, 0.9, 2))
L = dry * 0.78 + wetL * 0.32
R = dry * 0.78 + wetR * 0.32

# gentle master fade in/out
fade_in = np.clip(t_all / 0.15, 0, 1)
fade_out = np.clip((DURATION - t_all) / 2.2, 0, 1) ** 1.5
L *= fade_in * fade_out
R *= fade_in * fade_out

stereo = np.stack([L, R], axis=1)
stereo -= stereo.mean(axis=0)
stereo = np.tanh(stereo / np.max(np.abs(stereo)) * 1.15) / np.tanh(1.15)
stereo *= 10 ** (-1.0 / 20)  # -1 dBFS peak

out = sys.argv[1] if len(sys.argv) > 1 else "music.wav"
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((stereo * 32767).astype("<i2").tobytes())
print("wrote", out, DURATION, "s")
