// Packs the committed project (no node_modules / build output) into a ZIP.
import { execSync } from 'node:child_process';
const out = process.argv[2] ?? 'emis-epic-voice-assistant.zip';
execSync(`git archive --format=zip --prefix=emis-epic-voice-assistant/ -o "${out}" HEAD`, { stdio: 'inherit' });
console.log('written', out);
