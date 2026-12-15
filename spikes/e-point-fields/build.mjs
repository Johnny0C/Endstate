// Builds the demo into one file that opens with a double-click: out/demo.html (git-ignored, because it
// holds pictures of the standard). Run: node spikes/e-point-fields/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const icons = path.join(root, 'tools/app6_compare/out/icons');
const pictures = {};
for (const f of fs.existsSync(icons) ? fs.readdirSync(icons) : []) {
  const m = /^25-(13\d{4})-\d\.png$/.exec(f);
  if (m) (pictures[m[1]] ??= []).push(`data:image/png;base64,${fs.readFileSync(path.join(icons, f)).toString('base64')}`);
}
const result = await build({
  root: here,
  configFile: false,
  logLevel: 'error',
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"', __PICTURES__: JSON.stringify(pictures) },
  build: { write: false, lib: { entry: path.join(here, 'main.tsx'), formats: ['iife'], name: 'demo' } },
});
const js = [result].flat()[0].output.find((o) => o.type === 'chunk').code;
const css = fs.readFileSync(path.join(here, 'demo.css'), 'utf8');
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(
  path.join(here, 'out/demo.html'),
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Command and Control Points demo</title><style>${css}</style>` +
    `<body><div id="root"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`,
);
console.log('spikes/e-point-fields/out/demo.html');
