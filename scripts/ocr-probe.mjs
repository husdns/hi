import { chromium, devices } from 'playwright';
const files = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ar-IQ' });
for (const f of files) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
  await page.goto('http://localhost:4173/#/ocr');
  await page.getByTestId('ocr-files').setInputFiles(f);
  const t0 = Date.now();
  await page.getByRole('button', { name: /استخراج البيانات/ }).click();
  await page.waitForSelector('[data-field]', { timeout: 240000 });
  const out = await page.$$eval('[data-field]', (els) => els.map((e) => ({ k: e.getAttribute('data-field'), t: e.getAttribute('data-trust'), v: e.querySelector('input')?.value, crop: !!e.querySelector('img') })).filter((x) => x.v || x.t));
  const badges = await page.$$eval('li .rounded-full', (els) => els.map((e) => e.textContent).filter(Boolean).slice(0, 8));
  console.log('\n==', f.split('/').pop(), `${((Date.now() - t0) / 1000).toFixed(1)}s`, badges.join(' | '));
  if (process.env.DUMP) { const imgs = await page.$$eval('[data-field] img', (els) => els.map((e) => [e.closest('[data-field]').getAttribute('data-field'), e.src])); const fs = await import('node:fs'); for (const [k, src] of imgs) fs.writeFileSync(`${process.env.DUMP}/${k}.jpg`, Buffer.from(src.split(',')[1], 'base64')); }
  for (const o of out) console.log(' ', o.k.padEnd(22), (o.t ?? '-').padEnd(10), o.crop ? '[crop]' : '      ', o.v);
  await page.close();
}
await browser.close();
