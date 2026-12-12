# TikTok account ad: 15 s video

Output: `../TikTok_Account_Ad.mp4` (1080×1920, 60 fps, H.264 High + AAC 320k, 15 s).

Re-render (headless Chromium + FFmpeg, about 2 minutes):

```bash
node ad-video/render.cjs                        # default contact: @insapoee
node ad-video/render.cjs --contact "@myshop"    # put your own handle / contact in the final scene
node ad-video/render.cjs --stills 1,4.5,8,11    # PNG stills for checking
```

- `scene.js`: frame-by-frame motion graphics (5 scenes, synced to 120 BPM).
- `audio.py`: original soundtrack synthesised from scratch (no samples, free for commercial use).
- `assets/source.jpg`: the original screenshot, shown whole in a gold frame (title rewritten in the renderer; set it with `?title=`). `assets/avatar.png` is a uniform-scale circular crop of it.
- Fonts: El Messiri, Cinzel, Playfair Display (SIL Open Font License).
