// Checks a deployed Endstate (docs/DEPLOYMENT.md). It only reads: it sends GET requests to the
// address given and changes nothing anywhere.
//
//   npm run check:deploy -- <hostname> [--old <workers.dev hostname>]
//   npm run check:deploy -- localhost:4173 --http     (the local `npm run preview`, to test this script)
//
// Prints one PASS/FAIL line per check and exits with 1 when any check fails.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const host = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--old');
if (!host) {
  console.log('Usage: npm run check:deploy -- <hostname> [--old <workers.dev hostname>] [--http]');
  process.exit(2);
}
const http = flag('--http');
const origin = `${http ? 'http' : 'https'}://${host.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;

/** The headers the host should send, read from the same file the build ships. */
function expected() {
  const rules = {};
  let current;
  for (const line of fs.readFileSync(path.join(repo, 'public/_headers'), 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) rules[(current = line.trim())] = {};
    else {
      const at = line.indexOf(':');
      rules[current][line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
    }
  }
  return rules;
}
const rules = expected();

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};
const get = (url) => fetch(url, { redirect: 'follow', cache: 'no-store' });

let home;
try {
  home = await get(`${origin}/`);
} catch (e) {
  check(`${origin}/ answers`, false, String(e.cause?.code ?? e.message));
  process.exit(1);
}
check(`${origin}/ answers with 200`, home.status === 200, String(home.status));
if (!http) check('it is served over HTTPS', new URL(home.url).protocol === 'https:', home.url);
const html = await home.text();

// One Cache-Control value on each file that must always be asked for again: a second value (from a
// rule under /* or from the host's default) would be joined to it with a comma.
for (const p of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) {
  const r = await get(origin + p);
  const value = r.headers.get('cache-control');
  const moved = r.redirected ? `, redirected to ${new URL(r.url).pathname}` : '';
  check(
    `${p}: exactly one Cache-Control, "no-cache"`,
    r.status === 200 && value === 'no-cache',
    `${r.status}, ${value}${moved}`,
  );
}

const asset = html.match(/src="\.?\/?(assets\/[^"]+\.js)"/)?.[1];
if (!asset) check('index.html names a script under /assets/', false);
else {
  const r = await get(`${origin}/${asset}`);
  const want = rules['/assets/*']['cache-control'];
  check(
    `/${asset}: immutable for a year`,
    r.status === 200 && r.headers.get('cache-control') === want,
    `${r.status}, ${r.headers.get('cache-control')}`,
  );
}

// Security headers on the page itself, exactly as in public/_headers.
const all = rules['/*'];
check(
  'Content-Security-Policy as in public/_headers',
  home.headers.get('content-security-policy') === all['content-security-policy'],
  home.headers.get('content-security-policy') ?? 'missing',
);
check(
  'X-Content-Type-Options: nosniff',
  home.headers.get('x-content-type-options') === 'nosniff',
  home.headers.get('x-content-type-options') ?? 'missing',
);
check(
  'Strict-Transport-Security, without includeSubDomains or preload',
  home.headers.get('strict-transport-security') === all['strict-transport-security'],
  home.headers.get('strict-transport-security') ?? 'missing',
);
check(
  'Referrer-Policy: no-referrer',
  home.headers.get('referrer-policy') === 'no-referrer',
  home.headers.get('referrer-policy') ?? 'missing',
);
if (all['x-robots-tag']) {
  check(
    'X-Robots-Tag: not findable in search',
    home.headers.get('x-robots-tag') === all['x-robots-tag'],
    home.headers.get('x-robots-tag') ?? 'missing',
  );
  const robots = await get(`${origin}/robots.txt`);
  check('/robots.txt disallows everything', robots.ok && /Disallow:\s*\/\s*$/m.test(await robots.text()));
}

// The manifest and every icon in it.
const manifestResponse = await get(`${origin}/manifest.webmanifest`);
let manifest;
try {
  manifest = await manifestResponse.json();
} catch {
  manifest = undefined;
}
check('the manifest is served and readable', manifestResponse.ok && !!manifest);
if (manifest) {
  const base = `${origin}/manifest.webmanifest`;
  check(
    'the manifest id, start_url and scope are the root',
    ['id', 'start_url', 'scope'].every((k) => new URL(manifest[k], base).pathname === '/'),
  );
  for (const icon of manifest.icons ?? []) {
    const r = await get(new URL(icon.src, base).href);
    check(
      `icon ${icon.src} is served`,
      r.status === 200 && (r.headers.get('content-type') ?? '').startsWith('image/'),
      String(r.status),
    );
  }
}

// The temporary workers.dev address must be gone once the custom domain works (one hostname only).
const old = option('--old');
if (old) {
  const status = await get(`https://${old.replace(/^https?:\/\//, '')}/`).then(
    (r) => r.status,
    () => 0,
  );
  check(
    `${old} no longer serves the app`,
    status === 0 || status >= 400,
    status ? String(status) : 'no answer',
  );
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
