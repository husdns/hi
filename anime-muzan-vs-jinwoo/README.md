# MUZAN VS SUNG JIN-WOO — Infinity Castle (anime short, 9:16)

Project folder for the vertical anime battle video.

- `scripts/gen_image.py` — generates images with OpenAI `gpt-image-2` (medium quality) and logs the estimated cost of every call in `assets/api_cost_log.jsonl`.
- `scripts/test_images.json` — prompts for the 3-image test scene.
- `assets/` — images, voices, sound effects, music.
- `renders/` — rendered MP4 files.
- `subtitles/` — Arabic SRT subtitles.

Status: waiting on OpenAI API credits (the account returned `credit_balance_exhausted`; nothing has been charged yet).
