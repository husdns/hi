#!/usr/bin/env node
/* Renders the ad frame by frame in headless Chromium and encodes it with FFmpeg.
 *   node ad-video/render.cjs                      -> TikTok_Account_Ad.mp4 (project root)
 *   node ad-video/render.cjs --contact "@myshop"  -> same, with your contact handle
 *   node ad-video/render.cjs --stills 0.6,4.5,8   -> PNG stills only (for checking)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = __dirname;
const OUT = path.resolve(ROOT, '..', 'TikTok_Account_Ad.mp4');
const FPS = 60, DUR = 15, FRAMES = FPS * DUR;
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const contact = opt('--contact');
const stills = opt('--stills');
const workers = Number(opt('--workers') || Math.max(2, Math.min(4, os.cpus().length)));
const TMP = fs.mkdtempSync(path.join(opt('--tmp') || os.tmpdir(), 'adframes-'));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

async function openPage(browser, port) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1; });
  const q = contact ? `?contact=${encodeURIComponent(contact)}` : '';
  await page.goto(`http://127.0.0.1:${port}/scene.html${q}`);
  await page.evaluate(() => window.AD.init());
  return page;
}

async function grab(page, t, frame, type) {
  const data = await page.evaluate(([t, f, type]) => {
    window.AD.render(t, f);
    return document.getElementById('c').toDataURL(type === 'png' ? 'image/png' : 'image/jpeg', 0.97);
  }, [t, frame, type]);
  return Buffer.from(data.split(',')[1], 'base64');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--disable-gpu-vsync', '--force-color-profile=srgb'] });
  try {
    if (stills) {
      const page = await openPage(browser, port);
      const dir = opt('--out') || path.join(ROOT, 'stills');
      fs.mkdirSync(dir, { recursive: true });
      for (const s of stills.split(',').map(Number)) {
        const f = path.join(dir, `still_${s.toFixed(2)}.png`);
        fs.writeFileSync(f, await grab(page, s, Math.round(s * FPS), 'png'));
        console.log(f);
      }
      return;
    }
    console.log(`rendering ${FRAMES} frames with ${workers} workers -> ${TMP}`);
    const t0 = Date.now();
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: workers }, async () => {
      const page = await openPage(browser, port);
      while (next < FRAMES) {
        const f = next++;
        fs.writeFileSync(path.join(TMP, `f${String(f).padStart(4, '0')}.jpg`), await grab(page, f / FPS, f, 'jpg'));
        if (++done % 60 === 0) console.log(`  ${done}/${FRAMES}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      }
      await page.close();
    }));

    const wav = path.join(TMP, 'audio.wav');
    console.log('composing audio');
    execFileSync('python3', ['-I', path.join(ROOT, 'audio.py'), wav], { stdio: 'inherit' });

    console.log('encoding', OUT);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
      '-framerate', String(FPS), '-i', path.join(TMP, 'f%04d.jpg'), '-i', wav,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-level', '4.2',
      '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', '120', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
