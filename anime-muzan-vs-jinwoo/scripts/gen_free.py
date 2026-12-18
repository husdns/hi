"""Free image generation via Pollinations (FLUX). No API key, no cost."""
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
STYLE = ", anime screencap, 2D cel shading, bold clean lineart, ufotable style, dramatic lighting, masterpiece"

def gen(name, prompt, w=1080, h=1920, seed=11, force=False, model="flux"):
    out = ROOT / "assets/images" / f"{name}.png"
    if out.exists() and not force: print("exists", out.name); return out
    url = ("https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt + STYLE) +
           f"?width={w}&height={h}&seed={seed}&model={model}&nologo=true&enhance=false&safe=false")
    for attempt in range(40):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "anime-pipeline/1.0"}), timeout=300) as r:
                data = r.read(); ctype = r.headers.get("Content-Type", "")
            if "image" not in ctype: raise RuntimeError(f"not an image: {ctype} {data[:200]!r}")
            from PIL import Image; import io
            Image.open(io.BytesIO(data)).convert("RGB").save(out)
            print("saved", out.name, Image.open(out).size); return out
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors="ignore")[:300]
            import re
            m = re.search(r"Retry after (\d+)s", body); wait = int(m.group(1)) + 1 if m else 30
            print("retry", attempt, name, e.code, f"wait {wait}s", flush=True); time.sleep(wait)
        except Exception as e:
            print("retry", attempt, name, str(e)[:200]); time.sleep(50)
    raise SystemExit(f"failed {name}")

if __name__ == "__main__":
    spec = json.loads(Path(sys.argv[1]).read_text())
    only = set(sys.argv[2:])
    for it in spec:
        if not only or it["name"] in only:
            gen(it["name"], it["prompt"], it.get("w", 1080), it.get("h", 1920), it.get("seed", 11), it.get("force", False))
