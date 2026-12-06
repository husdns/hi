// Renders the same synthetic form the OCR E2E test draws (invented names) to a PNG.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:4173/');
const png = await page.evaluate(async () => {
  await document.fonts.load('600 40px "IBM Plex Sans Arabic"', 'اسم');
  const c = document.createElement('canvas'); c.width = 1100; c.height = 900;
  const x = c.getContext('2d');
  x.fillStyle = '#e9e6df'; x.fillRect(0, 0, c.width, c.height);
  x.translate(550, 450); x.rotate((3 * Math.PI) / 180); x.translate(-550, -450);
  x.fillStyle = '#fff'; x.fillRect(80, 60, 940, 780);
  x.fillStyle = '#111'; x.font = '600 40px "IBM Plex Sans Arabic"'; x.direction = 'rtl'; x.textAlign = 'right';
  ['استمارة تسجيل طالب', 'اسم الطالب: يوسف', 'اسم الأب: خالد', 'اسم الجد: منير', 'اللقب: الربيعي', 'اسم الأم: ليلى', 'اسم والد الأم: صباح'].forEach((l, i) => x.fillText(l, 960, 150 + i * 95));
  return c.toDataURL('image/png');
});
writeFileSync(process.argv[2], Buffer.from(png.split(',')[1], 'base64'));
await browser.close();
