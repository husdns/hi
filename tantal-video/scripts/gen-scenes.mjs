// Draws each scene background, passing the character sheets of the characters
// that appear in it (and scene 01 as a style anchor) as references.
import fs from 'node:fs';
import path from 'node:path';
import { story, config, GEN, request, ensureDir, exists, flag, only, hash } from './lib.mjs';

const cfg = config('images');
const KEY = process.env.OPENAI_API_KEY || 'proxy-injected';
const dir = path.join(GEN, 'scenes');
ensureDir(dir);
const charDir = path.join(GEN, 'characters');
const pick = only();

for (const scene of story.scenes) {
  if (pick && !pick.includes(scene.id)) continue;
  const out = path.join(dir, `${scene.id}.png`);
  const meta = out.replace(/\.png$/, '.json');

  const refs = [];
  for (const c of scene.characters) {
    const p = path.join(charDir, `${c}.png`);
    if (!exists(p)) throw new Error(`Missing character sheet ${c}.png — run "npm run gen:characters" first.`);
    refs.push(p);
  }
  const styleAnchor = path.join(dir, 's01.png');
  if (scene.id !== 's01' && exists(styleAnchor)) refs.push(styleAnchor);

  const castNotes = scene.characters
    .map((c, i) => `Reference image ${i + 1} is the design sheet of ${story.characters[c].name} (${c}); draw them EXACTLY with this face, build and clothing.`)
    .join('\n');
  const prompt = [
    story.style,
    'SCENE (vertical 9:16, single full illustration, no panels, no text):',
    scene.image,
    castNotes,
    refs.includes(styleAnchor) ? 'The last reference image defines the overall art style, line quality and color palette to match.' : '',
    'Keep the top 12% and bottom 18% of the frame free of faces (subtitles and app UI go there). Keep all important subjects inside the central 80% of the width (the sides get cropped to 9:16).',
  ].filter(Boolean).join('\n\n');

  const h = hash({ prompt, cfg, refs: refs.map((r) => fs.statSync(r).size) });
  if (!flag('force') && exists(out) && exists(meta) && JSON.parse(fs.readFileSync(meta, 'utf8')).hash === h) {
    console.log(`= ${scene.id} (cached)`);
    continue;
  }
  console.log(`> ${scene.id} ${scene.title}: ${refs.length} reference(s)...`);

  let res;
  if (refs.length) {
    const form = new FormData();
    form.append('model', cfg.model);
    form.append('prompt', prompt);
    form.append('size', cfg.size);
    form.append('quality', cfg.quality);
    for (const r of refs) form.append('image[]', new Blob([fs.readFileSync(r)], { type: 'image/png' }), path.basename(r));
    res = await request('https://api.openai.com/v1/images/edits', {
      method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: form,
    }, { label: `scene ${scene.id}` });
  } else {
    res = await request('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, prompt, size: cfg.size, quality: cfg.quality, n: 1 }),
    }, { label: `scene ${scene.id}` });
  }
  const data = await res.json();
  fs.writeFileSync(out, Buffer.from(data.data[0].b64_json, 'base64'));
  fs.writeFileSync(meta, JSON.stringify({ hash: h, prompt }, null, 2));
  console.log(`  saved ${path.relative(process.cwd(), out)}`);
}
