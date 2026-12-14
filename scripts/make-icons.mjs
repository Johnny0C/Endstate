// Renders public/icon.svg to the PNG sizes the PWA manifest needs, using installed Edge.
// Run after changing the icon: npm run icons. The PNGs are committed.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
async function render(name, size, inset) {
  // Maskable icons keep their content inside the central 80% "safe zone" on a full-bleed background.
  const pad = Math.round(size * inset);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:#0e1317;width:${size}px;height:${size}px">` +
      `<div style="padding:${pad}px;width:${size}px;height:${size}px;box-sizing:border-box">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`,
  );
  await page.screenshot({ path: out(name), omitBackground: inset === 0 });
  console.log(`wrote public/${name}`);
}
await render('icon-192.png', 192, 0);
await render('icon-512.png', 512, 0);
await render('icon-maskable-512.png', 512, 0.12);
await browser.close();
