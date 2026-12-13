// Writes SCRIPT.md (the readable screenplay) from story/story.json so both never drift apart.
import fs from 'node:fs';
import path from 'node:path';
import { story, ROOT, GEN, exists, readJson } from './lib.mjs';

const tl = exists(path.join(GEN, 'timeline.json')) ? readJson(path.join(GEN, 'timeline.json')) : null;
const time = (fr) => { const s = Math.round(fr / story.fps); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const out = [];
out.push(`# ${story.title}`, '', `**${story.subtitle}**`, '', `> ${story.disclaimer}`, '');
if (tl) out.push(`المدة${tl.draft ? ' التقديرية' : ''}: **${time(tl.durationInFrames)}** — ${story.scenes.length} مشهداً — ${story.width}×${story.height} @ ${story.fps}fps`, '');
out.push('الكلمات بين `**` تظهر باللون الأصفر في الترجمة. (توقف) = صمت مقصود قبل الجملة.', '');
for (const s of story.scenes) {
  const t = tl?.scenes.find((x) => x.id === s.id);
  out.push(`## المشهد ${s.id.slice(1)} — ${s.title}${t ? ` \`${time(t.from)}\`` : ''}`, '');
  out.push(`- **الكاميرا:** ${s.camera.type}${s.camera.shake ? ` + اهتزاز ${s.camera.shake}` : ''}`);
  out.push(`- **الأصوات:** ${[...(s.ambience ?? []).map(([k]) => k), ...(s.sfx ?? []).map((x) => x.key)].join('، ') || '—'}`);
  out.push(`- **الرسم:** ${s.image}`, '');
  for (const l of s.lines) {
    const who = story.voices[l.speaker].label;
    out.push(`${l.pauseBefore >= 0.8 ? '*(توقف)* ' : ''}**${who}** _(${l.tone})_: ${l.text}`, '');
  }
}
fs.writeFileSync(path.join(ROOT, 'SCRIPT.md'), out.join('\n'));
console.log('wrote SCRIPT.md');
