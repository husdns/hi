// Copies Tesseract.js worker, WASM core and the Arabic language model into
// public/ocr so OCR runs fully on-device and offline (no CDN, no uploads).
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'public', 'ocr');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

const nm = join(root, 'node_modules');
const copies = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz', 'lang/ara.traineddata.gz'],
];
let ok = 0;
for (const [from, to] of copies) {
  const src = join(nm, from);
  if (!existsSync(src)) { console.warn('[copy-ocr] missing', from); continue; }
  cpSync(src, join(out, to));
  ok++;
}
console.log(`[copy-ocr] copied ${ok}/${copies.length} OCR assets to public/ocr`);
