"""Align the known script to the narration using the recording's pauses.

Speech segments come from ffmpeg silencedetect. Phrase boundaries in the script
(line breaks and "...") are placed proportionally to their character position
in the speech-only time, then snapped to the nearest real pause. Words inside a
phrase are spread by length. Output: public/timeline.json
"""
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / 'public/audio/narration.mp3'

def silences(path, noise='-35dB', d=0.28):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af',
                          f'silencedetect=noise={noise}:d={d}', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', out)]
    en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', out)]
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of',
                                'default=nw=1:nk=1', str(path)], capture_output=True, text=True).stdout)
    if len(en) < len(st):
        en.append(dur)
    return list(zip(st, en)), dur

# ---------- parse script ----------
scenes, phrases = [], []
for raw in (ROOT / 'story.txt').read_text(encoding='utf8').splitlines():
    raw = raw.strip()
    if not raw:
        continue
    if raw.startswith('## '):
        scenes.append({'id': raw[3:], 'phrases': []})
        continue
    speaker = 'narrator'
    m = re.match(r'^>(.+?):\s*(.*)$', raw)
    if m:
        speaker, raw = m.group(1), m.group(2)
    # split on "..." keeping the dots on the left part
    parts = [p.strip() for p in re.split(r'(?<=\.\.\.)\s+', raw) if p.strip()]
    for p in parts:
        words = []
        for w in p.split():
            hl = '*' in w
            words.append({'text': w.replace('*', ''), 'hl': hl})
        # multi-word *highlights*: mark words between an opening and closing star
        inside = False
        for w, rw in zip(words, p.split()):
            opens, closes = rw.startswith('*'), rw.rstrip('.،!؟:').endswith('*')
            if opens: inside = True
            if inside: w['hl'] = True
            if closes: inside = False
        ph = {'scene': scenes[-1]['id'], 'speaker': speaker, 'words': words,
              'chars': sum(len(w['text']) for w in words) + len(words)}
        scenes[-1]['phrases'].append(len(phrases))
        phrases.append(ph)

sil, dur = silences(AUDIO)
# speech regions
speech, t = [], 0.0
for a, b in sil:
    if a > t + 0.05:
        speech.append((t, a))
    t = b
if t < dur - 0.05:
    speech.append((t, dur))
speech_total = sum(b - a for a, b in speech)

def speech_to_time(s):
    """map seconds-of-speech -> absolute time"""
    acc = 0.0
    for a, b in speech:
        if acc + (b - a) >= s:
            return a + (s - acc)
        acc += b - a
    return speech[-1][1]

total_chars = sum(p['chars'] for p in phrases)
# Expected end time of each phrase (char-proportional over speech-only time)
acc, expected = 0, []
for p in phrases:
    acc += p['chars']
    expected.append(speech_to_time(acc / total_chars * speech_total))
# Optimal monotonic assignment of the n-1 phrase boundaries to distinct pauses (DP).
gaps = [(a, b) for a, b in sil if a > speech[0][0] + 0.2 and b < dur - 0.05]
n, m = len(phrases) - 1, len(gaps)
INF = float('inf')
rate = speech_total / total_chars  # seconds of speech per char

def spt(t):
    """speech-only seconds elapsed before absolute time t"""
    acc = 0.0
    for a, b in speech:
        if t <= a: break
        acc += min(t, b) - a
    return acc

g_start = [spt(g[0]) for g in gaps]
g_end = [spt(g[1]) for g in gaps]
first = spt(speech[0][0])
def cost(i, j_prev, j):
    st = first if j_prev < 0 else g_end[j_prev]
    d = g_start[j] - st
    exp_d = phrases[i]['chars'] * rate
    if d <= 0.15: return INF
    # duration fit (relative) + light pull toward the global position estimate
    return abs(d - exp_d) / max(0.6, exp_d) * 2.0 + abs(gaps[j][0] - expected[i]) * 0.08 - 0.25 * min(1.0, gaps[j][1] - gaps[j][0])

dp = [[INF] * m for _ in range(n)]
back = [[-1] * m for _ in range(n)]
for j in range(m):
    dp[0][j] = cost(0, -1, j)
for i in range(1, n):
    for j in range(i, m):
        best, arg = INF, -1
        for jp in range(i - 1, j):
            if dp[i - 1][jp] == INF: continue
            c = dp[i - 1][jp] + cost(i, jp, j)
            if c < best: best, arg = c, jp
        dp[i][j], back[i][j] = best, arg
# last phrase runs to the end of speech
endsp = spt(speech[-1][1])
for j in range(m):
    if dp[n - 1][j] < INF:
        d = endsp - g_end[j]; e = phrases[n]['chars'] * rate
        dp[n - 1][j] += abs(d - e) / max(0.6, e) * 2.0
j = min(range(m), key=lambda j: dp[n - 1][j])
chosen = [0] * n
for i in range(n - 1, -1, -1):
    chosen[i] = j
    j = back[i][j]
