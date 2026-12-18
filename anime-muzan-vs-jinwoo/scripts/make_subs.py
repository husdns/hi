"""Arabic SRT (deliverable) + styled ASS (burned in: Arabic line + small Japanese line)."""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from timeline import MUZAN, JINWOO, W, H
ROOT = Path(__file__).resolve().parent.parent
meta = json.loads((ROOT / "assets/voices/voices.json").read_text())
lines = sorted([(v["start"], v) for v in meta.values() if v["ar"]], key=lambda x: x[0])

def srt_t(s): ms = int(round(s*1000)); return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
def ass_t(s): cs = int(round(s*100)); return f"{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}"
RLE, PDF = "\u202b", "\u202c"
srt, ev = [], []
for i, (st, v) in enumerate(lines, 1):
    en = st + v["dur"] + 0.45
    p = MUZAN if v["who"] == "muzan" else JINWOO
    srt.append(f"{i}\n{srt_t(st-0.05)} --> {srt_t(en)}\n{RLE}{p['name']}: {v['ar']}{PDF}\n")
    ev.append(f"Dialogue: 0,{ass_t(st-0.05)},{ass_t(en)},JP,,0,0,0,,{v['jp']}")
    ev.append(f"Dialogue: 1,{ass_t(st-0.05)},{ass_t(en)},AR,,0,0,0,,{{\\c{p['color']}&}}{p['name']}: {v['ar']}\u200f")
(ROOT / "subtitles/muzan_vs_jinwoo_ar.srt").write_text("\n".join(srt), encoding="utf-8")
ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: AR,Noto Sans Arabic,66,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,4,2,2,70,70,330,1
Style: JP,Noto Sans CJK JP,40,&H00D8D8D8,&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,3,1,2,70,70,425,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(ev) + "\n"
(ROOT / "subtitles/muzan_vs_jinwoo_ar.ass").write_text(ass, encoding="utf-8")
print("\n".join(srt))
