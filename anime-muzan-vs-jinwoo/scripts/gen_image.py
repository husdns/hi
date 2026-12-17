"""Generate one image with OpenAI gpt-image-2 and log the cost (usage tokens)."""
import base64, json, sys, time, urllib.request, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "assets" / "api_cost_log.jsonl"
# per 1M tokens (gpt-image-2): text in 5, image in 8, image out 30
RATES = {"text_in": 5.0, "image_in": 8.0, "image_out": 30.0}

def cost(usage):
    det = usage.get("input_tokens_details", {}) or {}
    t_in = det.get("text_tokens", usage.get("input_tokens", 0))
    i_in = det.get("image_tokens", 0)
    out = usage.get("output_tokens", 0)
    return (t_in * RATES["text_in"] + i_in * RATES["image_in"] + out * RATES["image_out"]) / 1e6

def log(kind, name, usage, extra=None):
    c = cost(usage) if usage else 0
    with open(LOG, "a") as f:
        f.write(json.dumps({"t": time.time(), "kind": kind, "name": name, "usage": usage, "usd_est": round(c, 4), **(extra or {})}) + "\n")
    return c

def generate(name, prompt, size="1024x1536", quality="medium", background=None):
    out = ROOT / "assets" / "images" / f"{name}.png"
    if out.exists():
        print("exists, skipping (no cost):", out); return out
    body = {"model": "gpt-image-2", "prompt": prompt, "size": size, "quality": quality, "n": 1}
    if background: body["background"] = background
    req = urllib.request.Request("https://api.openai.com/v1/images/generations", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer dummy"})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode()[:800]); sys.exit(1)
    out.write_bytes(base64.b64decode(d["data"][0]["b64_json"]))
    c = log("image", name, d.get("usage"), {"quality": quality, "size": size})
    print(f"saved {out}  est ${c:.4f}  usage={d.get('usage')}")
    return out

if __name__ == "__main__":
    spec = json.loads(Path(sys.argv[1]).read_text())
    for item in spec:
        if item["name"] in sys.argv[2:] or len(sys.argv) == 2:
            generate(item["name"], item["prompt"], item.get("size", "1024x1536"), item.get("quality", "medium"), item.get("background"))
