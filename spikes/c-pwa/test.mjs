// Spike (c) test: offline operation and installability, in Microsoft Edge (playwright-core).
// Runs the same checks against two ways of serving the build:
//   1. `vite preview` (stands in for the static HTTPS host)
//   2. launcher/start.ps1 (the zip fallback, PowerShell only)
// Prints one PASS/FAIL line per check and writes details to out/results.json.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const build = (version) => execSync('npx vite build', { cwd: here, env: { ...process.env, APP_VERSION: version }, stdio: 'pipe' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForUrl(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await wait(200);
  }
  throw new Error(`server at ${url} did not start`);
}

function startServer(kind, port) {
  const proc = kind === 'vite'
    ? spawn(process.execPath, [path.join(here, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort'], { cwd: here, stdio: 'ignore' })
    : spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'launcher/start.ps1'), '-Port', String(port), '-Root', path.join(here, 'dist'), '-NoBrowser'], { stdio: 'ignore' });
  return proc;
}

// Stop only the server process this test started, with its child processes. (The launcher's
// HttpListener runs in Windows' HTTP service, so the port's owner shows as System: never kill by port.)
function stopServer(proc) {
  if (proc.exitCode !== null) return;
  try { execSync(`taskkill /T /F /PID ${proc.pid}`, { stdio: 'ignore' }); } catch { proc.kill(); }
}

async function suite(kind, port) {
  const base = `http://localhost:${port}/`;
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ kind, name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} [${kind}] ${name}${detail ? ' — ' + detail : ''}`); };
  const info = (name, detail) => { results.push({ kind, name, info: true, detail }); console.log(`INFO [${kind}] ${name} — ${detail}`); };

  build('1');
  const server = startServer(kind, port);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-c-'));
  let ctx;
  try {
    await waitForUrl(base);
    ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true });
    const page = ctx.pages()[0] ?? await ctx.newPage();

    // 1. First visit: service worker installs and precaches.
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 });
    await page.reload();
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    check('service worker controls the page after first visit', controlled);

    // 2. Installability as Chromium judges it (same check that enables the install button).
    const cdp = await ctx.newCDPSession(page);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    check('installable (no Chromium installability errors)', installabilityErrors.length === 0,
      installabilityErrors.map((e) => e.errorId).join(', '));
    const persist = await page.evaluate(() => window.__persist);
    check('persistent storage request answered', persist !== undefined, `persist() = ${persist}`);

    // 3. Network off: reload and check that everything still works.
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#symbol svg', { timeout: 10000 });
    const offline = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        // navigator.onLine stays true under Chromium's offline emulation, so prove the
        // network is really cut by fetching a URL that is not in the precache.
        networkBlocked: await fetch(`./not-cached-${Date.now()}.txt`, { cache: 'no-store' }).then(() => false, () => true),
        navigatorOnLine: navigator.onLine,
        version: document.getElementById('version').textContent,
        symbol: !!document.querySelector('#symbol svg path'),
        roboto: document.fonts.check('16px Roboto') && [...document.fonts].some((f) => f.family.includes('Roboto') && f.status === 'loaded'),
      };
    });
    await page.waitForFunction(() => /visits: \d+/.test(document.getElementById('saved').textContent), null, { timeout: 5000 });
    const saved = await page.textContent('#saved');
    check('network really blocked (uncached fetch fails)', offline.networkBlocked);
    check('offline reload: app shell loads', offline.version === '1');
    info('navigator.onLine while offline', String(offline.navigatorOnLine));
    check('offline: milsymbol renders a symbol', offline.symbol);
    check('offline: bundled Roboto font loaded', offline.roboto);
    check('offline: IndexedDB read/write works', /visits: [2-9]/.test(saved), saved);

    // 4. Offline deep link (an app route that is not a file).
    const deep = await ctx.newPage();
    await deep.goto(base + 'projects/demo/sketch/1').catch(() => {});
    const deepOk = await deep.waitForSelector('#symbol svg', { timeout: 5000 }).then(() => true, () => false);
    info('offline deep link with a nested path (/projects/demo/...)', deepOk ? 'works'
      : 'does not load: the relative asset paths break under a nested URL. Design: use hash routes');
    const hash = await ctx.newPage();
    await hash.goto(base + '#/projects/demo/sketch/1');
    const hashOk = await hash.waitForSelector('#symbol svg', { timeout: 5000 }).then(() => true, () => false);
    check('offline hash-route deep link loads the app', hashOk);
    await deep.close();
    await hash.close();

    // 5. Update flow: publish v2, go online, the app must offer (not force) the update.
    await ctx.setOffline(false);
    build('2');
    await page.reload();
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    const offered = await page.waitForFunction(() => window.__needRefresh === true, null, { timeout: 15000 }).then(() => true, () => false);
    const stillV1 = (await page.textContent('#version')) === '1';
    check('update: new version detected and offered, old version keeps running', offered && stillV1);
    if (offered) {
      await Promise.all([page.waitForEvent('load', { timeout: 15000 }), page.click('#reload')]);
      await page.waitForSelector('#version');
      check('update: after "Reload" the new version runs', (await page.textContent('#version')) === '2');
    }

    // 6. Server gone (user closed the launcher window, or the host is down): app still opens.
    stopServer(server);
    await wait(500);
    const serverGone = await fetch(base).then(() => false, () => true);
    await page.reload();
    const opens = await page.waitForSelector('#symbol svg', { timeout: 10000 }).then(() => true, () => false);
    check('server stopped: app still opens from the cache', serverGone && opens, serverGone ? '' : 'server still answering');
  } catch (e) {
    check('suite ran without errors', false, String(e).split('\n')[0]);
  } finally {
    await ctx?.close();
    stopServer(server);
    fs.rmSync(profile, { recursive: true, force: true });
  }
  return results;
}

const all = [...await suite('vite', 4173), ...await suite('launcher', 8765)];
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(path.join(here, 'out/results.json'), JSON.stringify(all, null, 1));
const checks = all.filter((r) => !r.info);
const failed = checks.filter((r) => !r.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
