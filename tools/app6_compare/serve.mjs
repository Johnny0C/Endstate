// The review page (decision 28): npm run compare, then open the address it prints.
// Runs on this computer only (127.0.0.1). Each verdict is saved at once in
// data/app6e-v1/drawing-review.json: codes and verdicts, none of the standard's content.
// `--build` compares the drawings again first, e.g. after a library update.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { amplifierItems, noteOf } from './amplifiers.mjs';
import { build, out } from './build.mjs';
import { fieldItems } from './fields.mjs';
import { lineItems } from './lines.mjs';
import { drawingId, saveVerdict, VERDICTS, verdictsFor } from './review.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
// REVIEW_FILE: another file to write to, for trying the page out.
const reviewFile = process.env.REVIEW_FILE ?? path.join(root, 'data/app6e-v1/drawing-review.json');
const PORT = Number(process.env.PORT ?? 8770);

if (!fs.existsSync(path.join(out, 'icons.json'))) {
  console.error(
    'The pictures of the standard are missing. First run:\n' +
      'tools/app6_oracle/.venv/Scripts/python tools/app6_compare/extract_icons.py reference/APP-06_EdE_V1.pdf',
  );
  process.exit(1);
}
/** A drawing of ours was changed or added since the comparison: a verdict would be about the old one. */
function stale() {
  const own = JSON.parse(fs.readFileSync(path.join(root, 'data/app6e-v1/own-drawings.json'), 'utf8')).drawings;
  const shown = new Map(JSON.parse(fs.readFileSync(path.join(out, 'data.json'), 'utf8')).map((i) => [i.key, i.own]));
  return Object.entries(own).some(([key, drawing]) => shown.get(key) !== drawingId(drawing));
}
if (process.argv.includes('--build') || !fs.existsSync(path.join(out, 'data.json')) || stale()) {
  console.log('Comparing the drawings (about two minutes)...');
  await build();
}
const data = (p) => JSON.parse(fs.readFileSync(path.join(root, 'data/app6e-v1', p), 'utf8'));
// The common symbols (decision 73), with what was found when they were compared.
const common = new Set(data('common-symbols.json').groups.flatMap((g) => Object.keys(g.codes)));
const found = data('symbol-review.json').symbols;
const symbols = JSON.parse(fs.readFileSync(path.join(out, 'data.json'), 'utf8')).map((i) =>
  common.has(i.key) ? { ...i, commonSymbol: true, ...noteOf(found, i.key) } : i,
);
const items = [...symbols, ...(await fieldItems()), ...(await lineItems()), ...(await amplifierItems())];
// The type of each symbol: its symbol set, and the heading of the standard it falls under.
const codeList = data('codelist.json');
const sets = new Map(codeList.symbolSets.map((s) => [s.code, s]));
for (const i of items) {
  // Frames and amplifiers bring their own.
  if (i.type) continue;
  const heading = `${i.code.slice(0, 2)}0000`;
  i.type = `${i.set}:${heading}`;
  i.typeName = sets.get(i.set).entities.find((e) => e.code === heading)?.name ?? heading;
}
// Our own drawings that wait for a verdict, when the page is started.
const given = verdictsFor(data('drawing-review.json'), items);
for (const i of items) if ((i.own || i.corrected94) && given[i.key] !== 'same') i.waits = true;
const byKey = new Map(items.map((i) => [i.key, i]));
const readReview = () => JSON.parse(fs.readFileSync(reviewFile, 'utf8'));

const server = http.createServer((req, res) => {
  const send = (status, type, body) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };
  const url = new URL(req.url, 'http://localhost').pathname;
  // Only this page may write, and only from this computer (no other site, no rebinding).
  const host = `127.0.0.1:${PORT}`;
  if (req.headers.host !== host) return send(403, 'text/plain', 'Forbidden');
  if (req.method === 'POST' && url === '/verdict') {
    if (req.headers.origin !== `http://${host}`) return send(403, 'text/plain', 'Forbidden');
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > 1000) req.destroy();
    });
    req.on('end', () => {
      try {
        const { key, verdict } = JSON.parse(body);
        if (!byKey.has(key) || !(verdict === null || VERDICTS.includes(verdict))) throw new Error('unknown value');
        saveVerdict(reviewFile, key, verdict, byKey.get(key));
        send(200, 'application/json', '{}');
      } catch (e) {
        send(400, 'text/plain', String(e));
      }
    });
    return;
  }
  const picture = /^\/(icons|figures|modifiers)\/([a-z0-9-]+\.png)$/.exec(url);
  if (url === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(here, 'review.html')));
  if (url === '/data.json') {
    return send(200, 'application/json', JSON.stringify({ items, verdicts: verdictsFor(readReview(), items) }));
  }
  if (picture && fs.existsSync(path.join(out, picture[1], picture[2]))) {
    return send(200, 'image/png', fs.readFileSync(path.join(out, picture[1], picture[2])));
  }
  send(404, 'text/plain', 'Not found');
});
server.listen(PORT, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${PORT} (Ctrl+C stops it)`));
