"""Japanese voices with Open JTalk (offline, free). Two distinct timbres via pitch, speed and EQ."""
import sys, json
from pathlib import Path
import numpy as np, scipy.signal as sg, scipy.io.wavfile as wav
import pyopenjtalk
sys.path.insert(0, str(Path(__file__).parent))
from timeline import DIALOGUE, GRUNTS, MUZAN, JINWOO, SR

OUT = Path(__file__).resolve().parent.parent / "assets" / "voices"
OUT.mkdir(parents=True, exist_ok=True)

def voice_fx(x, who):
    x = x.astype(np.float64) / 32768.0
    if who == "muzan":
        # darker, chesty, slightly breathy: low shelf boost, cut highs, gentle saturation
        b, a = sg.butter(2, 6500 / (SR / 2)); x = sg.lfilter(b, a, x)
        b, a = sg.butter(2, 220 / (SR / 2)); x = x + 0.6 * sg.lfilter(b, a, x)
        x = np.tanh(1.6 * x) / np.tanh(1.6)
    else:
        # cold, close, crisp: high-pass, presence, compression
        b, a = sg.butter(2, 110 / (SR / 2), "high"); x = sg.lfilter(b, a, x)
        b, a = sg.butter(2, [2500 / (SR / 2), 5000 / (SR / 2)], "band"); x = x + 0.35 * sg.lfilter(b, a, x)
        x = np.tanh(2.2 * x) / np.tanh(2.2)
    x /= max(1e-9, np.abs(x).max()); return (0.92 * x).astype(np.float32)

def synth(text, who, loud=False):
    p = MUZAN if who == "muzan" else JINWOO
    x, sr = pyopenjtalk.tts(text, speed=p["speed"] * (1.12 if loud else 1.0), half_tone=p["half_tone"] + (1.5 if loud else 0))
    assert sr == SR
    # trim silence
    a = np.abs(x); idx = np.where(a > 300)[0]
    x = x[max(0, idx[0] - 600): idx[-1] + 2400]
    return voice_fx(x, who)

meta = {}
for lid, who, t, jp, ar in DIALOGUE:
    y = synth(jp, who); wav.write(OUT / f"{lid}.wav", SR, y)
    meta[lid] = dict(who=who, start=t, dur=len(y) / SR, jp=jp, ar=ar)
for lid, who, t, jp in GRUNTS:
    y = synth(jp, who, loud=True); wav.write(OUT / f"{lid}.wav", SR, y)
    meta[lid] = dict(who=who, start=t, dur=len(y) / SR, jp=jp, ar=None)
(OUT / "voices.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
for k, v in meta.items(): print(k, v["who"], f'{v["start"]:.1f} +{v["dur"]:.2f}s', v["jp"])
