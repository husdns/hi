// Generates one reference sheet per character. Every scene is later drawn with
// these sheets as image references so the designs stay identical across scenes.
import fs from 'node:fs';
import path from 'node:path';
import { story, config, GEN, request, ensureDir, exists, flag, only, hash } from './lib.mjs';

const cfg = config('images');
const KEY = process.env.OPENAI_API_KEY || 'proxy-injected';
const dir = path.join(GEN, 'characters');
ensureDir(dir);

const pick = only();
for (const [id, ch] of Object.entries(story.characters)) {
  if (pick && !pick.includes(id)) continue;
  const out = path.join(dir, `${id}.png`);
  const meta = out.replace(/\.png$/, '.json');
  const prompt = `${story.style}\n\nCHARACTER DESIGN SHEET.\n${ch.prompt}`;
  const h = hash({ prompt, cfg });
  if (!flag('force') && exists(out) && exists(meta) && JSON.parse(fs.readFileSync(meta, 'utf8')).hash === h) {
    console.log(`= ${id} (cached)`);
    continue;
  }
  console.log(`> ${id}: generating character sheet...`);
  const res = await request('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, prompt, size: '1536x1024', quality: cfg.quality, n: 1 }),
  }, { label: `character ${id}` });
  const data = await res.json();
  fs.writeFileSync(out, Buffer.from(data.data[0].b64_json, 'base64'));
  fs.writeFileSync(meta, JSON.stringify({ hash: h, prompt }, null, 2));
  console.log(`  saved ${path.relative(process.cwd(), out)}`);
}
