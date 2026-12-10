// Renders the SVG app icon into PNG sizes (run once; outputs are committed).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const dir = path.join(__dirname, '../web/public/icons');
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: path.join(dir, `icon-${size}.png`), omitBackground: true });
  }
  // Monochrome badge for the Android status bar.
  const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 512 512"><path d="M256 118 92 196l164 78 164-78-164-78Z" fill="#fff"/><path d="M152 236v74c0 30 47 58 104 58s104-28 104-58v-74l-104 50-104-50Z" fill="#fff"/><path d="M398 206v92" stroke="#fff" stroke-width="20" stroke-linecap="round"/><circle cx="398" cy="314" r="20" fill="#fff"/></svg>`;
  await page.setViewportSize({ width: 96, height: 96 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${badge}</body></html>`);
  await page.screenshot({ path: path.join(dir, 'badge-96.png'), omitBackground: true });
  await browser.close();
})();