prev = speech[0][0]
for i, p in enumerate(phrases):
    if i < n:
        g = gaps[chosen[i]]
        p['start'], p['end'] = prev, g[0]
        prev = g[1]
    else:
        p['start'], p['end'] = prev, speech[-1][1]
    nchar = p['chars']; t0 = p['start']; span = max(0.2, p['end'] - p['start'])
    for w in p['words']:
        w['at'] = round(t0, 3); t0 += (len(w['text']) + 1) / nchar * span
err = [abs(gaps[chosen[i]][0] - expected[i]) for i in range(n)]
print(f'boundary drift from estimate: mean {sum(err)/len(err):.2f}s, max {max(err):.2f}s')


# ---------- DTW refinement against a timed TTS reference (tools/ref) ----------
REF = ROOT / 'tools' / 'ref'
if (REF / 'ref.mp3').exists() and (REF / 'ref_align.json').exists():
    import numpy as np, librosa
    SRR, HOP = 16000, 400  # 25 ms frames
    def feats(path):
        y, _ = librosa.load(str(path), sr=SRR)
        m = librosa.feature.mfcc(y=y, sr=SRR, n_mfcc=20, hop_length=HOP, n_fft=1024)[1:]
        m = (m - m.mean(1, keepdims=True)) / (m.std(1, keepdims=True) + 1e-6)
        return m
    A, B = feats(REF / 'ref.mp3'), feats(AUDIO)
    D, wp = librosa.sequence.dtw(X=A, Y=B, metric='cosine')
    wp = wp[::-1]
    ref_t = wp[:, 0] * HOP / SRR
    usr_t = wp[:, 1] * HOP / SRR
    def to_user(t):
        i = np.searchsorted(ref_t, t)
        i = min(max(i, 0), len(ref_t) - 1)
        j = i
        while j + 1 < len(ref_t) and ref_t[j + 1] == ref_t[i]: j += 1
        return float(usr_t[i:j + 1].mean())
    al = json.loads((REF / 'ref_align.json').read_text(encoding='utf8'))
    chars, cst, cen = al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']
    # word start/end times in the reference, in reading order
    ref_words, cur = [], None
    for c, a0, a1 in zip(chars, cst, cen):
        if c.isspace():
            if cur: ref_words.append(cur); cur = None
            continue
        if cur is None: cur = [a0, a1]
        else: cur[1] = a1
    if cur: ref_words.append(cur)
    all_words = [w for p in phrases for w in p['words']]
    if len(ref_words) != len(all_words):
        print(f'! word count mismatch ref={len(ref_words)} script={len(all_words)}; keeping pause alignment')
    else:
        k = 0
        for p in phrases:
            for w in p['words']:
                w['at'] = round(to_user(ref_words[k][0]), 3); w['end'] = to_user(ref_words[k][1]); k += 1
        def snap(t, kind):
            # snap phrase edges onto the nearest real pause edge (within 0.35 s)
            best = None
            for a0, b0 in sil:
                e = b0 if kind == 'start' else a0
                if abs(e - t) < 0.35 and (best is None or abs(e - t) < abs(best - t)): best = e
            return best if best is not None else t
        for i, p in enumerate(phrases):
            p['start'] = snap(p['words'][0]['at'], 'start')
            p['end'] = snap(max(p['words'][-1]['end'], p['start'] + 0.2), 'end')
            p['words'][0]['at'] = round(p['start'], 3)
            for w in p['words']: w.pop('end', None)
        for i in range(1, len(phrases)):
            if phrases[i]['start'] < phrases[i - 1]['end']:
                mid = (phrases[i]['start'] + phrases[i - 1]['end']) / 2
                phrases[i - 1]['end'] = mid; phrases[i]['start'] = mid
        print('DTW alignment applied')

for s in scenes:
    ps = [phrases[i] for i in s['phrases']]
    s['speechStart'] = ps[0]['start']; s['speechEnd'] = ps[-1]['end']
# scene boundaries: midway in the pause before each scene's first phrase
for i, s in enumerate(scenes):
    s['start'] = 0.0 if i == 0 else round((scenes[i - 1]['speechEnd'] + s['speechStart']) / 2, 3)
for i, s in enumerate(scenes):
    s['end'] = round(scenes[i + 1]['start'], 3) if i + 1 < len(scenes) else round(dur + 3.0, 3)
    s['phrases'] = [{k: phrases[j][k] for k in ('speaker', 'words', 'start', 'end')} for j in s['phrases']]

out = {'audio': 'audio/narration.mp3', 'audioDuration': dur, 'duration': scenes[-1]['end'], 'scenes': scenes}
(ROOT / 'public/timeline.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf8')
print(f'{len(phrases)} phrases, {len(speech)} speech segments, {len(sil)} pauses, audio {dur:.1f}s')
for s in scenes:
    print(s['id'], f"{s['start']:6.1f}-{s['end']:6.1f}", ' | '.join(' '.join(w['text'] for w in p['words'])[:28] + f" @{p['start']:.1f}" for p in s['phrases'][:2]))
