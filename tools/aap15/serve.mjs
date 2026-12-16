// The review page for abbreviations: npm run abbreviations, then open the address it prints.
// Runs on this computer only (127.0.0.1). Each verdict is saved at once in data/aap15/review.json.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
// REVIEW_FILE: another file to write to, for trying the page out.
const reviewFile = process.env.REVIEW_FILE ?? path.join(root, 'data/aap15/review.json');
const PORT = Number(process.env.PORT ?? 8771);
const VERDICTS = ['yes', 'no', 'unsure'];
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const foundFile = path.join(here, 'out/found.json');
if (!fs.existsSync(foundFile)) {
  console.error('First run: node tools/aap15/select.mjs');
  process.exit(1);
}
const found = read(foundFile);
// Our drawings, when the comparison of the symbols has made them; the page works without.
const drawingsFile = path.join(root, 'tools/app6_compare/out/data.json');
const drawings = new Map(
  (fs.existsSync(drawingsFile) ? read(drawingsFile) : []).map((d) => [d.key, { viewBox: d.viewBox, svg: d.svg }]),
);
const SHOWN = 4;
const items = read(path.join(root, 'data/aap15/abbreviations.json')).entries.map((e) => {
  // The same name can be in several symbol sets; those with a drawing first.
  const all = (found[e.key] ?? []).map((f) => ({ ...f, drawing: drawings.get(f.key) }));
  all.sort((a, b) => Number(!!b.drawing) - Number(!!a.drawing));
  return { ...e, total: all.length, found: all.slice(0, SHOWN) };
});
const keys = new Set(items.map((i) => i.key));

const verdicts = () => (fs.existsSync(reviewFile) ? read(reviewFile).verdicts : {});
function save(key, verdict) {
  const all = verdicts();
  if (verdict === null) delete all[key];
  else all[key] = verdict;
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
  // Written aside first, so that a crash never leaves half a file.
  fs.writeFileSync(`${reviewFile}.tmp`, JSON.stringify({ verdicts: sorted }, null, 1) + '\n');
  fs.renameSync(`${reviewFile}.tmp`, reviewFile);
}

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
        if (!keys.has(key) || !(verdict === null || VERDICTS.includes(verdict))) throw new Error('unknown value');
        save(key, verdict);
        send(200, 'application/json', '{}');
      } catch (e) {
        send(400, 'text/plain', String(e));
      }
    });
    return;
  }
  if (url === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(here, 'review.html')));
  if (url === '/data.json') return send(200, 'application/json', JSON.stringify({ items, verdicts: verdicts() }));
  send(404, 'text/plain', 'Not found');
});
server.listen(PORT, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${PORT} (Ctrl+C stops it)`));
