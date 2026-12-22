// End-to-end: offline operation, install, deep links, About and the update prompt. Adapted from
// spikes/c-pwa/test.mjs. The browser (stage 9.2, decision 74), with BROWSER=:
//   msedge  (default) the installed Microsoft Edge
//   chrome  the installed Google Chrome          (npm run e2e:chrome)
//   firefox Playwright's Firefox, downloaded once (npm run e2e:firefox; a test tool, never shipped)
// Checks a browser cannot do are skipped by name, with the reason, and listed at the end.
// Runs every check against both ways of serving the build:
//   vite    = `vite preview`, standing in for the static HTTPS host
//   launcher = launcher/start.ps1 on the fixed port 8765, the zip fallback
// Prints one PASS/FAIL line per check; details go to out/e2e-pwa.json (git-ignored).
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { inflateSync } from 'node:zlib';
import { chromium, firefox } from 'playwright-core';

// npm scripts pass --browser=<name>: Windows' cmd cannot set a variable in front of a command.
const BROWSER = process.argv.find((a) => a.startsWith('--browser='))?.slice(10) ?? process.env.BROWSER ?? 'msedge';
if (!['msedge', 'chrome', 'firefox'].includes(BROWSER)) throw new Error(`BROWSER=${BROWSER}?`);
const FIREFOX = BROWSER === 'firefox';
const engine = FIREFOX ? firefox : chromium;
const launchOptions = FIREFOX ? { headless: true } : { channel: BROWSER, headless: true };

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V1 = '0.0.0-e2e.1';
const V2 = '0.0.0-e2e.2';
const build = (version) =>
  execSync('npx vite build', { cwd: repo, env: { ...process.env, APP_VERSION: version }, stdio: 'pipe' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForUrl(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await wait(200);
  }
  throw new Error(`server at ${url} did not start`);
}

function startServer(kind, port) {
  return kind === 'vite'
    ? spawn(
        process.execPath,
        [path.join(repo, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort'],
        { cwd: repo, stdio: 'ignore' },
      )
    : spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          path.join(repo, 'launcher/start.ps1'),
          '-Port',
          String(port),
          '-Root',
          path.join(repo, 'dist'),
          '-NoBrowser',
        ],
        { stdio: 'ignore' },
      );
}

// Stop only the server this test started, with its children. Never kill by port: the launcher's
// HttpListener runs inside Windows' HTTP service, so the port's owner shows as System.
function stopServer(proc) {
  if (proc.exitCode !== null) return;
  try {
    execSync(`taskkill /T /F /PID ${proc.pid}`, { stdio: 'ignore' });
  } catch {
    proc.kill();
  }
}

/**
 * Watches a browser context for the whole run (stage 7.6): every request must go to the app's own
 * address, and nothing may break the Content-Security-Policy that `vite preview` sends from
 * public/_headers. A violation is fixed in the code, never by loosening the policy.
 */
function guard(context, origin, seen) {
  context.on('request', (request) => {
    const url = request.url();
    // data: and blob: stay in the page; edge:// is the browser's own (its downloads panel after an export).
    if (!/^(https?|wss?):/.test(url)) return;
    if (new URL(url).origin !== origin) seen.foreign.push(url);
  });
  context.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP violation: ${e.effectiveDirective} ${e.blockedURI} at ${e.sourceFile}:${e.lineNumber}`),
    ),
  );
  const listen = (page) =>
    page.on('console', (m) => {
      if (m.type() === 'error' && /CSP violation|Content Security Policy/.test(m.text())) seen.csp.push(m.text());
    });
  context.pages().forEach(listen);
  context.on('page', listen);
  return context;
}

const appVersion = (page) =>
  page.getAttribute('.app', 'data-app-version', { timeout: 10000 }).catch(() => null);

/** Back to the start screen through the workspace's Project menu. */
async function backToProjects(page) {
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByRole('menuitem', { name: 'Back to projects' }).click();
  await page.waitForSelector('[data-testid="project-list"]', { timeout: 8000 });
}

/** Height in mm of a sheet block on screen, from its pixel height and the sheet's px-per-mm. */
const blockHeightMm = (page, id) =>
  page.evaluate((blockId) => {
    const sheet = document.querySelector('[data-testid="paper"]');
    const block = document.querySelector(`[data-block-id="${blockId}"]`);
    const pxPerMm = sheet.getBoundingClientRect().width / Number(sheet.dataset.widthMm);
    return block.getBoundingClientRect().height / pxPerMm;
  }, id);

/** A sketch frame's place and size in mm, from the sheet's px-per-mm and the sketch area. */
const frameMm = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="paper"]');
    const area = document.querySelector('[data-testid="sketch-area"]').getBoundingClientRect();
    const f = document.querySelector('[data-frame-id]');
    const r = f.getBoundingClientRect();
    const k = sheet.getBoundingClientRect().width / Number(sheet.dataset.widthMm);
    return {
      x: (r.left - area.left) / k,
      y: (r.top - area.top) / k,
      w: r.width / k,
      h: r.height / k,
      clipped: f.dataset.clipped === 'true',
    };
  });
const near = (a, b, tol = 0.6) => Math.abs(a - b) < tol;

/**
 * The fonts a PDF's text is set in (stage 8.2): the font each Tf operator in the page content selects,
 * by its BaseFont. jsPDF also lists the 14 standard fonts, unused; only what the text uses counts.
 */
function pdfTextFonts(pdf) {
  const s = pdf.toString('latin1');
  const baseOf = new Map();
  for (const obj of s.split('endobj')) {
    const n = /(\d+) 0 obj/.exec(obj)?.[1];
    const base = /\/BaseFont \/([\w+-]+)/.exec(obj)?.[1];
    if (n && base && /\/Type \/Font/.test(obj)) baseOf.set(n, base);
  }
  const nameToObj = new Map();
  for (const dict of s.matchAll(/\/Font\s*<<([^>]*)>>/g)) {
    for (const m of dict[1].matchAll(/\/(F\d+) (\d+) 0 R/g)) nameToObj.set(m[1], m[2]);
  }
  const used = new Set();
  for (const m of s.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const tf of content.matchAll(/\/(F\d+) [\d.]+ Tf/g)) used.add(baseOf.get(nameToObj.get(tf[1])) ?? tf[1]);
  }
  return [...used];
}

/**
 * The text on each page of a PDF made by jsPDF (stage 8.4), one string per text object (BT … ET),
 * decoded through the fonts' ToUnicode maps (jsPDF writes 2-byte glyph codes, Identity-H).
 */
function pdfPageTexts(pdf) {
  const s = pdf.toString('latin1');
  const objects = new Map();
  for (const m of s.matchAll(/(\d+) 0 obj([\s\S]*?)endobj/g)) objects.set(m[1], m[2]);
  const streamOf = (body) => {
    const m = /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(body);
    if (!m) return '';
    const raw = Buffer.from(m[1], 'latin1');
    return /\/FlateDecode/.test(body) ? inflateSync(raw).toString('latin1') : raw.toString('latin1');
  };
  const cmaps = new Map();
  const cmapOf = (fontObj) => {
    if (cmaps.has(fontObj)) return cmaps.get(fontObj);
    const ref = /\/ToUnicode (\d+) 0 R/.exec(objects.get(fontObj) ?? '')?.[1];
    const map = new Map();
    const text = ref ? streamOf(objects.get(ref)) : '';
    const hex = (h) => String.fromCodePoint(...(h.match(/.{4}/g) ?? []).map((c) => parseInt(c, 16)));
    for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(m[1], 16), hex(m[2]));
    }
    for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const [a, b, first] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
        for (let c = a; c <= b; c++) map.set(c, String.fromCodePoint(first + c - a));
      }
    }
    cmaps.set(fontObj, map);
    return map;
  };
  const fontsOf = (pageBody) => {
    const res = /\/Resources (\d+) 0 R/.exec(pageBody)?.[1];
    const dict = res ? objects.get(res) : pageBody;
    const fonts = new Map();
    const fontDict = /\/Font\s*<<([^>]*)>>/.exec(dict ?? '')?.[1] ?? '';
    for (const m of fontDict.matchAll(/\/(F\d+) (\d+) 0 R/g)) fonts.set(m[1], m[2]);
    return fonts;
  };
  const kids = /\/Type \/Pages[\s\S]*?\/Kids \[([^\]]*)\]/.exec(s)?.[1] ?? '';
  return [...kids.matchAll(/(\d+) 0 R/g)].map(([, n]) => {
    const body = objects.get(n) ?? '';
    const fonts = fontsOf(body);
    const contents = [...(/\/Contents (\d+) 0 R/.exec(body) ?? [])].slice(1).map((c) => streamOf(objects.get(c))).join('\n');
    const texts = [];
    for (const bt of contents.matchAll(/BT([\s\S]*?)ET/g)) {
      let map = new Map();
      let out = '';
      for (const tok of bt[1].matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9a-fA-F]*)>/g)) {
        if (tok[1]) map = cmapOf(fonts.get(tok[1]));
        else for (const code of tok[2].match(/.{4}/g) ?? []) out += map.get(parseInt(code, 16)) ?? '';
      }
      if (out) texts.push(out);
    }
    return texts;
  });
}

/** Width, height and dpi of a PNG file, from its IHDR and pHYs chunks (stage 8.3). */
function pngFacts(png) {
  const facts = { w: png.readUInt32BE(16), h: png.readUInt32BE(20), dpi: undefined };
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'pHYs' && png[at + 16] === 1) {
      facts.dpi = Math.round((png.readUInt32BE(at + 8) * 25.4) / 1000);
    }
    at += 12 + length;
  }
  return facts;
}

/** Width, height and dpi of a JPEG file, from its JFIF density and its frame header (stage 8.3). */
function jpegFacts(jpeg) {
  const facts = { w: 0, h: 0, dpi: undefined };
  if (jpeg.toString('latin1', 6, 11) === 'JFIF\0' && jpeg[13] === 1) facts.dpi = jpeg.readUInt16BE(14);
  for (let at = 2; at + 4 < jpeg.length; ) {
    const marker = jpeg[at + 1];
    const length = jpeg.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      facts.h = jpeg.readUInt16BE(at + 5);
      facts.w = jpeg.readUInt16BE(at + 7);
      break;
    }
    at += 2 + length;
  }
  return facts;
}

/** The project file exported by the first server's run, imported by the second (decision 11). */
let carried;
/** A project file with a unit attached to an arrow (stage 9.6), for the import in a fresh browser. */
let attachFile;


async function suite(kind, port) {
  const base = `http://localhost:${port}/`;
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ kind, name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} [${kind}] ${name}${detail ? ' (' + detail + ')' : ''}`);
  };
  /** A check this browser cannot do: not run, but listed with the reason. */
  const skip = (name, why) => {
    results.push({ kind, name, ok: true, skipped: why });
    console.log(`SKIP [${kind}] ${name} (${why})`);
  };

  build(V1);
  const origin = new URL(base).origin;
  const seen = { foreign: [], csp: [] };
  const server = startServer(kind, port);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'endstate-e2e-'));
  let ctx;
  try {
    await waitForUrl(base);
    ctx = guard(await engine.launchPersistentContext(profile, launchOptions), origin, seen);
    const page = ctx.pages()[0] ?? (await ctx.newPage());

    // First visit: the service worker installs and precaches; after a reload it controls the page.
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), null, {
      timeout: 15000,
    });
    await page.reload();
    check(
      'service worker controls the page after the first visit',
      await page.evaluate(() => !!navigator.serviceWorker.controller),
    );

    if (FIREFOX) {
      skip('installable (no Chromium installability errors)', 'Firefox has no PWA install on desktop');
    } else {
      const cdp = await ctx.newCDPSession(page);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      check(
        'installable (no Chromium installability errors)',
        installabilityErrors.length === 0,
        installabilityErrors.map((e) => e.errorId).join(', '),
      );
    }

    // The name and the icons (decision 38).
    const branding = await page.evaluate(async () => {
      const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
      const files = [
        ...manifest.icons.map((i) => i.src),
        ...[...document.querySelectorAll('link[rel*="icon"]')].map((l) => l.getAttribute('href')),
      ];
      const found = await Promise.all(
        files.map(async (f) => {
          const r = await fetch(f);
          return r.ok && (r.headers.get('content-type') ?? '').startsWith('image/');
        }),
      );
      return {
        title: document.title,
        header: document.querySelector('.topbar__brand img')?.alt,
        names: [manifest.name, manifest.short_name],
        theme: manifest.theme_color,
        icons: files.length === 7 && found.every(Boolean),
      };
    });
    check(
      'the name is Endstate in the window title, the header and the manifest',
      [branding.title, branding.header, ...branding.names].every((n) => n === 'Endstate') &&
        branding.theme === '#1B2329',
      JSON.stringify(branding),
    );
    check('the favicons and app icons are all served', branding.icons);

    // Network off.
    await ctx.setOffline(true);
    await page.reload();
    const offline = await page.evaluate(async () => {
      await document.fonts.ready;
      const icon = document.querySelector('.topbar__brand img');
      return {
        // navigator.onLine is unreliable (spike c finding 2): prove the network is cut instead.
        networkBlocked: await fetch(`./not-cached-${Date.now()}.txt`, { cache: 'no-store' }).then(
          () => false,
          () => true,
        ),
        title: document.querySelector('.page-title')?.textContent ?? '',
        brandFonts: ['Inter', 'Space Grotesk'].every((name) =>
          [...document.fonts].some((f) => f.family.includes(name) && f.status === 'loaded'),
        ),
        favicon: await fetch('./favicon.ico').then(
          (r) => r.ok,
          () => false,
        ),
        logo: (document.querySelector('.topbar__brand img')?.naturalWidth ?? 0) > 0,
        tagline: document.querySelector('.topbar__tagline')?.textContent,
        line: document.querySelector('.footer__line')?.textContent,
        icon: !!icon && icon.complete && icon.naturalWidth > 0,
      };
    });
    check('network really blocked (an uncached fetch fails)', offline.networkBlocked);
    check('offline: the app loads (start screen shown)', offline.title === 'Projects', offline.title);
    check('offline: the bundled Inter and Space Grotesk fonts are loaded', offline.brandFonts);
    check('offline: the logo and the favicon load', offline.logo && offline.favicon);
    check('offline: the app icon loads', offline.icon);
    check(
      'the header shows the tagline and the footer bar the APP-6(E) line',
      offline.tagline === 'From mission to end state.' &&
        offline.line === 'Operational sketching with APP-6(E) symbology',
      JSON.stringify([offline.tagline, offline.line]),
    );

    // About: NATO acknowledgement (decision 9) and the version.
    await page.getByRole('button', { name: 'About' }).click();
    const ack = await page.getByTestId('nato-acknowledgement').textContent();
    const aboutText = await page.locator('dialog[open]').textContent();
    check(
      'About shows the NATO acknowledgement and the version',
      /APP-6\(E\) Version 1/.test(ack ?? '') &&
        /acknowledgement to NATO/.test(ack ?? '') &&
        aboutText.includes(V1),
    );
    const commit = execSync('git rev-parse --short=7 HEAD', { cwd: repo }).toString().trim();
    check('About shows the build\'s commit hash next to the version (stage 7.6)', aboutText.includes(`(build ${commit})`), commit);
    const limits = page.getByTestId('about-limits');
    const countLine = page.getByTestId('drawing-counts');
    await countLine.waitFor({ state: 'attached', timeout: 5000 });
    const closedAtFirst = !(await countLine.isVisible());
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/about-${kind}-closed.png`) });
    await limits.locator('summary').focus();
    await page.keyboard.press('Enter');
    const opened = await countLine.isVisible();
    if (process.env.E2E_SHOTS) {
      await limits.locator('summary').evaluate((el) => el.scrollIntoView());
      await page.screenshot({ path: path.join(repo, `out/about-${kind}-open.png`) });
    }
    const numbers = async (id) => (await page.getByTestId(id).textContent()).match(/\d+/g).map(Number);
    const [symbolCounts, graphicCounts] = [await numbers('drawing-counts'), await numbers('graphic-counts')];
    const codeListData = JSON.parse(fs.readFileSync(path.join(repo, 'data/app6e-v1/codelist.json'), 'utf8'));
    const approved = codeListData.symbolSets
      .find((s) => s.code === '25')
      .entities.filter((e) => /line|area/.test(e.geometry?.kind) && e.render.checked).length;
    check(
      'offline, "Known limits" in About is closed at first, opens with the keyboard, and has the live counts',
      closedAtFirst &&
        opened &&
        symbolCounts[0] > 200 &&
        symbolCounts[1] === 842 &&
        graphicCounts[0] === approved &&
        graphicCounts[1] === 302,
      JSON.stringify({ closedAtFirst, opened, symbolCounts, graphicCounts, approved }),
    );
    await page.keyboard.press('Space');
    check('"Known limits" closes with the keyboard', !(await countLine.isVisible()));
    await page.getByRole('button', { name: 'Licences' }).click();
    const licences = await page.evaluate(() =>
      Promise.all(
        [...document.querySelectorAll('[data-testid="licences"] a')].map(async (a) => {
          const r = await fetch(a.href);
          return r.ok && (r.headers.get('content-type') ?? '').startsWith('text/plain');
        }),
      ),
    );
    check('offline: all 27 licence texts open', licences.length === 27 && licences.every(Boolean));
    await page.keyboard.press('Escape');
    check('About closes with Esc', !(await page.locator('dialog[open]').count()));

    // Projects (stages 2.2, 2.3), still offline: create through the dialog, check the page shape,
    // rename, undo/redo, persist, list, delete.
    const created = [];
    const sizes = [];
    for (const c of [
      { title: 'A4 staand', paper: 'A4', orientation: 'Portrait', w: 210, h: 297, label: 'A4 portrait' },
      { title: 'A3 liggend', paper: 'A3', orientation: 'Landscape', w: 420, h: 297, label: 'A3 landscape' },
      {
        title: 'Groot',
        paper: 'custom',
        custom: ['1500', '600'],
        w: 1500,
        h: 600,
        label: '1500 × 600 mm',
        blank: true,
      },
    ]) {
      await page.getByRole('button', { name: 'New project' }).click();
      const dlg = page.locator('dialog[open]');
      await dlg.getByLabel('Title').fill(c.title);
      if (c.blank) await dlg.getByText('Blank canvas', { exact: true }).click();
      await dlg.getByLabel('Paper').selectOption(c.paper);
      if (c.custom) {
        // An out-of-range side is refused with a message before the valid size is accepted.
        await dlg.getByLabel('Width').fill('6000');
        await dlg.getByRole('button', { name: 'Create' }).click();
        const refusedMsg = (await dlg.getByRole('alert').first().textContent()) ?? '';
        check(
          'custom size above 5080 mm is refused with a clear message',
          /between 10 and 5080 mm/.test(refusedMsg),
          refusedMsg,
        );
        await dlg.getByLabel('Width').fill(c.custom[0]);
        await dlg.getByLabel('Height').fill(c.custom[1]);
      } else {
        await dlg.getByLabel(c.orientation, { exact: true }).check();
      }
      await dlg.getByRole('button', { name: 'Create' }).click();
      await page.waitForSelector('.project-page', { timeout: 8000 });
      const shape = await page.evaluate(() => {
        const sheet = document.querySelector('.project-page [data-testid="paper"]');
        const r = sheet?.getBoundingClientRect();
        // Sheet text in mm on paper (owner, 2026-12-19: it grows with the page).
        const k = (r?.width ?? 1) / Number(sheet?.dataset.widthMm ?? 1);
        const mm = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) / k : 0);
        const strip = document.querySelector('.sheet-label--left-vertical');
        return {
          textMm: mm(sheet),
          labelMm: mm(document.querySelector('.sheet-label--top, .sheet-label--inline')),
          stripMm: strip ? strip.getBoundingClientRect().width / k : 0,
          text: document.querySelector('[data-testid="paper-info"]')?.textContent ?? '',
          blocks: document.querySelectorAll('.project-page [data-block-id]').length,
          w: r?.width ?? 0,
          h: r?.height ?? 1,
        };
      });
      const ratioOk = Math.abs(shape.w / shape.h - c.w / c.h) < 0.01;
      check(
        `new project ${c.label}: title, paper, page aspect ratio and sheet blocks match`,
        shape.text.includes(c.label) &&
          (await page.getByLabel('Title').inputValue()) === c.title &&
          ratioOk &&
          shape.blocks === (c.blank ? 0 : 10),
        `${Math.round(shape.w)}×${Math.round(shape.h)} px, ${shape.blocks} blocks`,
      );
      created.push(page.url());
      sizes.push(shape);
      await backToProjects(page);
    }
    {
      const [a4, a3] = sizes;
      const k = 297 / 210;
      const ratio = (x, y) => Math.abs(y / x - k) < 0.02;
      check(
        'sheet text grows with the paper: A3 text, labels and label strip are 1.41 times A4',
        Math.abs(a4.textMm - 3.5) < 0.05 &&
          Math.abs(a4.labelMm - 3) < 0.05 &&
          Math.abs(a4.stripMm - 6) < 0.1 &&
          ratio(a4.textMm, a3.textMm) &&
          ratio(a4.labelMm, a3.labelMm) &&
          ratio(a4.stripMm, a3.stripMm),
        JSON.stringify(sizes.slice(0, 2).map(({ textMm, labelMm, stripMm }) => ({ textMm, labelMm, stripMm }))),
      );
    }
    // The rest works on the first project.
    await page.goto(created[0]);
    await page.waitForSelector('.project-page', { timeout: 8000 });
    const projectUrl = page.url();
    // A long vertical label wraps onto lines instead of being cut off (decision 22).
    const vlabel = page.locator('.sheet-label--left-vertical', { hasText: 'Opgedragen' });
    const vlines = await vlabel.locator('.sheet-label__line').allTextContents();
    check(
      'a long vertical label wraps onto lines and is not flagged as clipped',
      vlines.join(' ') === 'Opgedragen deeltaken' && (await vlabel.getAttribute('data-overflow')) === null,
      vlines.join(' | '),
    );
    const titleInput = page.getByLabel('Title');
    await titleInput.fill('Oefening Noord');
    await titleInput.press('Enter');
    await titleInput.fill('Oefening Zuid');
    await titleInput.press('Enter');
    await page.getByRole('button', { name: 'Undo' }).click();
    const afterUndo = await titleInput.inputValue();
    await page.getByRole('button', { name: 'Redo' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    check('undo and redo step through title changes', afterUndo === 'Oefening Noord');

    // The sheet (stage 2.4): type in Opdracht, drag a divider, undo/redo, persist.
    const opdracht = page.getByTestId('text-opdracht');
    await opdracht.click();
    await page.keyboard.type('Beveilig brug X.');
    await page.locator('[data-block-id="tijdlijn"]').click(); // leaving the field commits the text
    const tijdlijnBefore = await blockHeightMm(page, 'tijdlijn');
    const handle = await page.locator('[data-divider="rows:1"]').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    // To the top of the page, not past it: Firefox does not deliver a release outside the page.
    await page.mouse.move(handle.x + handle.width / 2, 2, { steps: 8 });
    await page.mouse.up();
    const tijdlijnDragged = await blockHeightMm(page, 'tijdlijn');
    check(
      'a divider drag is clamped at the block minimum (Tijdlijn 8 mm)',
      Math.abs(tijdlijnDragged - 8) < 0.2 && tijdlijnBefore > 20,
      `${tijdlijnBefore.toFixed(1)} → ${tijdlijnDragged.toFixed(1)} mm`,
    );
    await page.getByRole('button', { name: 'Undo' }).click();
    const afterUndoDrag = await blockHeightMm(page, 'tijdlijn');
    await page.getByRole('button', { name: 'Undo' }).click();
    const textAfterUndo = await opdracht.inputValue();
    await page.getByRole('button', { name: 'Redo' }).click();
    await page.getByRole('button', { name: 'Redo' }).click();
    check(
      'undo/redo: the whole drag is one step, the text edit another',
      Math.abs(afterUndoDrag - tijdlijnBefore) < 0.2 &&
        textAfterUndo === '' &&
        (await opdracht.inputValue()) === 'Beveilig brug X.' &&
        Math.abs((await blockHeightMm(page, 'tijdlijn')) - 8) < 0.2,
    );
    // Rename a label for this project in Properties (the block is selected by clicking it).
    await page.locator('[data-block-id="tijdlijn"]').click();
    const labelField = page.getByTestId('properties').getByLabel('Label "Tijdlijn"');
    await labelField.fill('Tijdbalk');
    await labelField.press('Enter');
    check(
      'a block label can be renamed in Properties',
      ((await page.locator('[data-block-id="tijdlijn"] .sheet-label').textContent()) ?? '') === 'Tijdbalk',
    );
    // Panels collapse, and the choice is remembered (view state, not in the project).
    await page.getByRole('button', { name: 'Hide the Project panel' }).click();
    await page.waitForFunction(
      () => document.querySelector('[data-testid="save-status"]')?.textContent?.startsWith('Saved in this browser'),
      null,
      { timeout: 5000 },
    );
    await page.reload();
    await page.waitForSelector('.project-page', { timeout: 8000 });
    check(
      'offline: title, text, divider and label survive a reload; Undo history does not',
      (await page.getByLabel('Title').inputValue()) === 'Oefening Noord' &&
        (await page.getByTestId('text-opdracht').inputValue()) === 'Beveilig brug X.' &&
        Math.abs((await blockHeightMm(page, 'tijdlijn')) - 8) < 0.2 &&
        ((await page.locator('[data-block-id="tijdlijn"] .sheet-label').textContent()) ?? '') ===
          'Tijdbalk' &&
        (await page.getByRole('button', { name: 'Undo' }).isDisabled()),
    );
    check(
      'a collapsed panel stays collapsed after a reload',
      await page.getByRole('button', { name: 'Show the Project panel' }).isVisible(),
    );
    await page.getByRole('button', { name: 'Show the Project panel' }).click();

    // Frames, whole-page sketch and navigation (stage 2.5).
    await page.getByRole('button', { name: '+ New sketch' }).click();
    const added = await frameMm(page);
    check(
      '"+ New sketch" places a 100 × 70 mm frame in the sketch area',
      near(added.w, 100) && near(added.h, 70) && !added.clipped,
      `${added.w.toFixed(1)} × ${added.h.toFixed(1)} mm`,
    );
    const k = await page.evaluate(() => {
      const sheet = document.querySelector('[data-testid="paper"]');
      return sheet.getBoundingClientRect().width / Number(sheet.dataset.widthMm);
    });
    const frame = page.locator('[data-frame-id]').first();
    // Move: drag the frame body 20 mm right and 10 mm down.
    let box = await frame.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 20 * k, box.y + box.height / 2 + 10 * k, { steps: 6 });
    await page.mouse.up();
    const moved = await frameMm(page);
    // Resize: drag the south-east handle 30 mm left and 20 mm down.
    const se = await page.locator('[data-frame-id] [data-handle="se"]').boundingBox();
    await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
    await page.mouse.down();
    await page.mouse.move(se.x + se.width / 2 - 30 * k, se.y + se.height / 2 + 20 * k, { steps: 6 });
    await page.mouse.up();
    const resized = await frameMm(page);
    const propsW = Number(await page.getByTestId('properties').getByLabel('Width (mm)').inputValue());
    check(
      'a frame moves by dragging and resizes with a handle; Properties shows the new size',
      near(moved.x - added.x, 20) &&
        near(moved.y - added.y, 10) &&
        near(resized.w, 70) &&
        near(resized.h, 90) &&
        near(resized.x, moved.x) &&
        near(propsW, resized.w, 0.11),
      `moved ${(moved.x - added.x).toFixed(1)}, ${(moved.y - added.y).toFixed(1)}; ` +
        `${resized.w.toFixed(1)} × ${resized.h.toFixed(1)} mm`,
    );
    await page.getByRole('button', { name: 'Undo' }).click();
    const undoneResize = await frameMm(page);
    await page.getByRole('button', { name: 'Redo' }).click();
    check(
      'a resize drag is one undo step',
      near(undoneResize.w, 100) && near(undoneResize.h, 70) && near(undoneResize.x, moved.x),
    );
    // Typing a size in Properties resizes the frame too.
    const hField = page.getByTestId('properties').getByLabel('Height (mm)');
    await hField.fill('85');
    await hField.press('Enter');
    const typed = await frameMm(page);
    check(
      'a frame size typed in Properties resizes the frame',
      near(typed.h, 85),
      `${typed.h.toFixed(1)} mm`,
    );
    // Clipping: shrink the sketch area with the divider below it; the frame stays and is flagged.
    const dv = await page.locator('[data-divider="rows:2"]').boundingBox();
    await page.mouse.move(dv.x + dv.width / 2, dv.y + dv.height / 2);
    await page.mouse.down();
    // To the top of the page, not past it (Firefox does not deliver a release outside the page).
    await page.mouse.move(dv.x + dv.width / 2, 2, { steps: 8 });
    await page.mouse.up();
    const clipped = await frameMm(page);
    check(
      'a frame that no longer fits after a divider drag is clipped and flagged, not moved',
      clipped.clipped &&
        near(clipped.x, typed.x) &&
        near(clipped.y, typed.y) &&
        near(clipped.h, 85) &&
        (await page.getByTestId('sketch-list').getByText('clipped').count()) === 1,
    );
    await page.getByRole('button', { name: 'Undo' }).click();
    // Double-click edits the sketch in place (decision 24); Esc leaves it; Enter opens it full-size.
    await frame.dblclick();
    const inPlace = {
      editing: (await frame.getAttribute('data-editing')) === 'true',
      dimmed: (await page.getByTestId('sheet-dim').count()) === 1,
      handles: await frame.locator('.frame-handle').count(),
      sameUrl: page.url() === projectUrl,
      named: ((await page.getByTestId('editing-sketch').textContent()) ?? '').includes('Sketch 1'),
    };
    await page.keyboard.press('ArrowRight'); // must not move the frame while its sketch is edited
    const stayed = near((await frameMm(page)).x, typed.x);
    await page.keyboard.press('Escape');
    check(
      'double-click edits a frame in place (outlined, the rest dimmed, no frame handles); Esc leaves it',
      inPlace.editing &&
        inPlace.dimmed &&
        inPlace.handles === 0 &&
        inPlace.sameUrl &&
        inPlace.named &&
        stayed &&
        (await page.locator('[data-editing]').count()) === 0 &&
        (await page.getByTestId('sheet-dim').count()) === 0,
      JSON.stringify({ ...inPlace, stayed }),
    );
    await frame.press('Enter');
    await page.waitForSelector('[data-testid="paper"][data-sketch-id]', { timeout: 5000 });
    const sketchPaper = page.locator('[data-testid="paper"]');
    const sw = Number(await sketchPaper.getAttribute('data-width-mm'));
    const sh = Number(await sketchPaper.getAttribute('data-height-mm'));
    const ratio = await sketchPaper.evaluate(
      (el) => el.getBoundingClientRect().width / el.getBoundingClientRect().height,
    );
    check(
      'Enter on a frame opens the sketch full-size: its page is the frame size, with breadcrumb and Tools',
      near(sw, typed.w, 0.3) &&
        near(sh, 85, 0.01) &&
        Math.abs(ratio - sw / sh) < 0.01 &&
        ((await page.getByTestId('sketch-size').textContent()) ?? '').includes('× 85 mm') &&
        (await page.getByRole('navigation', { name: 'Breadcrumb' }).isVisible()) &&
        (await page.getByTestId('tools').isVisible()) &&
        (await page.locator('[data-block-id]').count()) === 0,
      `${sw} × ${sh} mm`,
    );
    await page.getByTestId('back-to-sheet').click();
    await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });
    check(
      'the breadcrumb leads back to the sheet, with the frame selected',
      page.url() === projectUrl && (await page.locator('.sheet-frame--selected').count()) === 1,
    );
    // Whole-page sketch (variant A): under the blocks, which turn semi-transparent.
    await page.getByRole('button', { name: '+ Whole-page sketch' }).click();
    const overSketch = await page.locator('.sheet-block--over-sketch').count();
    const paperBox = await page.getByTestId('paper').boundingBox();
    await page.mouse.dblclick(paperBox.x + 2 * k, paperBox.y + 2 * k); // in the margin
    const pageInPlace = (await page.getByTestId('page-sketch').getAttribute('data-editing')) === 'true';
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open full-size' }).click();
    await page.waitForSelector('[data-testid="paper"][data-sketch-id]', { timeout: 5000 });
    check(
      'a whole-page sketch lies under the (semi-transparent) blocks, is edited in place by a double-click, and opens at paper size',
      overSketch === 10 &&
        pageInPlace &&
        (await page.getByTestId('paper').getAttribute('data-width-mm')) === '210' &&
        (await page.getByTestId('paper').getAttribute('data-height-mm')) === '297',
    );
    await page.goBack();
    await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });
    await page.getByRole('button', { name: 'Remove whole-page sketch' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
    const keptPage = (await page.getByTestId('page-sketch').count()) === 1;
    await page.getByRole('button', { name: 'Remove whole-page sketch' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
    check(
      'removing the whole-page sketch asks first; then the blocks are opaque again',
      keptPage &&
        (await page.getByTestId('page-sketch').count()) === 0 &&
        (await page.locator('.sheet-block--over-sketch').count()) === 0,
    );
    // ---- Stage 3.1: sketch content is drawn in frames and full-size; wheel zoom and pan. ----
    // Written straight into the browser's database, so this check does not depend on the tools.
    await page.goto(created[0]);
    await page.waitForSelector('.project-page', { timeout: 8000 });
    await page.getByRole('button', { name: '+ New sketch' }).click();
    const contentFrame = page.locator('[data-frame-id]').last();
    const contentSketchId = await contentFrame.getAttribute('data-sketch-id');
    await page.waitForTimeout(1500); // the debounced save
    const wrote = await page.evaluate(async (sketchId) => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      const id = () => crypto.randomUUID();
      const base = { hidden: false, locked: false, kind: 'drawing' };
      const objects = [
        {
          id: id(),
          ...base,
          shape: 'rect',
          x: 5,
          y: 5,
          w: 30,
          h: 20,
          rotation: 0,
          stroke: { color: '#D00000', widthMm: 0.5, dash: 'dashed' },
          fill: { color: '#0070C040' },
        },
        {
          id: id(),
          ...base,
          shape: 'line',
          points: [
            { x: 40, y: 10 },
            { x: 90, y: 10 },
          ],
          stroke: { color: '#000000', widthMm: 0.7, dash: 'solid' },
          endArrow: 'filled',
        },
        {
          id: id(),
          ...base,
          shape: 'text',
          x: 5,
          y: 40,
          rotation: 0,
          text: 'Doel',
          color: '#000000',
          font: { family: 'Arimo', sizePt: 14, bold: true, italic: false, underline: false, align: 'left' },
        },
      ];
      return new Promise((ok, fail) => {
        const tx = db.transaction('sketches', 'readwrite');
        const store = tx.objectStore('sketches');
        const get = store.get(sketchId);
        get.onsuccess = () => {
          if (!get.result) return ok(false);
          store.put({ ...get.result, objects });
        };
        tx.oncomplete = () => ok(true);
        tx.onerror = () => fail(tx.error);
      });
    }, contentSketchId);
    await page.reload();
    await page.waitForSelector(`[data-frame-id] [data-object-id]`, { timeout: 8000 });
    const inFrame = page.locator(`[data-sketch-id="${contentSketchId}"][data-frame-id] [data-object-id]`);
    check(
      'a frame on the sheet shows its sketch’s drawing (rectangle, arrow, text)',
      wrote &&
        (await inFrame.count()) === 3 &&
        (await page.locator(`[data-frame-id] [data-shape="line"] polygon`).count()) === 1 &&
        ((await inFrame.locator('text').textContent()) ?? '').includes('Doel'),
    );
    await page.locator(`[data-sketch-id="${contentSketchId}"][data-frame-id]`).click();
    await page.getByRole('button', { name: 'Open full-size' }).click();
    await page.waitForSelector('[data-testid="paper"][data-sketch-id] [data-object-id]', { timeout: 5000 });
    const fullPaper = page.locator('[data-testid="paper"]');
    const rectMm = await fullPaper.evaluate((el) => {
      const k = el.getBoundingClientRect().width / Number(el.dataset.widthMm);
      return el.querySelector('[data-shape="rect"]').getBoundingClientRect().width / k;
    });
    check(
      'the same sketch full-size shows the same drawing at its size in mm',
      (await fullPaper.locator('[data-object-id]').count()) === 3 && Math.abs(rectMm - 30) < 0.6,
      `rect ${rectMm.toFixed(2)} mm wide (30 mm stored)`,
    );
    // ---- Stage 4.2: symbols are drawn from their stored codes (placing them: stage 4.3, below). ----
    await page.waitForTimeout(1500);
    await page.evaluate(async (sketchId) => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      const sidc = (symbolSet, entity, more = {}) => ({
        version: '14',
        context: '0',
        standardIdentity: '3',
        symbolSet,
        status: '0',
        hqTfDummy: '0',
        amplifier: '00',
        entity,
        sector1: '00',
        sector2: '00',
        commonSector1: '0',
        commonSector2: '0',
        ...more,
      });
      const symbol = (x, y, code, modifiers = {}, sizeMm = 10) => ({
        id: crypto.randomUUID(),
        hidden: false,
        locked: false,
        kind: 'symbol',
        sidc: code,
        x,
        y,
        sizeMm,
        modifiers,
      });
      const symbols = [
        symbol(20, 60, sidc('10', '121100')),
        symbol(50, 60, sidc('10', '121100', { amplifier: '16', standardIdentity: '6' }), { T: '<b>&1' }),
        symbol(55, 30, sidc('10', '165400')), // no checked drawing: the placeholder
        symbol(85, 30, sidc('10', '121100'), { AM: '100 M' }), // not allowed for a unit: marked
        symbol(85, 60, sidc('15', '110100')), // a rifle: the library's icon is twice the standard's size
        // A hostile checkpoint with every field of its template (stage 4.3b).
        symbol(
          50,
          95,
          sidc('25', '130300', { standardIdentity: '6' }),
          { H: 'WEAPONS', T: '7', T1: '2BDE', W: '080700ZMAY2026', W1: '120700ZMAY2026' },
          20,
        ),
        // Released in stage 9.4: a drawing of our own, a corrected modifier and a civilian in its own colour.
        symbol(120, 60, sidc('10', '140701')),
        symbol(145, 60, sidc('10', '121100', { sector1: '73' })),
        symbol(170, 60, sidc('11', '110100')),
        // A boundary: it loads the library for lines and areas.
        {
          id: crypto.randomUUID(),
          hidden: false,
          locked: false,
          kind: 'tacticalGraphic',
          sidc: sidc('25', '110100', { amplifier: '18' }),
          points: [
            { x: 10, y: 110 },
            { x: 90, y: 110 },
          ],
          modifiers: { T: '1', T1: '2' },
        },
        ...[
          // A planned enemy area with markup in its name, an obstacle of an enemy, a code without a
          // drawing, and a field that the template does not have.
          [sidc('25', '120200', { standardIdentity: '6', status: '1' }), [[10, 130], [50, 125], [60, 150], [15, 155]], { T: '<i>x</i>' }],
          [sidc('25', '290201', { standardIdentity: '6' }), [[70, 130], [120, 130]], {}],
          [sidc('25', '151100', { sector1: '51' }), [[70, 145], [100, 145], [100, 160], [70, 160]], {}],
          [sidc('25', '140300'), [[110, 150], [140, 150]], { T: 'ALFA', H: 'NO' }],
        ].map(([code, points, modifiers]) => ({
          id: crypto.randomUUID(),
          hidden: false,
          locked: false,
          kind: 'tacticalGraphic',
          sidc: code,
          points: points.map(([x, y]) => ({ x, y })),
          modifiers,
        })),
      ];
      await new Promise((ok, fail) => {
        const tx = db.transaction('sketches', 'readwrite');
        const store = tx.objectStore('sketches');
        const get = store.get(sketchId);
        get.onsuccess = () => store.put({ ...get.result, objects: [...get.result.objects, ...symbols] });
        tx.oncomplete = () => ok();
        tx.onerror = () => fail(tx.error);
      });
    }, contentSketchId);
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForSelector('[data-symbol-state="drawn"]', { timeout: 8000 });
    const symbolInfo = await fullPaper.evaluate((el) => {
      // The shape's own box on screen, without its stroke: Firefox counts the stroke in
      // getBoundingClientRect of SVG shapes, Chrome does not (stage 9.2).
      const shapeBox = (shape) => {
        const b = shape.getBBox();
        const m = shape.getScreenCTM();
        const [p, q] = [new DOMPoint(b.x, b.y), new DOMPoint(b.x + b.width, b.y + b.height)].map((pt) => pt.matrixTransform(m));
        const [left, right, top, bottom] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
        return { x: left, y: top, left, right, top, bottom, width: right - left, height: bottom - top };
      };
      const paper = el.getBoundingClientRect();
      const k = paper.width / Number(el.dataset.widthMm);
      const all = [...el.querySelectorAll('[data-shape="symbol"]')];
      const frame = shapeBox(all[0].querySelector('path'));
      const rifle = shapeBox(all[4].querySelector('g[transform^="scale"] path'));
      return {
        states: all.map((s) => s.dataset.symbolState).join(' '),
        marks: all.map((s) => s.querySelectorAll('[data-testid="symbol-invalid"]').length).join(' '),
        label: all[1].textContent,
        markup: all[1].querySelectorAll('b').length,
        placeholder: all[2].textContent,
        point: [...all[5].querySelectorAll('text')].map((t) => t.textContent).join('|'),
        // How wide the text inside the point is, against its box (80 of 100 units, so 16 mm).
        insideMm:
          [...all[5].querySelectorAll('text')].find((t) => t.textContent === '2BDE').getBoundingClientRect()
            .width / k,
        rifleMm: rifle.height / k,
        modifier: all[7].textContent,
        civilian: all[8].querySelector('path').getAttribute('fill'),
        wMm: frame.width / k,
        hMm: frame.height / k,
        xMm: (frame.x + frame.width / 2 - paper.x) / k,
        yMm: (frame.y + frame.height / 2 - paper.y) / k,
      };
    });
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/symbols-${kind}.png`) });
    check(
      'offline, stored symbols are drawn at their size and point in mm (a unit frame is 1.5 × 1 of 10 mm)',
      symbolInfo.states === 'drawn drawn placeholder drawn drawn drawn drawn drawn drawn' &&
        Math.abs(symbolInfo.wMm - 15) < 0.5 &&
        Math.abs(symbolInfo.hMm - 10) < 0.5 &&
        Math.abs(symbolInfo.xMm - 20) < 0.2 &&
        Math.abs(symbolInfo.yMm - 60) < 0.2,
      JSON.stringify(symbolInfo),
    );
    // Its size is read from the cached file: Firefox gives no body size for what the service worker serves.
    const library = await page
      .waitForFunction(
        () => performance.getEntriesByType('resource').find((r) => /C5Ren/.test(r.name) && r.responseEnd > 0)?.name,
        undefined,
        { timeout: 8000 },
      )
      .then(
        (h) => h.jsonValue().then((url) => page.evaluate(async (u) => (await (await fetch(u)).arrayBuffer()).byteLength, url)),
        () => 0,
      );
    check(
      'offline, a sketch with a line or area loads the library that draws them',
      library > 4_000_000,
      `${(library / 1e6).toFixed(1)} MB`,
    );
    await page.waitForFunction(
      () => document.querySelectorAll('[data-graphic-state="drawn"]').length === 4,
      undefined,
      { timeout: 8000 },
    );
    const graphicInfo = await fullPaper.evaluate((el) => {
      // The shape's own box on screen, without its stroke: Firefox counts the stroke in
      // getBoundingClientRect of SVG shapes, Chrome does not (stage 9.2).
      const shapeBox = (shape) => {
        const b = shape.getBBox();
        const m = shape.getScreenCTM();
        const [p, q] = [new DOMPoint(b.x, b.y), new DOMPoint(b.x + b.width, b.y + b.height)].map((pt) => pt.matrixTransform(m));
        const [left, right, top, bottom] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
        return { x: left, y: top, left, right, top, bottom, width: right - left, height: bottom - top };
      };
      const paper = el.getBoundingClientRect();
      const k = paper.width / Number(el.dataset.widthMm);
      const all = [...el.querySelectorAll('[data-shape="graphic"]')];
      const line = shapeBox(all[0].querySelector('path'));
      const text = all[0].querySelector('text').getBoundingClientRect();
      const inks = (g) => [...new Set([...g.querySelectorAll('path')].map((p) => p.getAttribute('stroke')))].join();
      return {
        states: all.map((g) => g.dataset.graphicState).join(' '),
        marks: all.map((g) => g.querySelectorAll('[data-testid="symbol-invalid"]').length).join(' '),
        // The line runs from 10 to 90 mm at 110 mm; its width is not part of the box.
        line: [line.left - paper.left, line.right - paper.left, line.top - paper.top].map((v) => v / k),
        names: [...all[0].querySelectorAll('text')].map((t) => t.textContent).join(),
        nameAbove: text.bottom < line.top + 1,
        area: all[1].textContent,
        markup: all[1].querySelectorAll('i').length,
        areaInk: inks(all[1]),
        areaDashed: !!all[1].querySelector('path[stroke-dasharray]'),
        obstacleInk: inks(all[2]),
        placeholder: all[3].textContent,
      };
    });
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/graphics-${kind}.png`) });
    check(
      'offline, a boundary is drawn from point to point in mm, with its names on both sides',
      graphicInfo.states === 'drawn drawn drawn placeholder drawn' &&
        Math.abs(graphicInfo.line[0] - 10) < 0.5 &&
        Math.abs(graphicInfo.line[1] - 90) < 0.5 &&
        Math.abs(graphicInfo.line[2] - 110) < 0.5 &&
        graphicInfo.names === '1,2' &&
        graphicInfo.nameAbove,
      JSON.stringify(graphicInfo),
    );
    check(
      'lines and areas: an enemy is red, planned is dashed, obstacles stay green, markup stays text',
      graphicInfo.areaInk === '#FF0000' &&
        graphicInfo.areaDashed &&
        graphicInfo.obstacleInk === '#00FF00' &&
        graphicInfo.area === 'NAI <I>X</I>' &&
        graphicInfo.markup === 0,
    );
    check(
      'lines and areas: a missing drawing is a placeholder, and a broken rule is marked',
      graphicInfo.placeholder.includes('25 151100') &&
        graphicInfo.placeholder.includes('Symbol not available') &&
        graphicInfo.marks === '0 0 0 0 1',
    );
    check(
      'markup in a symbol label stays text; a missing drawing and an invalid symbol are marked',
      symbolInfo.label.includes('<b>&1') &&
        symbolInfo.markup === 0 &&
        symbolInfo.placeholder.includes('10 165400') &&
        symbolInfo.placeholder.includes('Symbol not available') &&
        symbolInfo.marks === '0 0 0 1 0 0 0 0 0',
    );
    check(
      'the approved corrections are in use: Load Handling System reads LHS, and a civilian unit is not pink',
      symbolInfo.modifier === 'LHS' && symbolInfo.civilian?.toLowerCase() === 'rgb(128,224,255)',
      `${symbolInfo.modifier}, ${symbolInfo.civilian}`,
    );
    check(
      'a control point shows every field of its template, and ENY when hostile; the text inside fits its box',
      ['CKP', 'WEAPONS', '7', '2BDE', '080700ZMAY2026 -', '120700ZMAY2026', 'ENY'].every((x) =>
        symbolInfo.point.split('|').includes(x),
      ) &&
        symbolInfo.insideMm > 8 &&
        symbolInfo.insideMm < 16,
      `${symbolInfo.point}; ${symbolInfo.insideMm.toFixed(1)} mm`,
    );
    check(
      'a rifle has the size of the standard (its icon fills the main sector, 4 of 10 mm)',
      Math.abs(symbolInfo.rifleMm - 4) < 0.4,
      `${symbolInfo.rifleMm.toFixed(2)} mm`,
    );
    // Stage 8.4: the export dialog says first what breaks a rule (its mark is left out) and what is a
    // placeholder, counted as on screen.
    {
      const sum = (marks) => marks.split(' ').reduce((n, m) => n + Number(m), 0);
      const ruled = sum(symbolInfo.marks) + sum(graphicInfo.marks);
      const holders = `${symbolInfo.states} ${graphicInfo.states}`.split(' ').filter((st) => st === 'placeholder').length;
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export-picture').click();
      const warned = await page
        .getByTestId('picture-warnings')
        .textContent({ timeout: 10000 })
        .catch(() => '');
      await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
      check(
        'export (8.4): the dialog says how many symbols, lines and areas break a rule, and in which sketch, and how many are placeholders',
        ruled > 0 &&
          holders > 0 &&
          warned.includes(`${ruled} symbols, lines or areas break a rule of the standard, in `) &&
          warned.includes(`${holders} symbols, lines or areas have no drawing yet`),
        `${ruled} ${holders} ${warned}`,
      );
    }
    await page.context().setOffline(false);
    // Put the sketch back, so the checks below find only the three drawings.
    await page.evaluate(async (sketchId) => {
      const db = await new Promise((ok) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
      });
      await new Promise((ok, fail) => {
        const tx = db.transaction('sketches', 'readwrite');
        const store = tx.objectStore('sketches');
        const get = store.get(sketchId);
        get.onsuccess = () =>
          store.put({ ...get.result, objects: get.result.objects.filter((o) => o.kind === 'drawing') });
        tx.oncomplete = () => ok();
        tx.onerror = () => fail(tx.error);
      });
    }, contentSketchId);
    await page.reload();
    await page.waitForSelector('[data-testid="paper"][data-sketch-id] [data-object-id]', { timeout: 8000 });
    // Wheel zoom at the pointer keeps the same page point under it (decision 26).
    const canvas = page.getByTestId('canvas');
    const pointAt = async (x, y) =>
      fullPaper.evaluate(
        (el, [px, py]) => {
          const r = el.getBoundingClientRect();
          const k = r.width / Number(el.dataset.widthMm);
          return { mx: (px - r.left) / k, my: (py - r.top) / k };
        },
        [x, y],
      );
    const pb = await fullPaper.boundingBox();
    const zx = pb.x + pb.width * 0.4;
    const zy = pb.y + pb.height * 0.4;
    const before = await pointAt(zx, zy);
    const zoom0 = Number(await canvas.getAttribute('data-zoom'));
    await page.mouse.move(zx, zy);
    await page.mouse.wheel(0, -300);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(500);
    const zoom1 = Number(await canvas.getAttribute('data-zoom'));
    const after = await pointAt(zx, zy);
    const overflow = await canvas.evaluate((el) => ({
      x: el.scrollWidth > el.clientWidth,
      y: el.scrollHeight > el.clientHeight,
    }));
    check(
      'the mouse wheel zooms in at the pointer and keeps that point of the page under it',
      zoom1 > zoom0 * 2 &&
        (overflow.x || overflow.y) &&
        (!overflow.x || Math.abs(after.mx - before.mx) < 0.5) &&
        (!overflow.y || Math.abs(after.my - before.my) < 0.5),
      `zoom ${zoom0.toFixed(2)} → ${zoom1.toFixed(2)}; moved ${(after.mx - before.mx).toFixed(2)}, ${(after.my - before.my).toFixed(2)} mm`,
    );
    // Pan: Space + drag, then the middle button.
    const scroll = () => canvas.evaluate((el) => ({ l: el.scrollLeft, t: el.scrollTop }));
    const s0 = await scroll();
    await page.keyboard.down('Space');
    await page.mouse.move(zx, zy);
    await page.mouse.down();
    await page.mouse.move(zx - 60, zy - 40, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const s1 = await scroll();
    await page.mouse.move(zx, zy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(zx + 60, zy + 40, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    const s2 = await scroll();
    const panned = (a, b) => Math.abs(b.l - a.l) + Math.abs(b.t - a.t) > 30;
    check(
      'Space + drag and the middle mouse button pan the view',
      panned(s0, s1) && panned(s1, s2),
      `${JSON.stringify(s0)} → ${JSON.stringify(s1)} → ${JSON.stringify(s2)}`,
    );

    // ---- Stage 3.2: drawing tools in the full-size view. ----
    await page.getByLabel('Zoom', { exact: true }).selectOption('fit');
    await page.waitForTimeout(200);
    const objCount = () => fullPaper.locator('.sketch-page__scene [data-object-id]').count();
    const geo = await fullPaper.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    // A point on the page, as fractions of its width and height.
    const at = (fx, fy) => ({ x: geo.x + geo.w * fx, y: geo.y + geo.h * fy });
    const drag = async (tool, from, to, { shift = false, steps = 6, key } = {}) => {
      if (key) await page.keyboard.press(key);
      else await page.locator(`[data-tool="${tool}"]`).click();
      const a = at(...from);
      const b = at(...to);
      await page.mouse.move(a.x, a.y);
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps });
      await page.mouse.up();
      if (shift) await page.keyboard.up('Shift');
    };
    const n0 = await objCount();
    await drag('line', [0.1, 0.55], [0.4, 0.58], { shift: true });
    await drag('arrow', [0.1, 0.65], [0.3, 0.75], { key: 'a' });
    await drag('rect', [0.45, 0.55], [0.6, 0.7], { key: 'r' });
    await drag('circle', [0.65, 0.55], [0.8, 0.6], { key: 'c' });
    await drag('ellipse', [0.82, 0.55], [0.95, 0.65], { key: 'e' });
    // Freehand: a curve through several points.
    await page.keyboard.press('p');
    {
      const pts = Array.from({ length: 20 }, (_, i) => at(0.1 + i * 0.02, 0.85 + 0.05 * Math.sin(i / 3)));
      await page.mouse.move(pts[0].x, pts[0].y);
      await page.mouse.down();
      for (const q of pts.slice(1)) await page.mouse.move(q.x, q.y, { steps: 2 });
      await page.mouse.up();
    }
    // Filled area: a loop back to the start.
    await page.keyboard.press('f');
    {
      const loop = [at(0.6, 0.8), at(0.75, 0.8), at(0.75, 0.95), at(0.6, 0.95), at(0.6, 0.8)];
      await page.mouse.move(loop[0].x, loop[0].y);
      await page.mouse.down();
      for (const q of loop.slice(1)) await page.mouse.move(q.x, q.y, { steps: 5 });
      await page.mouse.up();
    }
    // Esc during a drag cancels the shape.
    await page.keyboard.press('r');
    {
      const a = at(0.3, 0.3);
      const b = at(0.4, 0.4);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 3 });
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
    const afterDrags = await objCount();
    // Polyline: three clicks and a double-click.
    await page.keyboard.press('y');
    for (const [fx, fy] of [
      [0.5, 0.1],
      [0.6, 0.2],
      [0.7, 0.1],
    ]) {
      const q = at(fx, fy);
      await page.mouse.click(q.x, q.y);
    }
    const lastPt = at(0.8, 0.2);
    await page.mouse.dblclick(lastPt.x, lastPt.y);
    // Polygon: three clicks and Enter.
    await page.keyboard.press('g');
    for (const [fx, fy] of [
      [0.5, 0.3],
      [0.7, 0.3],
      [0.6, 0.45],
    ]) {
      const q = at(fx, fy);
      await page.mouse.click(q.x, q.y);
    }
    await page.keyboard.press('Enter');
    // Text: click, type, Ctrl+Enter.
    await page.keyboard.press('t');
    {
      const q = at(0.8, 0.3);
      await page.mouse.click(q.x, q.y);
      await page.getByTestId('text-input').fill('Brug');
      await page.getByTestId('text-input').press('Control+Enter');
    }
    await page.keyboard.press('Escape');
    const selectPressed = await page.locator('[data-tool="select"]').getAttribute('aria-pressed');
    const n1 = await objCount();
    check(
      'the drawing tools make 10 objects (line, arrow, rectangle, circle, ellipse, freehand, area, polyline, polygon, text); Esc cancels a drag and then picks Select',
      afterDrags - n0 === 7 && n1 - n0 === 10 && selectPressed === 'true',
      `${n0} → ${afterDrags} → ${n1}; select pressed: ${selectPressed}`,
    );
    await page.keyboard.press('Control+z');
    const nUndo = await objCount();
    await page.keyboard.press('Control+y');
    const nRedo = await objCount();
    check(
      'each drawn shape is one undo step (undo, redo)',
      nUndo === n1 - 1 && nRedo === n1,
      `${nUndo}, ${nRedo}`,
    );
    await page.waitForFunction(
      () => document.querySelector('[data-testid="save-status"]')?.textContent?.startsWith('Saved in this browser'),
      null,
      { timeout: 5000 },
    );
    await page.reload();
    await page.waitForSelector('[data-testid="paper"][data-sketch-id] .sketch-page__scene [data-object-id]', {
      timeout: 8000,
    });
    const drawn = await page.evaluate(async (sketchId) => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      const row = await new Promise((ok, fail) => {
        const get = db.transaction('sketches').objectStore('sketches').get(sketchId);
        get.onsuccess = () => ok(get.result);
        get.onerror = () => fail(get.error);
      });
      return row.objects.slice(3);
    }, contentSketchId);
    const shapes = drawn.map((o) => o.shape).join(',');
    const [line, arrow, rect, circle, ellipse, free, area, poly, gon, text] = drawn;
    check(
      'drawn objects are saved with the right stored shapes and survive a reload',
      shapes === 'line,line,rect,ellipse,ellipse,freehand,polygon,polyline,polygon,text' &&
        line.points[0].y === line.points[1].y && // Shift: horizontal
        !line.endArrow &&
        arrow.endArrow === 'filled' &&
        rect.w > 0 &&
        circle.rx === circle.ry &&
        ellipse.rx !== ellipse.ry &&
        free.points.length >= 2 &&
        area.fill &&
        !area.stroke &&
        area.points.length >= 3 &&
        poly.points.length === 4 &&
        gon.points.length === 3 &&
        gon.stroke &&
        !gon.fill &&
        text.text === 'Brug' &&
        drawn.every((o) => o.layerId === undefined) &&
        (await page.locator('.sketch-page__scene [data-object-id]').count()) === 13,
      shapes,
    );

    // Stage 3.3: selecting and editing with the Select tool (picked after the reload).
    {
      await page.waitForTimeout(200);
      const W = Number(await fullPaper.getAttribute('data-width-mm'));
      const g = await fullPaper.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      });
      const k = g.w / W; // px per mm
      const atMm = (x, y) => ({ x: g.x + x * k, y: g.y + y * k });
      const atF = (fx, fy) => ({ x: g.x + g.w * fx, y: g.y + g.h * fy });
      const sel = async () =>
        ((await page.getByTestId('selection-editor').getAttribute('data-selected-ids')) || '')
          .split(' ')
          .filter(Boolean);
      const num = (id, name) =>
        page.locator(`.sketch-page__scene [data-object-id="${id}"]`).getAttribute(name).then(Number);
      const dragPx = async (from, dx, dy, shift = false) => {
        await page.mouse.move(from.x, from.y);
        if (shift) await page.keyboard.down('Shift');
        await page.mouse.down();
        await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
        await page.mouse.up();
        if (shift) await page.keyboard.up('Shift');
      };
      // A quarter down the left edge: the edge's middle is the west resize handle once selected.
      const edge = atMm(rect.x, rect.y + rect.h / 4);
      await page.mouse.click(edge.x, edge.y);
      const clicked = await sel();
      await dragPx(edge, 20, 10);
      const movedX = await num(rect.id, 'x');
      const movedY = await num(rect.id, 'y');
      await page.keyboard.press('Control+z');
      const undoneX = await num(rect.id, 'x');
      await page.keyboard.press('Control+y');
      check(
        'click selects the object under the pointer; dragging moves it, as one undo step',
        clicked.join() === rect.id &&
          near(movedX, rect.x + 20 / k, 0.3) &&
          near(movedY, rect.y + 10 / k, 0.3) &&
          undoneX === rect.x &&
          (await num(rect.id, 'x')) === movedX,
        `${clicked.join() === rect.id} ${clicked.length} selected; k ${k.toFixed(3)}; x ${rect.x} → ${movedX}, y ${rect.y} → ${movedY} → undo ${undoneX}`,
      );
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+ArrowDown');
      const nudged = [await num(rect.id, 'x'), await num(rect.id, 'y')];
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      check(
        'arrow keys move the selection 1 mm, Shift 10 mm; each press is one undo step',
        near(nudged[0], movedX + 1, 0.011) &&
          near(nudged[1], movedY + 10, 0.011) &&
          (await num(rect.id, 'x')) === movedX &&
          (await num(rect.id, 'y')) === movedY,
        nudged.join(),
      );
      const hb = await page.locator('[data-handle="se"]').boundingBox();
      await dragPx({ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }, 30, 15);
      const resized = [await num(rect.id, 'x'), await num(rect.id, 'width'), await num(rect.id, 'height')];
      await page.keyboard.press('Control+z');
      check(
        'the corner handle resizes around the opposite corner, as one undo step',
        resized[0] === movedX &&
          near(resized[1], rect.w + 30 / k, 0.3) &&
          near(resized[2], rect.h + 15 / k, 0.3) &&
          (await num(rect.id, 'width')) === rect.w,
        `${resized.join()}; from ${rect.w} × ${rect.h}`,
      );
      // Decision 52: turning. The rectangle is selected, at movedX, movedY.
      {
        const mid = atMm(movedX + rect.w / 2, movedY + rect.h / 2);
        const turned = async () => {
          const s = await page
            .locator(`.sketch-page__scene [data-object-id="${rect.id}"]`)
            .getAttribute('transform');
          return s ? Number(s.match(/rotate\(([-\d.]+)/)[1]) : 0;
        };
        const spot = async (loc) => {
          const b = await loc.boundingBox();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        const turnGrip = page.getByTestId('turn-handle');
        const top = await spot(turnGrip);
        const r = Math.hypot(top.x - mid.x, top.y - mid.y);
        // From above the rectangle to 33 degrees past it: 30 with Shift.
        const to = { x: mid.x + r * Math.sin((33 * Math.PI) / 180), y: mid.y - r * Math.cos((33 * Math.PI) / 180) };
        await page.keyboard.down('Shift');
        await page.mouse.move(top.x, top.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 6 });
        const label = await page.getByTestId('turn-angle').textContent();
        if (process.env.E2E_SHOTS) {
          fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
          await page.screenshot({ path: path.join(repo, `out/${kind}-turning.png`) });
        }
        await page.mouse.up();
        await page.keyboard.up('Shift');
        const snapped = await turned();
        const field = await page.getByLabel('Angle (degrees)').inputValue();
        if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-turned.png`) });
        const a = (snapped * Math.PI) / 180;
        const grip = await spot(turnGrip);
        // The east handle, pulled 40 px along the turned side, makes only the width larger.
        const east = await spot(page.locator('[data-handle="e"]'));
        await dragPx(east, 40 * Math.cos(a), 40 * Math.sin(a));
        const wide = [await num(rect.id, 'width'), await num(rect.id, 'height'), await turned()];
        await page.keyboard.press('Control+z');
        // It is picked on its turned outline, and no longer where its corner was.
        await page.keyboard.press('Escape');
        const onSide = (x, y) => ({
          x: mid.x + (x * Math.cos(a) - y * Math.sin(a)) * k,
          y: mid.y + (x * Math.sin(a) + y * Math.cos(a)) * k,
        });
        const corner = atMm(movedX + 0.1, movedY + 0.1);
        await page.mouse.click(corner.x, corner.y);
        const atOld = (await sel()).includes(rect.id);
        await page.keyboard.press('Escape');
        const side = onSide(-rect.w / 2, -rect.h / 4);
        await page.mouse.click(side.x, side.y);
        const atNew = (await sel()).join() === rect.id;
        // Esc stops a turn; undo takes the first one back.
        await page.mouse.move(grip.x, grip.y);
        await page.mouse.down();
        await page.mouse.move(grip.x + 60, grip.y + 60, { steps: 4 });
        await page.keyboard.press('Escape');
        await page.mouse.up();
        const afterEsc = await turned();
        await page.keyboard.press('Control+z');
        const undone = await turned();
        check(
          'the handle on a stem turns a drawing (Shift: steps of 15 degrees), which is then picked on its turned outline; one undo step, Esc cancels',
          label === '30°' && snapped === 30 && field === '30' && atNew && !atOld && afterEsc === 30 && undone === 0,
          JSON.stringify({ label, snapped, field, atNew, atOld, afterEsc, undone }),
        );
        check(
          'a turned rectangle is resized along its own sides',
          near(wide[0], rect.w + 40 / k, 0.4) && near(wide[1], rect.h, 0.02) && wide[2] === 30,
          `${wide.join()}; from ${rect.w} × ${rect.h}`,
        );
      }
      const ell = atMm(ellipse.cx - ellipse.rx, ellipse.cy);
      await page.keyboard.down('Shift');
      await page.mouse.click(ell.x, ell.y);
      await page.keyboard.up('Shift');
      const two = await sel();
      const count = () => page.locator('.sketch-page__scene [data-object-id]').count();
      const n2 = await count();
      await page.keyboard.press('Control+d');
      const copies = await sel();
      const nDup = await count();
      const copyX = await num(copies[0], 'x');
      await page.keyboard.press('Delete');
      const nDel = await count();
      await page.keyboard.press('Control+z');
      const nUndo1 = await count();
      await page.keyboard.press('Control+z');
      const nUndo2 = await count();
      check(
        'Shift-click adds to the selection; Ctrl+D duplicates it (+5 mm, copies selected); Delete deletes; each is one undo step',
        two.length === 2 &&
          two.includes(rect.id) &&
          two.includes(ellipse.id) &&
          copies.length === 2 &&
          !copies.includes(rect.id) &&
          near(copyX, movedX + 5, 0.011) &&
          nDup === n2 + 2 &&
          nDel === n2 &&
          nUndo1 === n2 + 2 &&
          nUndo2 === n2,
        `${two.length} selected; ${n2} → ${nDup} → ${nDel} → ${nUndo1} → ${nUndo2}`,
      );
      await page.keyboard.press('Control+a');
      const all = (await sel()).length;
      await page.keyboard.press('Escape');
      const none = (await sel()).length;
      const m0 = atF(0.97, 0.48);
      const m1 = atF(0.45, 0.25);
      await page.mouse.move(m0.x, m0.y);
      await page.mouse.down();
      await page.mouse.move(m1.x, m1.y, { steps: 6 });
      const marqueeShown = await page.getByTestId('marquee').count();
      await page.mouse.up();
      const swept = await sel();
      const empty = atF(0.97, 0.03);
      await page.mouse.click(empty.x, empty.y);
      const cleared = (await sel()).length;
      check(
        'Ctrl+A selects all, Esc clears; a marquee selects the objects wholly inside it; a click on empty paper clears',
        all === n2 &&
          none === 0 &&
          marqueeShown === 1 &&
          swept.includes(gon.id) &&
          swept.includes(text.id) &&
          !swept.includes(rect.id) &&
          cleared === 0,
        `all ${all}/${n2}; marquee: ${swept.length}; cleared: ${cleared}`,
      );
      await page.waitForFunction(
        () => document.querySelector('[data-testid="save-status"]')?.textContent?.startsWith('Saved in this browser'),
        null,
        { timeout: 5000 },
      );
      await page.reload();
      await page.waitForSelector(
        '[data-testid="paper"][data-sketch-id] .sketch-page__scene [data-object-id]',
        {
          timeout: 8000,
        },
      );
      check('a moved object stays moved after a reload', (await num(rect.id, 'x')) === movedX);

      // Stage 3.4: styling in the Properties panel, and editing text in place.
      const attr = (id, name) =>
        page.locator(`.sketch-page__scene [data-object-id="${id}"]`).getAttribute(name);
      const props = page.getByTestId('properties');
      const swatch = (name) => props.getByRole('button', { name, exact: true });
      const field = async (label, value) => {
        const f = props.getByLabel(label, { exact: true });
        await f.fill(value);
        await f.press('Enter');
      };
      const edge2 = atMm(movedX, movedY + rect.h / 4);
      await page.mouse.click(edge2.x, edge2.y);
      await swatch('Border colour: Red').click();
      await swatch('Fill colour: Yellow').click();
      await field('Border width (mm)', '1,5');
      await props.getByLabel('Border style', { exact: true }).selectOption('dashed');
      // A real drag on the slider: many live values, one undo step.
      const sb = await props.getByLabel('Fill transparency', { exact: true }).boundingBox();
      await page.mouse.move(sb.x + 8, sb.y + sb.height / 2);
      await page.mouse.down();
      await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2, { steps: 8 });
      await page.mouse.up();
      const styled = {
        stroke: await attr(rect.id, 'stroke'),
        width: await attr(rect.id, 'stroke-width'),
        dash: await attr(rect.id, 'stroke-dasharray'),
        fill: await attr(rect.id, 'fill'),
        opacity: Number(await attr(rect.id, 'fill-opacity')),
      };
      // The slider still has the focus: Ctrl+Z undoes the change made with it.
      await page.keyboard.press('Control+z');
      const opaque = await attr(rect.id, 'fill-opacity');
      await page.keyboard.press('Control+y');
      check(
        'Properties styles the selection (border colour, width, dash, fill); a slider drag is one undo step',
        styled.stroke === '#D00000' &&
          styled.width === '1.5' &&
          styled.dash === '4.5 3' &&
          styled.fill === '#E6B800' &&
          near(styled.opacity, 0.5, 0.11) &&
          opaque === null &&
          Number(await attr(rect.id, 'fill-opacity')) === styled.opacity,
        `${JSON.stringify(styled)}; undone: ${opaque}`,
      );

      const textEl = page.locator(`.sketch-page__scene [data-object-id="${text.id}"]`);
      const tb = await textEl.boundingBox();
      const onText = { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 };
      await page.mouse.dblclick(onText.x, onText.y);
      const input = page.getByTestId('text-input');
      const editLabel = await input.getAttribute('aria-label');
      const hiddenWhileEditing = (await textEl.count()) === 0;
      await input.fill('Brug Noord');
      await input.press('Control+Enter');
      const edited = await textEl.textContent();
      await page.keyboard.press('Enter');
      await page.getByTestId('text-input').fill('weg');
      await page.keyboard.press('Escape');
      const afterEsc = await textEl.textContent();
      // Typing is also finished by a click elsewhere, and emptying a text deletes it.
      await page.keyboard.press('Enter');
      await page.getByTestId('text-input').fill('');
      await page.mouse.click(empty.x, empty.y);
      const deleted = (await textEl.count()) === 0;
      await page.keyboard.press('Control+z');
      check(
        'double-click or Enter edits a text in place; Esc cancels; an emptied text is deleted, undoable',
        editLabel === 'Edit text' &&
          hiddenWhileEditing &&
          edited === 'Brug Noord' &&
          afterEsc === 'Brug Noord' &&
          deleted &&
          (await textEl.textContent()) === 'Brug Noord' &&
          (await page.getByTestId('text-input').count()) === 0,
        `${editLabel}; "${edited}", "${afterEsc}", deleted ${deleted}`,
      );

      await page.mouse.click(onText.x, onText.y);
      await props.getByLabel('Font', { exact: true }).selectOption('Arimo');
      await props.getByRole('button', { name: 'Bold', exact: true }).click();
      await props.getByRole('button', { name: 'Italic', exact: true }).click();
      await swatch('Text background colour: Black').click();
      await swatch('Text colour: White').click();
      // A typed value counts when the next thing is a click on the page, before that click selects.
      await props.getByLabel('Size (pt)', { exact: true }).fill('20');
      await page.mouse.click(empty.x, empty.y);
      const fmt = async () =>
        textEl.evaluate((g) => {
          const tx = g.querySelector('text');
          const r = g.querySelector('rect');
          return {
            family: tx.getAttribute('font-family'),
            weight: tx.getAttribute('font-weight'),
            style: tx.getAttribute('font-style'),
            color: tx.getAttribute('fill'),
            size: Number(tx.getAttribute('font-size')),
            back: r?.getAttribute('fill'),
            // The text must lie inside its background, on one line.
            room: r ? Number(r.getAttribute('width')) - tx.getBBox().width : -1,
            lines: g.querySelectorAll('tspan').length,
          };
        });
      const f1 = await fmt();
      check(
        'text formatting: font, bold, italic, size, colour, and a background that fits the text',
        f1.family.includes('Arimo') &&
          f1.weight === '700' &&
          f1.style === 'italic' &&
          f1.color === '#FFFFFF' &&
          near(f1.size, (20 * 25.4) / 72, 0.01) &&
          f1.back === '#000000' &&
          f1.lines === 1 &&
          near(f1.room, 2, 0.4) &&
          (await sel()).length === 0,
        JSON.stringify(f1),
      );

      // With a tool picked, Properties sets the style of new objects.
      await page.keyboard.press('r');
      await swatch('Fill colour: Green').click();
      await swatch('Border colour: None').click();
      const d0 = atF(0.05, 0.05);
      await dragPx(d0, 40, 30);
      const newest = page.locator('.sketch-page__scene [data-layer-id="base"] > [data-object-id]').last();
      const made = [
        await newest.getAttribute('data-shape'),
        await newest.getAttribute('fill'),
        await newest.getAttribute('stroke'),
      ];
      check('new objects get the style set for the tool', made.join() === 'rect,#008A3E,none', made.join());
      if (process.env.E2E_SHOTS && kind === 'vite') {
        fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
        await page.screenshot({ path: path.join(repo, 'out/style-tool.png') });
        await page.keyboard.press('v');
        await page.mouse.click(onText.x, onText.y);
        await page.screenshot({ path: path.join(repo, 'out/style-text.png') });
        await page.keyboard.press('Enter');
        await page.screenshot({ path: path.join(repo, 'out/style-text-edit.png') });
        await page.keyboard.press('Escape');
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="save-status"]')?.textContent?.startsWith('Saved in this browser'),
        null,
        { timeout: 5000 },
      );
      await page.reload();
      await page.waitForSelector(
        '[data-testid="paper"][data-sketch-id] .sketch-page__scene [data-object-id]',
        {
          timeout: 8000,
        },
      );
      await page.waitForTimeout(200);
      const f2 = await fmt();
      check(
        'styles and formatted text survive a reload',
        (await attr(rect.id, 'fill')) === '#E6B800' &&
          (await attr(rect.id, 'stroke-dasharray')) === '4.5 3' &&
          JSON.stringify(f2) === JSON.stringify(f1),
        JSON.stringify(f2),
      );
    }

    // Stage 3.5: layers and folders, in the same sketch.
    {
      const layers = page.getByTestId('layers');
      const btn = (name) => layers.getByRole('button', { name, exact: true });
      const rowOf = (name) => layers.locator('[data-node-id]').filter({ hasText: name });
      const g = await fullPaper.boundingBox();
      const atF = (fx, fy) => ({ x: g.x + g.width * fx, y: g.y + g.height * fy });
      const sel = async () =>
        ((await page.getByTestId('selection-editor').getAttribute('data-selected-ids')) || '')
          .split(' ')
          .filter(Boolean);
      const drawRect = async (fx, fy) => {
        const a = atF(fx, fy);
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        await page.mouse.move(a.x + 30, a.y + 24, { steps: 4 });
        await page.mouse.up();
      };
      const saved = () =>
        page.waitForFunction(
          () =>
            document.querySelector('[data-testid="save-status"]')?.textContent?.startsWith('Saved in this browser'),
          null,
          { timeout: 5000 },
        );
      const before = await objCount();
      await btn('+ Layer').click();
      const layerId = await rowOf('Layer 1').getAttribute('data-node-id');
      await page.keyboard.press('r');
      await drawRect(0.03, 0.03);
      const onLayer = page.locator(`.sketch-page__scene [data-layer-id="${layerId}"] > [data-object-id]`);
      const made = await onLayer.count();
      const objectId = made === 1 ? await onLayer.getAttribute('data-object-id') : '';
      check(
        'a new layer is the active one: a drawn shape lands on it',
        made === 1 && (await objCount()) === before + 1,
        `${made}`,
      );

      await btn('Hide "Layer 1"').click();
      const hiddenCount = await objCount();
      const hint = await page.getByTestId('tool-hint').textContent();
      await drawRect(0.5, 0.03);
      const refused = await objCount();
      await btn('Show "Layer 1"').click();
      check(
        'hiding the active layer takes its objects off the page and refuses drawing, with a message',
        hiddenCount === before &&
          refused === before &&
          /active layer is hidden/.test(hint) &&
          (await objCount()) === before + 1,
        `${before}, ${hiddenCount}, ${refused}; ${hint}`,
      );

      await page.keyboard.press('v');
      const p = atF(0.03, 0.03);
      const edge = { x: p.x + 10, y: p.y };
      await page.mouse.click(edge.x, edge.y);
      const picked = await sel();
      await btn('Lock "Layer 1"').click();
      const whenLocked = await sel();
      await page.mouse.click(edge.x, edge.y);
      const clickLocked = await sel();
      await btn('Unlock "Layer 1"').click();
      check(
        'locking a layer drops its objects from the selection, and they cannot be clicked',
        picked.join() === objectId && whenLocked.length === 0 && !clickLocked.includes(objectId),
        `${picked.length}, ${whenLocked.length}, ${clickLocked.length}`,
      );

      await page.mouse.click(edge.x, edge.y);
      await page.getByTestId('move-to-layer').selectOption({ label: 'Base level' });
      const movedOff = await onLayer.count();
      const stillSelected = (await sel()).join() === objectId;
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      check(
        '"Move to layer" moves the selected object; one undo puts it back',
        movedOff === 0 && stillSelected && (await onLayer.count()) === 1,
      );

      // The keyboard in the list works on the list, not on the selected object.
      const box0 = await onLayer.first().boundingBox();
      await rowOf('Layer 1').locator('[data-row-name]').focus();
      await page.keyboard.press('ArrowDown');
      const box1 = await onLayer.first().boundingBox();
      const onBase = await page.evaluate(() => document.activeElement?.getAttribute('data-row-name'));
      check(
        'arrow keys in the layer list move the focus, not the selected object',
        box0.y === box1.y && onBase === 'base',
        `${onBase}`,
      );

      await btn('+ Folder').click();
      await btn('Rename').click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('Eigen troepen');
      await page.keyboard.press('Enter');
      // Drag the layer onto the middle of the folder row.
      const from = await rowOf('Layer 1').locator('[data-row-name]').boundingBox();
      const to = await rowOf('Eigen troepen').boundingBox();
      await page.mouse.move(from.x + 30, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 34, from.y + from.height / 2 - 4, { steps: 3 });
      await page.mouse.move(to.x + 60, to.y + to.height / 2, { steps: 6 });
      await page.mouse.up();
      const inFolder = await rowOf('Layer 1').getAttribute('data-depth');
      check('a layer is dragged into a folder', inFolder === '1', `depth ${inFolder}`);

      await rowOf('Layer 1').locator('[data-row-name]').click();
      await btn('Colour tag: Blue').click();
      for (let i = 0; i < 9; i++) await btn('+ Layer').click();
      const noMessage = (await page.getByTestId('layer-limit').count()) === 0;
      await btn('+ Layer').click();
      const limitText = await page.getByTestId('layer-limit').textContent();
      const countText = await page.getByTestId('layer-count').textContent();
      check(
        'the 11th layer is refused with a message',
        noMessage && /maximum of 10 layers/.test(limitText) && countText === '10 of 10 layers',
        `${countText}`,
      );
      if (process.env.E2E_SHOTS && kind === 'vite') {
        fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
        await layers.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(repo, 'out/layers.png') });
      }

      await rowOf('Eigen troepen').locator('[data-row-name]').click();
      await btn('Delete').click();
      const body = await page.locator('dialog[open]').textContent();
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      const gone = (await objCount()) === before && (await layers.locator('[data-node-id]').count()) === 0;
      await page.keyboard.press('Control+z');
      check(
        'deleting a folder asks first, says how much is in it, and deletes it all; one undo brings it back',
        /layers: 10, objects: 1\./.test(body) && gone && (await objCount()) === before + 1,
        body,
      );

      await saved();
      await page.reload();
      await page.waitForSelector(`.sketch-page__scene [data-object-id="${objectId}"]`, { timeout: 8000 });
      check(
        'layers, folder and colour tag survive a reload',
        (await page.getByTestId('layer-count').textContent()) === '10 of 10 layers' &&
          (await rowOf('Layer 1').first().locator('[data-testid="layer-tag"]').count()) === 1 &&
          (await layers.locator(`[data-node-id="${layerId}"] [data-color="#0070C0"]`).count()) === 1 &&
          (await onLayer.count()) === 1,
      );
    }
    await page.getByTestId('back-to-sheet').click();
    await page.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });

    // ---- Stage 3.6: drawing and editing in place on the sheet. ----
    {
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });
      const own = page.locator(`[data-frame-id][data-sketch-id="${contentSketchId}"]`);
      const ownIds = () =>
        own.locator('[data-object-id]').evaluateAll((els) => els.map((e) => e.dataset.objectId));
      const shot = async (name) => {
        if (!process.env.E2E_SHOTS) return;
        fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
        await page.screenshot({ path: path.join(repo, `out/${kind}-inplace-${name}.png`) });
      };
      const press = async (a, b, steps = 6) => {
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        await page.mouse.move(b.x, b.y, { steps });
        await page.mouse.up();
      };
      /** A stored object, from the browser's database, once saving is done. */
      const stored = async (sketchId, objectId) => {
        await page.waitForTimeout(1500);
        return page.evaluate(
          async ([sid, oid]) => {
            const db = await new Promise((ok, fail) => {
              const r = indexedDB.open('endstate-db');
              r.onsuccess = () => ok(r.result);
              r.onerror = () => fail(r.error);
            });
            const row = await new Promise((ok, fail) => {
              const get = db.transaction('sketches').objectStore('sketches').get(sid);
              get.onsuccess = () => ok(get.result);
              get.onerror = () => fail(get.error);
            });
            return row.objects.find((o) => o.id === oid);
          },
          [sketchId, objectId],
        );
      };
      const frameBefore = await own.boundingBox();
      const mmPx = await page
        .getByTestId('paper')
        .evaluate((el) => el.getBoundingClientRect().width / Number(el.dataset.widthMm));
      const on = (x, y) => ({ x: frameBefore.x + x * mmPx, y: frameBefore.y + y * mmPx });

      // A drawing tool and one drag in a frame: starts editing that sketch and draws at once.
      const idsBefore = await ownIds();
      await page.keyboard.press('r');
      await press(on(40, 25), on(60, 35));
      const drawnId = (await ownIds()).find((id) => !idsBefore.includes(id));
      const frameAfter = await own.boundingBox();
      const drawnRect = drawnId && (await stored(contentSketchId, drawnId));
      check(
        'on the sheet, a tool and one drag in a frame draw there at once, at the right mm, and do not move the frame',
        (await own.getAttribute('data-editing')) === 'true' &&
          drawnRect?.shape === 'rect' &&
          near(drawnRect.x, 40, 0.5) &&
          near(drawnRect.y, 25, 0.5) &&
          near(drawnRect.w, 20, 0.5) &&
          near(drawnRect.h, 10, 0.5) &&
          frameAfter.x === frameBefore.x &&
          frameAfter.y === frameBefore.y,
        JSON.stringify(drawnRect && { x: drawnRect.x, y: drawnRect.y, w: drawnRect.w, h: drawnRect.h }),
      );
      await shot('frame');

      // Select and move it in place: one undo step; arrow keys move the object, not the frame.
      await page.keyboard.press('v');
      await press(on(45, 25), on(45, 30));
      const selectedInPlace = await page.getByTestId('selection-editor').getAttribute('data-selected-ids');
      await page.keyboard.press('ArrowDown');
      const movedRect = await stored(contentSketchId, drawnId);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      const undoneRect = await stored(contentSketchId, drawnId);
      check(
        'in a frame, the Select tool moves an object (drag and arrow keys), each one undo step',
        selectedInPlace === drawnId && near(movedRect.y, 31, 0.5) && undoneRect.y === drawnRect.y,
        `${drawnRect?.y} → ${movedRect?.y} → ${undoneRect?.y}`,
      );
      await page.keyboard.press('Escape'); // the object selection
      await page.keyboard.press('Escape'); // the sketch
      const left = (await page.locator('[data-editing]').count()) === 0;

      // Text typed in a frame is kept when a press elsewhere ends the editing.
      await page.keyboard.press('t');
      const textAt = on(70, 50);
      await page.mouse.click(textAt.x, textAt.y);
      await page.keyboard.type('Oostflank');
      await page.keyboard.press('Control+Enter');
      await page.keyboard.press('Escape');
      const typedText = await own.locator('text', { hasText: 'Oostflank' }).count();
      await page.mouse.dblclick(textAt.x + 4, textAt.y + 4);
      await page.getByTestId('text-input').fill('Zuid');
      await page.locator('[data-block-id="tijdlijn"]').click();
      const ended = {
        left,
        typedText,
        kept: await own.locator('text', { hasText: 'Zuid' }).count(),
        editing: await page.locator('[data-editing]').count(),
        block: await page.locator('.sheet-block--selected').count(),
      };
      check(
        'Esc leaves in-place editing; a click on a block also does, and keeps the text being typed',
        ended.left && ended.typedText === 1 && ended.kept === 1 && ended.editing === 0 && ended.block === 1,
        JSON.stringify(ended),
      );

      // Without a whole-page sketch, a press outside the frames draws nothing and says why.
      const total = () => page.locator('[data-testid="paper"] [data-object-id]').count();
      const blockBox = await page.locator('[data-block-id="opdracht"]').boundingBox();
      const onBlock = (fx, fy) => ({
        x: blockBox.x + blockBox.width * fx,
        y: blockBox.y + blockBox.height * fy,
      });
      const n0 = await total();
      await page.keyboard.press('l');
      await press(onBlock(0.3, 0.4), onBlock(0.6, 0.4));
      const missHint = (await page.getByTestId('tool-hint').textContent()) ?? '';
      check(
        'a tool used where there is no sketch draws nothing and says why',
        (await total()) === n0 && missHint.includes('no sketch there'),
        missHint,
      );

      // The whole-page sketch: drawing goes through the blocks, also over a text block.
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '+ Whole-page sketch' }).click();
      await page.keyboard.press('l');
      await press(onBlock(0.3, 0.4), onBlock(0.6, 0.4));
      const pageSketch = page.getByTestId('page-sketch');
      const pageLine = await pageSketch.locator('[data-object-id]').count();
      const editingPage = (await pageSketch.getAttribute('data-editing')) === 'true';
      await shot('page');
      // A polyline begun on the page is dropped when the next press is in a frame, which takes over.
      await page.keyboard.press('y');
      await page.mouse.click(onBlock(0.3, 0.6).x, onBlock(0.3, 0.6).y);
      await page.mouse.click(onBlock(0.5, 0.6).x, onBlock(0.5, 0.6).y);
      const ownN = (await ownIds()).length;
      await page.mouse.click(on(10, 60).x, on(10, 60).y);
      await page.mouse.click(on(20, 65).x, on(20, 65).y);
      await page.keyboard.press('Enter');
      const tookOver =
        (await own.getAttribute('data-editing')) === 'true' &&
        (await ownIds()).length === ownN + 1 &&
        (await pageSketch.locator('[data-object-id]').count()) === 1;
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      // Back to normal: the block's text can be edited again.
      await page.getByTestId('text-opdracht').click();
      const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      check(
        'drawing goes to the whole-page sketch through the blocks; a press in a frame switches to it; afterwards blocks are editable again',
        pageLine === 1 && editingPage && tookOver && focused === 'text-opdracht',
        JSON.stringify({ pageLine, editingPage, tookOver, focused }),
      );

      // The same objects full-size.
      const sheetIds = (await ownIds()).join();
      await own.click();
      await page.getByRole('button', { name: 'Open full-size' }).click();
      await page.waitForSelector('[data-testid="paper"][data-sketch-id]', { timeout: 5000 });
      const fullIds = await page
        .locator('.sketch-page__scene [data-object-id]')
        .evaluateAll((els) => els.map((e) => e.dataset.objectId).join());
      check(
        'what was drawn in the frame is there full-size, the same objects',
        fullIds === sheetIds && sheetIds.includes(drawnId),
      );
      await page.getByTestId('back-to-sheet').click();
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });

      // ---- Stage 3.7: the drag layer, and duplicating a sketch. ----
      await page.keyboard.press('v');
      await own.dblclick({ position: { x: 4, y: 4 } });
      const inOwn = own.locator(`[data-object-id="${drawnId}"]`);
      const startBox = await inOwn.boundingBox();
      const grab = on(45, 25);
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 10, grab.y + 8, { steps: 4 });
      await page.mouse.move(grab.x + 20, grab.y + 12, { steps: 4 });
      const midBox = await inOwn.boundingBox();
      const lifted = await page.getByTestId('drag-layer').locator(`[data-object-id="${drawnId}"]`).count();
      const copiesShown = await inOwn.count();
      await page.mouse.up();
      const endBox = await inOwn.boundingBox();
      const orderAfter = (await ownIds()).join();
      check(
        'a dragged object follows the pointer in the drag layer, and drops there in its old place in the z-order',
        lifted === 1 &&
          copiesShown === 1 &&
          near(midBox.x - startBox.x, 20, 1) &&
          near(midBox.y - startBox.y, 12, 1) &&
          near(endBox.x, midBox.x, 1) &&
          near(endBox.y, midBox.y, 1) &&
          (await page.getByTestId('drag-layer').count()) === 0 &&
          orderAfter === sheetIds,
        JSON.stringify({ lifted, copiesShown, dx: midBox.x - startBox.x, dy: midBox.y - startBox.y }),
      );
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      const framesBefore = await page.locator('[data-frame-id]').count();
      const ownBox = await own.boundingBox();
      await own.click();
      await page.getByRole('button', { name: 'Duplicate sketch' }).click();
      const copy = page.locator('[data-frame-id]').last();
      const copyIds = () =>
        copy.locator('[data-object-id]').evaluateAll((els) => els.map((e) => e.dataset.objectId));
      const idsInCopy = await copyIds();
      const copyBox = await copy.boundingBox();
      const copySketchId = await copy.getAttribute('data-sketch-id');
      const copySelected = ((await copy.getAttribute('class')) ?? '').includes('sheet-frame--selected');
      await shot('duplicate');
      check(
        'Duplicate sketch makes a new frame of the same size with the same objects under new ids, and selects it',
        (await page.locator('[data-frame-id]').count()) === framesBefore + 1 &&
          copySketchId !== contentSketchId &&
          copySelected &&
          idsInCopy.length === sheetIds.split(',').length &&
          !idsInCopy.some((id) => sheetIds.includes(id)) &&
          near(copyBox.width, ownBox.width, 1) &&
          near(copyBox.height, ownBox.height, 1) &&
          (copyBox.x !== ownBox.x || copyBox.y !== ownBox.y),
        `${idsInCopy.length} objects`,
      );

      // The copy is independent of the original, and is still there after a reload.
      await page.getByRole('button', { name: 'Edit on the sheet' }).click();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      const emptied = (await copyIds()).length === 0 && (await ownIds()).join() === sheetIds;
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1500);
      await page.reload();
      await page.waitForSelector('[data-frame-id]', { timeout: 8000 });
      check(
        'changing the copy leaves the original alone; the copy is kept after a reload',
        emptied && (await copyIds()).join() === idsInCopy.join() && (await ownIds()).join() === sheetIds,
      );

      // ---- Stage 4.3: placing and editing symbols, in a new sketch, offline. ----
      await page.context().setOffline(true);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '+ New sketch' }).click();
      const symFrame = page.locator('[data-frame-id]').last();
      const symSketch = await symFrame.getAttribute('data-sketch-id');
      await page.getByRole('button', { name: 'Open full-size' }).click();
      await page.waitForSelector(`[data-testid="paper"][data-sketch-id="${symSketch}"]`, { timeout: 5000 });
      const symPaper = page.getByTestId('paper');
      const symBox = await symPaper.boundingBox();
      const symMm = symBox.width / Number(await symPaper.getAttribute('data-width-mm'));
      const at = (x, y) => ({ x: symBox.x + x * symMm, y: symBox.y + y * symMm });
      const library = page.getByTestId('library');
      const details = page.getByTestId('symbol-details');
      const placed = () =>
        page
          .locator('[data-testid="paper"] [data-layer-id] [data-shape="symbol"]')
          .evaluateAll((els) => els.map((e) => e.dataset.objectId));
      const selectedIds = async () =>
        (await page.getByTestId('selection-editor').getAttribute('data-selected-ids'))
          .split(' ')
          .filter(Boolean);
      await library.getByTestId('symbol-tile').waitFor({ timeout: 8000 });

      await library.getByRole('button', { name: 'Place on sketch' }).click();
      await page.mouse.move(at(20, 20).x, at(20, 20).y);
      const ghost = await page.getByTestId('symbol-ghost').locator('[data-symbol-state="drawn"]').count();
      const none = (await placed()).length;
      await page.mouse.click(at(20, 20).x, at(20, 20).y);
      await library.getByLabel('Identity').selectOption('6');
      await page.mouse.dblclick(at(45, 20).x, at(45, 20).y); // one symbol, not two on top of each other
      await page.keyboard.press('Escape');
      const [friendId, hostileId, ...extra] = await placed();
      const stillPlacing = await page.getByTestId('symbol-placer').count();
      const friend0 = await stored(symSketch, friendId);
      const hostile0 = await stored(symSketch, hostileId);
      check(
        'offline, a picked symbol follows the pointer; each click places one at its point in mm until Esc',
        ghost === 1 &&
          none === 0 &&
          extra.length === 0 &&
          stillPlacing === 0 &&
          near(friend0.x, 20, 0.5) &&
          near(friend0.y, 20, 0.5) &&
          friend0.sizeMm === 10 &&
          friend0.sidc.standardIdentity === '3' &&
          near(hostile0.x, 45, 0.5) &&
          hostile0.sidc.standardIdentity === '6',
        JSON.stringify({ ghost, none, extra: extra.length, stillPlacing, x: friend0?.x, y: friend0?.y }),
      );

      // Select by a click anywhere in it, move by dragging, resize with a corner, undo each.
      await page.mouse.click(at(24, 22).x, at(24, 22).y);
      const pickedOne = await selectedIds();
      const named = await details.getByTestId('symbol-name').textContent();
      const handles = await page.locator('[data-handle]').count();
      await press(at(22, 21), at(32, 41));
      const moved = await stored(symSketch, friendId);
      const se = await page.locator('[data-handle="se"]').boundingBox();
      const sePoint = { x: se.x + se.width / 2, y: se.y + se.height / 2 };
      await press(sePoint, { x: sePoint.x + 15 * symMm, y: sePoint.y + 10 * symMm });
      const resized = await stored(symSketch, friendId);
      await shot('symbol-resized');
      await page.keyboard.press('Control+z');
      const unresized = await stored(symSketch, friendId);
      await page.keyboard.press('Control+z');
      const unmoved = await stored(symSketch, friendId);
      check(
        'a symbol is selected, moved, and resized evenly from a corner, one undo step each; its name shows in Symbol details',
        pickedOne.join() === friendId &&
          named === 'Infantry' &&
          handles === 4 &&
          near(moved.x, 30, 0.5) &&
          near(moved.y, 40, 0.5) &&
          near(resized.sizeMm, 19.6, 0.8) &&
          unresized.sizeMm === 10 &&
          unmoved.x === friend0.x,
        JSON.stringify({ pickedOne, named, handles, x: moved?.x, y: moved?.y, size: resized?.sizeMm }),
      );

      // A selection of a drawing and symbols moves, duplicates and is deleted as one.
      await page.keyboard.press('r');
      await press(at(60, 10), at(70, 20));
      await page.keyboard.press('v');
      await page.keyboard.press('Control+a');
      const mixed = (await selectedIds()).length;
      await page.keyboard.press('ArrowDown');
      const nudged = await stored(symSketch, friendId);
      await page.keyboard.press('Control+d');
      const doubled = (await placed()).length;
      await page.keyboard.press('Delete');
      const afterDelete = (await placed()).length;
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      check(
        'symbols and drawings are selected, moved, duplicated and deleted together',
        mixed === 3 && near(nudged.y, friend0.y + 1, 0.01) && doubled === 4 && afterDelete === 2,
        JSON.stringify({ mixed, y: nudged?.y, doubled, afterDelete }),
      );

      // Rotation only where the standard allows it.
      const search = library.getByRole('searchbox');
      await search.fill('281300');
      await library.getByRole('button', { name: /\(281300\)$/ }).click();
      await library.getByRole('button', { name: 'Place on sketch' }).click();
      await page.mouse.click(at(30, 45).x, at(30, 45).y);
      await page.keyboard.press('Escape');
      const eventId = (await placed()).at(-1);
      await page.mouse.click(at(30, 44).x, at(30, 44).y);
      await details.getByLabel('Rotation (degrees)').selectOption('90');
      const event = await stored(symSketch, eventId);
      const turnedInSvg = await page
        .locator(`[data-object-id="${eventId}"] > g[transform="rotate(90)"]`)
        .count();
      await page.mouse.click(at(24, 22).x, at(24, 22).y);
      const unitRotates = await details.getByLabel('Rotation (degrees)').count();
      check(
        'a symbol that may rotate has a rotation field (steps of 90°); a unit has none',
        event.rotation === 90 && turnedInSvg === 1 && unitRotates === 0,
        JSON.stringify({ rotation: event?.rotation, turnedInSvg, unitRotates }),
      );

      // Stage 4.4: search, the information card, the keyboard and the tree, still offline.
      const tiles = library.getByTestId('library-tile');
      const card = page.getByTestId('symbol-card');
      const listBox = library.getByTestId('library-list');
      await search.fill('infantry');
      await page.waitForFunction(
        () => document.querySelector('[data-testid="library-tile"]')?.dataset.nav === '10:121100',
      );
      await tiles.first().hover();
      await card.waitFor({ timeout: 3000 });
      const cardText = await card.textContent();
      const cardBox = await card.boundingBox();
      const tileBox = await tiles.first().boundingBox();
      await shot('library-search');
      await page.mouse.move(at(50, 30).x, at(50, 30).y);
      await card.waitFor({ state: 'detached', timeout: 3000 });
      check(
        'offline, a search lists the exact name first; hovering shows a card beside the tile with code and category',
        cardText.includes('Symbol set 10, code 121100') &&
          cardText.includes('Movement and Manoeuvre') &&
          cardBox.x >= tileBox.x + tileBox.width &&
          cardBox.y >= 0 &&
          cardBox.y + cardBox.height <= page.viewportSize().height,
        JSON.stringify({ cardText, cardBox }),
      );

      const friendBefore = await stored(symSketch, friendId);
      await search.press('Tab');
      await page.keyboard.press('ArrowDown');
      const focusedTile = () => page.evaluate(() => document.activeElement?.dataset?.nav);
      const second = await tiles.nth(1).getAttribute('data-nav');
      const onSecond = await focusedTile();
      await card.waitFor({ timeout: 3000 });
      await page.keyboard.press('Enter');
      const pickedSecond = await tiles.nth(1).getAttribute('aria-pressed');
      const friendAfter = await stored(symSketch, friendId);
      check(
        'the keyboard goes through the results, shows the card and picks; the selected symbol does not move',
        onSecond === second && pickedSecond === 'true' && friendAfter.y === friendBefore.y,
        JSON.stringify({ second, onSecond, pickedSecond }),
      );

      await search.fill('apc');
      const abbreviation = library.getByTestId('library-abbreviations');
      await abbreviation.waitFor({ timeout: 3000 });
      const meaning = await abbreviation.textContent();
      const firstFound = await tiles.first().textContent();
      await shot('library-abbreviation');
      check(
        'offline, the search understands an abbreviation and says what it stands for',
        meaning === 'APC = armoured personnel carrier' && firstFound.startsWith('Armoured Personnel Carrier'),
        JSON.stringify({ meaning, firstFound }),
      );

      await search.fill('');
      const setRow = listBox.getByRole('button', { name: /^CONTROL MEASURES/ });
      await setRow.click();
      await listBox.getByRole('button', { name: /^Maritime Control Points/ }).click();
      const many = await tiles.count();
      await page.waitForTimeout(200);
      const drawnTiles = await listBox.locator('[data-symbol-state]').count();
      await tiles.last().scrollIntoViewIfNeeded();
      await tiles.last().locator('[data-symbol-state]').waitFor({ timeout: 3000 });
      await shot('library-tree');
      check(
        'a category opens as tiles that are drawn only when they come into view',
        many > 60 && drawnTiles < many / 2,
        JSON.stringify({ many, drawnTiles }),
      );

      // A tile dragged straight from the results places that symbol; the search stays in the sheet view.
      await search.fill('121100');
      const before44 = await placed();
      const dragged = await library.getByRole('button', { name: 'Infantry (121100)' }).boundingBox();
      await page.mouse.move(dragged.x + 30, dragged.y + 15);
      await page.mouse.down();
      await page.mouse.move(dragged.x + 50, dragged.y + 15, { steps: 3 });
      await page.waitForTimeout(100);
      await page.mouse.move(at(70, 30).x - 5, at(70, 30).y, { steps: 5 });
      await page.mouse.move(at(70, 30).x, at(70, 30).y);
      await page.mouse.up();
      const tileId = (await placed()).find((id) => !before44.includes(id));
      const fromTile = tileId && (await stored(symSketch, tileId));
      check(
        'a tile dragged from the search results places that symbol, with the chosen identity',
        fromTile?.sidc.entity === '121100' &&
          fromTile.sidc.standardIdentity === '6' &&
          near(fromTile.x, 70, 0.5) &&
          near(fromTile.y, 30, 0.5),
        JSON.stringify(fromTile),
      );
      await page.keyboard.press('Delete');

      // Layers: new symbols go to the active one; a locked or hidden one refuses them.
      await page.getByRole('button', { name: '+ Layer' }).click();
      await library.getByRole('button', { name: 'Place on sketch' }).click();
      await page.mouse.click(at(80, 45).x, at(80, 45).y);
      const layered = await stored(symSketch, (await placed()).at(-1));
      const count = (await placed()).length;
      await page.getByRole('button', { name: 'Lock "Layer 1"' }).click();
      await page.mouse.click(at(90, 45).x, at(90, 45).y);
      const lockedHint = await page.getByTestId('tool-hint').textContent();
      const ghostLocked = await page.getByTestId('symbol-ghost').count();
      const countLocked = (await placed()).length;
      await page.getByRole('button', { name: 'Unlock "Layer 1"' }).click();
      await page.getByRole('button', { name: 'Hide "Layer 1"' }).click();
      const shownHidden = (await placed()).length;
      await page.mouse.click(at(90, 45).x, at(90, 45).y);
      await page.getByRole('button', { name: 'Show "Layer 1"' }).click();
      const countHidden = (await placed()).length;
      await page.keyboard.press('Escape');
      check(
        'a symbol goes to the active layer; a locked or hidden layer refuses it and the Tools panel says why',
        !!layered.layerId &&
          lockedHint.includes('locked') &&
          ghostLocked === 0 &&
          countLocked === count &&
          shownHidden === count - 1 &&
          countHidden === count,
        JSON.stringify({
          layer: !!layered?.layerId,
          lockedHint,
          ghostLocked,
          count,
          countLocked,
          countHidden,
        }),
      );

      // Dragging the tile onto the full-size sketch, then into the frame on the sheet.
      const dragTile = async (to) => {
        const tile = library.getByTestId('symbol-tile');
        await tile.scrollIntoViewIfNeeded();
        const b = await tile.boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2 + 20, b.y + b.height / 2, { steps: 3 });
        await page.waitForTimeout(100); // the workspace switches the symbol tool on
        await page.mouse.move(to.x - 5, to.y, { steps: 5 });
        await page.mouse.move(to.x, to.y);
        const shown = await page.getByTestId('symbol-ghost').count();
        await page.mouse.up();
        return shown;
      };
      const before43 = await placed();
      const ghostFull = await dragTile(at(60, 40));
      const droppedId = (await placed()).find((id) => !before43.includes(id));
      const dropped = droppedId && (await stored(symSketch, droppedId));
      const droppedSelected = (await selectedIds()).join() === droppedId;
      const outside = await page.getByTestId('tools').boundingBox();
      const n43 = (await placed()).length;
      // Playwright's Firefox sends no dragend for a drop outside a drop target (the browser itself
      // must), so the tool would stay on: that half is only run in Chromium.
      if (!FIREFOX) await dragTile({ x: outside.x + 10, y: outside.y + 5 });
      const toolKept = (await page.getByTestId('symbol-placer').count()) === 0;
      const droppedAtPointer =
        ghostFull === 1 && near(dropped?.x, 60, 0.5) && near(dropped?.y, 40, 0.5) && droppedSelected;
      if (FIREFOX) {
        check(
          'a symbol dragged from the library drops at the pointer and is selected',
          droppedAtPointer,
          JSON.stringify({ ghostFull, x: dropped?.x, y: dropped?.y, droppedSelected }),
        );
        skip('a symbol dragged from the library and dropped elsewhere: nothing happens', 'Playwright\'s Firefox sends no dragend there');
      } else {
        check(
          'a symbol dragged from the library drops at the pointer and is selected; dropped elsewhere, nothing happens',
          droppedAtPointer && toolKept && (await placed()).length === n43,
          JSON.stringify({ ghostFull, x: dropped?.x, y: dropped?.y, droppedSelected, toolKept }),
        );
      }

      // Stage 4.5: the builder and the card over a placed symbol, still offline.
      const placedCard = page.getByTestId('placed-card');
      const textIn = (id) => page.locator(`[data-object-id="${id}"]`).textContent();
      const designation = library.getByLabel('Unique Designation (T)');
      await library.getByRole('button', { name: 'Place on sketch' }).click();
      await designation.fill('A/11');
      const previewed = await library.getByTestId('symbol-tile').textContent();
      // Straight from typing to the sketch: the text belongs to the symbol that is placed.
      await page.mouse.click(at(95, 25).x, at(95, 25).y);
      const builtId = (await placed()).at(-1);
      const built = await stored(symSketch, builtId);
      await page.keyboard.press('Escape');
      check(
        'offline, a text typed in the builder shows in the preview at once and is on the symbol placed next',
        previewed.includes('A/11') && built.modifiers.T === 'A/11' && (await textIn(builtId)).includes('A/11'),
        JSON.stringify({ previewed, modifiers: built?.modifiers }),
      );

      await page.mouse.click(at(95, 25).x, at(95, 25).y);
      const detail = (name) => details.getByLabel(`${name} of the selected symbols`);
      await detail('Echelon or mobility').selectOption('16');
      await detail('Higher Formation (M)').fill('43 Mechbrig');
      await shot('symbol-details');
      await page.keyboard.press('Enter');
      const edited = await stored(symSketch, builtId);
      const drawnText = await textIn(builtId);
      await page.keyboard.press('Control+z');
      const undone1 = await stored(symSketch, builtId);
      await page.keyboard.press('Control+z');
      const undone2 = await stored(symSketch, builtId);
      await page.keyboard.press('Control+y');
      await page.keyboard.press('Control+y');
      check(
        'a placed symbol is edited in Symbol details and redrawn; each change is one undo step',
        edited.sidc.amplifier === '16' &&
          edited.modifiers.M === '43 Mechbrig' &&
          drawnText.includes('43 Mechbrig') &&
          undone1.modifiers.M === undefined &&
          undone1.sidc.amplifier === '16' &&
          undone2.sidc.amplifier === '00',
        JSON.stringify({ edited: edited?.modifiers, drawnText, undone1: undone1?.modifiers }),
      );

      await page.mouse.move(at(110, 60).x, at(110, 60).y);
      await page.mouse.move(at(95, 25).x, at(95, 25).y);
      const atOnce = await placedCard.count();
      await placedCard.waitFor({ timeout: 3000 });
      const placedText = await placedCard.textContent();
      await shot('symbol-card');
      await page.mouse.down();
      await page.mouse.move(at(97, 25).x, at(97, 25).y, { steps: 3 });
      await page.waitForTimeout(800);
      const whileDragging = await placedCard.count();
      await page.mouse.up();
      await page.keyboard.press('Control+z');
      await page.keyboard.press('r');
      await page.mouse.move(at(110, 60).x, at(110, 60).y);
      await page.mouse.move(at(95, 25).x, at(95, 25).y);
      await page.waitForTimeout(800);
      const whileDrawing = await placedCard.count();
      await page.keyboard.press('v');
      check(
        'resting on a placed symbol shows its name and values in words; not at once, while dragging or while drawing',
        atOnce === 0 &&
          ['Infantry', 'Symbol set 10, code 121100', 'BATTALION/SQUADRON', 'A/11', '43 Mechbrig'].every((s) =>
            placedText.includes(s),
          ) &&
          whileDragging === 0 &&
          whileDrawing === 0,
        JSON.stringify({ atOnce, placedText, whileDragging, whileDrawing }),
      );

      await page.getByTestId('back-to-sheet').click();
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });
      const builtBox = await page.locator(`[data-object-id="${builtId}"]`).boundingBox();
      const notEditing = (await symFrame.getAttribute('data-editing')) === null;
      await page.mouse.move(builtBox.x + builtBox.width * 0.2 - 2, builtBox.y + builtBox.height / 2);
      await page.mouse.move(builtBox.x + builtBox.width * 0.2, builtBox.y + builtBox.height / 2);
      await placedCard.waitFor({ timeout: 3000 });
      await shot('symbol-card-sheet');
      check(
        'the card also shows on the sheet, in a sketch that is not being edited',
        notEditing && (await placedCard.textContent()).includes('43 Mechbrig'),
      );
      await page.mouse.move(5, 5);
      check(
        'the search text is kept when going from a sketch to the sheet',
        (await library.getByRole('searchbox').inputValue()) === '121100',
      );
      const fb = await symFrame.boundingBox();
      const inFrameIds = () =>
        symFrame
          .locator('[data-layer-id] [data-shape="symbol"]')
          .evaluateAll((e) => e.map((x) => x.dataset.objectId));
      const frameHad = await inFrameIds();
      await dragTile({ x: fb.x + 50 * mmPx, y: fb.y + 10 * mmPx });
      const sheetId = (await inFrameIds()).find((id) => !frameHad.includes(id));
      const onSheet = sheetId && (await stored(symSketch, sheetId));
      const frameEditing = (await symFrame.getAttribute('data-editing')) === 'true';
      const sheetSelected = (await selectedIds()).join() === sheetId;
      await shot('symbol-sheet');
      await page.keyboard.press('ArrowRight');
      const sheetMoved = await stored(symSketch, sheetId);
      check(
        'on the sheet, a symbol dragged into a frame lands there at the right mm, selected, and can be moved',
        near(onSheet?.x, 50, 0.6) &&
          near(onSheet?.y, 10, 0.6) &&
          frameEditing &&
          sheetSelected &&
          near(sheetMoved?.x, onSheet?.x + 1, 0.01),
        JSON.stringify({ x: onSheet?.x, y: onSheet?.y, frameEditing, sheetSelected }),
      );
      // Stage 4.6: a favourite, saved offline in this project and used in another one further down.
      const favorites = library.getByTestId('favorite');
      await designation.fill('B/17');
      await designation.press('Enter');
      await library.getByRole('button', { name: 'Save as favourite' }).click();
      const suggested = await library.getByLabel('Name of the favourite').inputValue();
      await library.getByLabel('Name of the favourite').fill('B Company');
      await page.keyboard.press('Enter');
      await favorites.first().waitFor({ timeout: 3000 });
      await favorites.first().scrollIntoViewIfNeeded();
      await shot('favourites');
      const savedAs = await favorites.allTextContents();

      const idsBefore43 = await inFrameIds();
      await page.reload();
      await page.waitForSelector(`[data-sketch-id="${symSketch}"] [data-symbol-state="drawn"]`, {
        timeout: 8000,
      });
      check(
        'offline after a reload, the placed symbols are still there and drawn',
        (await inFrameIds()).join() === idsBefore43.join() &&
          (await symFrame.locator('[data-layer-id] [data-symbol-state="drawn"]').count()) ===
            idsBefore43.length,
        `${idsBefore43.length} symbols`,
      );
      await favorites.first().waitFor({ timeout: 5000 });
      check(
        'offline, a symbol is saved as a favourite under a name and is still there after a reload',
        suggested === 'Infantry B/17' &&
          savedAs.length === 1 &&
          savedAs[0].includes('B Company') &&
          (await favorites.allTextContents()).join() === savedAs.join(),
        JSON.stringify({ suggested, savedAs }),
      );

      // ---- Stage 5.3: placing and editing lines and areas, full-size in a new sketch, still offline. ----
      await page.goto(page.url().replace(/\/sketch\/.*$/, ''));
      await page.getByRole('button', { name: '+ New sketch' }).click();
      const lineFrame = page.locator('[data-frame-id]').last();
      const lineSketch = await lineFrame.getAttribute('data-sketch-id');
      await page.getByRole('button', { name: 'Open full-size' }).click();
      await page.waitForSelector(`[data-testid="paper"][data-sketch-id="${lineSketch}"]`, { timeout: 5000 });
      const linePaper = page.getByTestId('paper');
      const lineBox = await linePaper.boundingBox();
      const lineMm = lineBox.width / Number(await linePaper.getAttribute('data-width-mm'));
      const lp = (x, y) => ({ x: lineBox.x + x * lineMm, y: lineBox.y + y * lineMm });
      const line_click = async (x, y) => {
        await page.mouse.click(lp(x, y).x, lp(x, y).y);
        await page.waitForTimeout(450); // two clicks in one place soon after each other are one
      };
      const line_graphics = page.getByTestId('graphics');
      const line_hint = () => page.getByTestId('tool-hint').textContent();
      const lineIds = () =>
        page
          .locator('[data-testid="paper"] [data-layer-id] [data-shape="graphic"]')
          .evaluateAll((els) => els.map((e) => e.dataset.objectId));
      const points = async (id) =>
        (await stored(lineSketch, id)).points.map((p) => [Math.round(p.x), Math.round(p.y)]);

      // The three parts of the left panel fold, and stay folded after a reload.
      const tools = page.getByTestId('tools');
      await tools.locator('summary').first().click();
      const toolsFolded = !(await tools.getByRole('toolbar').isVisible());
      await page.waitForTimeout(1500); // the new sketch is saved
      await page.reload();
      await page.waitForSelector('[data-testid="tools"]', { timeout: 8000 });
      const stayedFolded = !(await tools.getByRole('toolbar').isVisible());
      await tools.locator('summary').first().click();
      check(
        'offline, the drawing tools fold away and stay folded after a reload',
        toolsFolded && stayedFolded && (await tools.getByRole('toolbar').isVisible()),
        JSON.stringify({ toolsFolded, stayedFolded }),
      );
      // The help of a drawing tool is in a card over its button, not in the panel.
      const notInPanel = (await page.getByTestId('tool-hint').count()) === 0;
      await page.locator('[data-tool="rect"]').hover();
      const helpCard = page.getByTestId('hover-help');
      await helpCard.waitFor({ timeout: 3000 });
      const helpText = await helpCard.textContent();
      const helpBox = await helpCard.boundingBox();
      const toolsPanel = await page.getByTestId('panel-left').boundingBox();
      await shot('tool-help');
      await page.mouse.move(lp(50, 50).x, lp(50, 50).y);
      await helpCard.waitFor({ state: 'detached', timeout: 3000 });
      check(
        'resting on a drawing tool explains it in a card beside the panel',
        notInPanel &&
          helpText.includes('Shift makes a square') &&
          helpBox.x >= toolsPanel.x + toolsPanel.width,
        JSON.stringify({ notInPanel, helpText }),
      );
      await line_graphics.locator('summary').first().click();
      // Finding: the tree with drawn tiles, the search, and two graphics with the same name.
      const gTiles = page.getByTestId('graphic-tile');
      const gSearch = line_graphics.getByLabel('Search lines and areas');
      const pickGraphic = async (code) => {
        await gSearch.fill(code);
        await line_graphics.locator(`[data-nav="25:${code}"]`).click();
        await gSearch.fill('');
      };
      await page.getByTestId('graphic-list').scrollIntoViewIfNeeded(); // tiles are drawn once in view
      await page.waitForSelector('[data-testid="graphic-list"] [data-graphic-state="drawn"]', { timeout: 15000 });
      await shot('graphics-tree');
      await gSearch.fill('main attack');
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid="graphic-tile"] [data-graphic-state="drawn"]').length === 2,
        null,
        { timeout: 8000 },
      );
      const sameName = await gTiles.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      await gTiles.nth(1).hover();
      const gCard = page.getByTestId('symbol-card');
      await gCard.waitFor({ timeout: 3000 });
      const gCardText = await gCard.textContent();
      await shot('graphics-search');
      await gTiles.nth(1).click();
      const pickedName = await page.getByTestId('graphic-picked').textContent();
      await pickGraphic('140300');
      check(
        'offline, lines and areas are found with their pictures; two with one name are told apart; the card tells about one',
        sameName.join('|') ===
          'Main Attack (Direction of Attack) (140602)|Main Attack (Axis of Advance) (151403)' &&
          pickedName === 'Main Attack (Axis of Advance)' &&
          gCardText.includes('3 to 50') &&
          (await page.getByTestId('graphic-picked').textContent()) === 'Phase Line',
        JSON.stringify({ sameName, pickedName, gCardText }),
      );
      // Filled in before it is drawn.
      await line_graphics.getByLabel('Name (T) of the line or area').fill('Blue');
      await page.keyboard.press('Enter');
      await line_graphics.getByLabel('Status of the line or area').selectOption('1');
      await page.getByTestId('graphic-preview').scrollIntoViewIfNeeded();
      await shot('graphics-form');
      await line_graphics.getByRole('button', { name: 'Draw on sketch' }).click();
      const line_firstHint = await line_hint();
      await line_click(10, 20);
      const line_secondHint = await line_hint();
      await page.keyboard.press('Escape'); // drops the line in progress, keeps the tool
      const afterEsc = (await lineIds()).length;
      await line_click(10, 30);
      await line_click(25, 30);
      await page.mouse.move(lp(40, 30).x, lp(40, 30).y);
      const ghostLine = await page.getByTestId('graphic-ghost').locator('[data-graphic-state="drawn"]').count();
      await line_click(40, 45);
      await page.keyboard.press('Backspace');
      await line_click(40, 30);
      await page.keyboard.press('Enter');
      const [lineId, ...more] = await lineIds();
      const line_made = await stored(lineSketch, lineId);
      check(
        'offline, a phase line is placed point by point with a line_hint and a preview; Esc and Backspace take back, Enter finishes',
        line_firstHint.includes('Point 1: One end of the line.') &&
          line_secondHint.includes('Point 2:') &&
          afterEsc === 0 &&
          ghostLine === 1 &&
          more.length === 0 &&
          line_made?.kind === 'tacticalGraphic' &&
          line_made.sidc.entity === '140300' &&
          line_made.sidc.status === '1' &&
          line_made.modifiers.T === 'Blue' &&
          (await points(lineId)).join(' ') === '10,30 25,30 40,30',
        JSON.stringify({ line_firstHint, line_secondHint, afterEsc, ghostLine, points: line_made?.points }),
      );

      // Edit it with the Select tool.
      await page.keyboard.press('Escape');
      await page.mouse.click(lp(18, 30).x, lp(18, 30).y);
      const lineName = await page.getByTestId('graphic-name').textContent();
      const dots = await page.locator('[data-point]').count();
      const pluses = await page.locator('[data-add]').count();
      await press(lp(25, 30), lp(25, 40));
      const line_bent = await points(lineId);
      await page.keyboard.press('Control+z');
      const unbent = await points(lineId);
      // To 33, not 32.5: Firefox rounds the pointer to whole pixels, so a half lands either way.
      await press(lp(32.5, 30), lp(33, 20));
      const line_added = await points(lineId);
      await page.keyboard.press('Delete'); // the point that was just line_added
      const line_removed = await points(lineId);
      await page.getByRole('button', { name: 'Reverse direction' }).click();
      const line_turned = await points(lineId);
      await press(lp(13, 30), lp(13, 40)); // on the line, clear of its points and +
      const lineDragged = await points(lineId);
      await shot('line-selected');
      check(
        'a selected line shows its points; a point is moved, line_added and deleted, the line reversed and moved, one undo step each',
        lineName === 'Phase Line' &&
          dots === 3 &&
          pluses === 2 &&
          line_bent.join(' ') === '10,30 25,40 40,30' &&
          unbent.join(' ') === '10,30 25,30 40,30' &&
          line_added.join(' ') === '10,30 25,30 33,20 40,30' &&
          line_removed.join(' ') === unbent.join(' ') &&
          line_turned.join(' ') === '40,30 25,30 10,30' &&
          lineDragged.join(' ') === '40,40 25,40 10,40',
        JSON.stringify({ lineName, dots, pluses, line_bent, line_added, line_removed, line_turned, lineDragged }),
      );

      // An area, finished with a double-click; then a locked layer refuses both.
      await pickGraphic('150200');
      await line_graphics.getByLabel('Name (T) of the line or area').fill('');
      await page.keyboard.press('Enter');
      await line_graphics.getByRole('button', { name: 'Draw on sketch' }).click();
      await line_click(10, 55);
      await line_click(30, 55);
      await page.mouse.dblclick(lp(20, 65).x, lp(20, 65).y);
      const line_areaId = (await lineIds()).find((id) => id !== lineId);
      const line_areaMade = line_areaId ? await stored(lineSketch, line_areaId) : undefined;
      await page.getByRole('button', { name: '+ Layer' }).click();
      await page.getByRole('button', { name: 'Lock "Layer 1"' }).click();
      const line_lockedHint = await line_hint();
      await line_click(40, 55);
      const line_lockedPoints = await page.getByTestId('graphic-placer').getAttribute('data-points');
      await page.keyboard.press('Escape');
      await page.reload();
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid="paper"] [data-graphic-state="drawn"]').length === 2,
        null,
        { timeout: 15000 },
      );
      check(
        'an area is finished with a double-click; a locked layer refuses; both line_graphics are drawn after a reload',
        line_areaMade?.sidc.entity === '150200' &&
          line_areaMade.points.length === 3 &&
          line_lockedHint.includes('locked') &&
          line_lockedPoints === '0',
        JSON.stringify({ area: line_areaMade?.points?.length, line_lockedHint, line_lockedPoints }),
      );

      // Decision 53: a name for an assembly area, and "TAA" for "AA".
      await page.keyboard.press('v');
      await page.mouse.click(lp(20, 55).x, lp(20, 55).y); // on its top edge
      const nameField = page.getByLabel('Name (T) of the selected lines and areas');
      await nameField.fill('Raven');
      await nameField.press('Enter');
      await page.getByTestId('graphic-details').getByLabel('Tactical assembly area (TAA)').check();
      const areaTexts = page.locator(`[data-testid="paper"] [data-object-id="${line_areaId}"] text`);
      const written = await areaTexts.allTextContents();
      const [taaTop, nameTop] = await areaTexts.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
      const namedArea = await stored(lineSketch, line_areaId);
      await shot('area-named');
      await page.getByLabel('Identity of the selected lines and areas').selectOption('6');
      await page.getByLabel('Text height (mm) of the selected lines and areas').fill('5');
      await page.keyboard.press('Enter');
      const filledArea = await stored(lineSketch, line_areaId);
      const redArea = await page
        .locator(`[data-testid="paper"] [data-object-id="${line_areaId}"]`)
        .evaluate((el) => /#ff0000/i.test(el.innerHTML));
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      const restoredArea = await stored(lineSketch, line_areaId);
      check(
        'the fields of a placed area: identity (red when hostile) and text height, one undo step each',
        filledArea.sidc.standardIdentity === '6' &&
          filledArea.labelMm === 5 &&
          redArea &&
          restoredArea.sidc.standardIdentity === '3' &&
          restoredArea.labelMm === undefined,
        JSON.stringify({ id: filledArea.sidc.standardIdentity, mm: filledArea.labelMm, redArea }),
      );
      check(
        'an assembly area gets a name below its letters and is written as TAA; its code stays the same',
        written.join() === 'TAA,RAVEN' &&
          nameTop > taaTop &&
          namedArea.tactical === true &&
          namedArea.modifiers.T === 'Raven' &&
          namedArea.sidc.entity === '150200',
        JSON.stringify({ written, tactical: namedArea?.tactical, T: namedArea?.modifiers?.T }),
      );

      // Owner, 2026-12-22: the text of an area at its top, clear of the symbols inside.
      // The test area is small (20 by 10 mm): with 1 mm text the block has room to move up.
      const textTops = () => areaTexts.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
      await page.getByLabel('Text height (mm) of the selected lines and areas').fill('1');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(100);
      const [middleTop] = await textTops();
      await page.getByLabel('Text at the top of the selected lines and areas').check();
      await page.waitForTimeout(100);
      const [upTop] = await textTops();
      const topArea = await stored(lineSketch, line_areaId);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(100);
      const [backTop] = await textTops();
      const middleArea = await stored(lineSketch, line_areaId);
      await page.keyboard.press('Control+z');
      check(
        'the text of an area can stand at its top, one undo step',
        topArea.textTop === true &&
          upTop < middleTop - 1 &&
          middleArea.textTop === undefined &&
          Math.abs(backTop - middleTop) < 1,
        JSON.stringify({ middleTop, upTop, backTop, stored: topArea?.textTop }),
      );
      await page.keyboard.press('Escape');

      // Decision 50: a bend for the Line and Arrow tools, and a handle that changes it.
      await page.locator('[data-tool="arrow"]').click(); // the focus is still in Properties
      await page.getByLabel('Bend (degrees)').fill('90');
      await page.getByLabel('Bend (degrees)').press('Enter');
      await press(lp(55, 25), lp(85, 25));
      const arrowId = await page
        .locator('[data-testid="paper"] [data-layer-id] [data-shape="line"]')
        .first()
        .getAttribute('data-object-id');
      const curved = await stored(lineSketch, arrowId);
      const curvedPath = await page
        .locator(`[data-testid="paper"] [data-object-id="${arrowId}"] path`)
        .getAttribute('d');
      await page.keyboard.press('v');
      // The middle of a quarter circle over 30 mm lies 30 / 2 * tan(22.5°) = 6.2 mm from the straight line.
      await page.mouse.click(lp(70, 18.8).x, lp(70, 18.8).y);
      const handle = await page.getByTestId('bend-handle').boundingBox();
      const onHandle = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
      await press(onHandle, lp(70, 25));
      const straight = await stored(lineSketch, arrowId);
      await press(lp(70, 25), lp(70, 40));
      const other = await stored(lineSketch, arrowId);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      const back = await stored(lineSketch, arrowId);
      await shot('line-bent');
      check(
        'an arrow is drawn with a bend; its middle handle straightens it and bends it the other way, one undo step each',
        curved.bend === 90 &&
          curvedPath.includes('A') &&
          near(onHandle.y, lp(70, 18.8).y, 3) &&
          straight.bend === undefined &&
          other.bend < -90 &&
          back.bend === 90,
        JSON.stringify({ curved: curved.bend, straight: straight.bend, other: other.bend, back: back.bend }),
      );

      // Stage 5.4b: an axis of advance starts smooth; the switch; a favourite; the card over a placed one.
      await pickGraphic('151403');
      const smoothBox = line_graphics.getByLabel('Smooth of the line or area');
      const startsSmooth = await smoothBox.isChecked();
      await line_graphics.getByLabel('Name (T) of the line or area').fill('White');
      await page.keyboard.press('Enter');
      await line_graphics.getByRole('button', { name: 'Save as favourite' }).click();
      const gSuggested = await line_graphics.getByLabel('Name of the favourite').inputValue();
      await line_graphics.getByLabel('Name of the favourite').fill('Main axis');
      await page.keyboard.press('Enter');
      const gFavorites = page.getByTestId('graphic-favorite');
      await gFavorites.first().waitFor({ timeout: 3000 });
      await pickGraphic('140300');
      const phaseSmooth = await smoothBox.isChecked();
      await gFavorites.first().dblclick(); // picks it and starts drawing
      await page.mouse.move(lp(50, 50).x, lp(50, 50).y);
      for (const [x, y] of [[88, 42], [70, 40], [55, 60], [80, 48]]) await line_click(x, y);
      const beforeAxis = await lineIds();
      await page.keyboard.press('Enter');
      const axisId = (await lineIds()).find((id) => !beforeAxis.includes(id));
      const axisMade = await stored(lineSketch, axisId);
      const axisShape = page.locator(`[data-testid="paper"] [data-object-id="${axisId}"]`);
      const pathLength = () => axisShape.evaluate((el) => el.querySelector('path').getAttribute('d').length);
      const smoothLength = await pathLength();
      await page.keyboard.press('Escape');
      const tip = lp(88, 42);
      await page.mouse.move(tip.x + 30, tip.y - 60);
      await page.mouse.move(tip.x - 1, tip.y);
      const axisCard = page.getByTestId('placed-card');
      await axisCard.waitFor({ timeout: 3000 });
      const axisCardText = await axisCard.textContent();
      await shot('axis-smooth-card');
      await page.mouse.click(tip.x - 1, tip.y);
      await page.getByLabel('Smooth of the selected lines and areas').uncheck();
      const straightAxis = await stored(lineSketch, axisId);
      const straightLength = await pathLength();
      await page.keyboard.press('Control+z');
      const smoothAgain = await stored(lineSketch, axisId);
      await shot('axis-selected');
      await page.keyboard.press('Escape');
      await pickGraphic('140300'); // for the sheet, below
      check(
        'an axis of advance starts smooth and a phase line does not; the switch in the details is one undo step',
        startsSmooth &&
          !phaseSmooth &&
          axisMade?.smooth === true &&
          straightAxis.smooth === undefined &&
          smoothAgain.smooth === true &&
          smoothLength > 5 * straightLength,
        JSON.stringify({ startsSmooth, phaseSmooth, smoothLength, straightLength, made: axisMade?.smooth, off: straightAxis?.smooth, back: smoothAgain?.smooth }),
      );
      check(
        'offline, a line or area is saved as a favourite and drawn from it; the card over a placed one tells its values',
        gSuggested === 'Main Attack (Axis of Advance) White' &&
          axisMade?.sidc.entity === '151403' &&
          axisMade.modifiers.T === 'White' &&
          axisCardText.includes('Main Attack (Axis of Advance)') &&
          axisCardText.includes('White'),
        JSON.stringify({ gSuggested, entity: axisMade?.sidc.entity, axisCardText }),
      );

      // ---- Stage 9.6: a unit dropped on the attack arrow is attached to it and goes with it. ----
      await library.getByTestId('symbol-tile').scrollIntoViewIfNeeded();
      const unitTile = await library.getByTestId('symbol-tile').boundingBox();
      const dropAt = lp(63, 49);
      await page.mouse.move(unitTile.x + unitTile.width / 2, unitTile.y + unitTile.height / 2);
      await page.mouse.down();
      await page.mouse.move(unitTile.x + unitTile.width / 2 + 20, unitTile.y + unitTile.height / 2, { steps: 3 });
      await page.waitForTimeout(100); // the workspace switches the symbol tool on
      await page.mouse.move(dropAt.x - 20, dropAt.y - 10, { steps: 5 });
      await page.mouse.move(dropAt.x, dropAt.y, { steps: 3 });
      await page.mouse.up();
      const unitShape = page.locator('[data-testid="paper"] [data-layer-id] [data-shape="symbol"]').last();
      await unitShape.waitFor({ timeout: 3000 });
      const unitId = await unitShape.getAttribute('data-object-id');
      const attachedNote = await details.getByTestId('attached').textContent({ timeout: 3000 }).catch(() => '');
      const unit0 = await stored(lineSketch, unitId);
      await shot('attached');
      await details.getByRole('button', { name: 'Detach' }).click();
      const detached = await stored(lineSketch, unitId);
      await details.getByRole('button', { name: 'Attach to arrow' }).click();
      const reattached = await stored(lineSketch, unitId);
      check(
        'offline, a unit dropped on an attack arrow is attached to it; it can be detached and attached again in place',
        attachedNote.includes('Main Attack (Axis of Advance)') &&
          unit0.attach?.to === axisId &&
          detached.attach === undefined &&
          JSON.stringify(reattached) === JSON.stringify(unit0),
        JSON.stringify({ attachedNote, attach: unit0?.attach, detached: detached?.attach, again: reattached?.attach }),
      );
      // The arrow is dragged by its line, then by its tip; the unit goes with both.
      await page.mouse.click(lp(5, 5).x, lp(5, 5).y);
      const [onLine, there] = [{ x: tip.x - 1, y: tip.y }, { x: tip.x - 1, y: tip.y - 12 * lineMm }];
      await page.mouse.move(onLine.x, onLine.y);
      await page.mouse.down();
      await page.mouse.move(there.x, there.y, { steps: 6 });
      const liftedToo = await page.locator(`.sketch-drag-layer [data-object-id="${unitId}"]`).count();
      await page.mouse.up();
      const unitMoved = await stored(lineSketch, unitId);
      await press(lp(88, 30), lp(88, 12));
      const unitBent = await stored(lineSketch, unitId);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      const unitBack = await stored(lineSketch, unitId);
      check(
        'an attached unit moves with its arrow, also while it is dragged, and with one of its points; one undo step each',
        liftedToo === 1 &&
          near(unitMoved.x, unit0.x, 0.1) &&
          near(unitMoved.y, unit0.y - 12, 0.6) &&
          Math.hypot(unitBent.x - unitMoved.x, unitBent.y - unitMoved.y) > 0.5 &&
          JSON.stringify(unitBack) === JSON.stringify(unit0),
        JSON.stringify({ liftedToo, from: [unit0.x, unit0.y], moved: [unitMoved.x, unitMoved.y], bent: [unitBent.x, unitBent.y], back: [unitBack.x, unitBack.y] }),
      );
      // Deleting the arrow asks first.
      await page.keyboard.press('Escape'); // the point, then the selection
      await page.keyboard.press('Escape');
      await page.mouse.click(onLine.x, onLine.y);
      const both = () => page.locator(`[data-testid="paper"] [data-object-id="${unitId}"], [data-testid="paper"] [data-object-id="${axisId}"]`).count();
      await page.keyboard.press('Delete');
      const question = page.locator('dialog[open]');
      const asked = await question.textContent({ timeout: 3000 }).catch(() => '');
      await page.keyboard.press('Escape');
      const [closedByEsc, kept2] = [(await question.count()) === 0, await both()];
      await page.waitForTimeout(200); // keys do nothing until the question has gone
      await page.keyboard.press('Delete');
      await question.getByRole('button', { name: 'Delete' }).click();
      const gone2 = await both();
      await page.keyboard.press('Control+z');
      const back2 = await both();
      check(
        'deleting an arrow with a unit attached asks, says how many, and deletes both; Escape keeps them, undo brings them back',
        asked.includes('1 symbol is attached') && closedByEsc && kept2 === 2 && gone2 === 0 && back2 === 2,
        JSON.stringify({ asked, closedByEsc, kept2, gone2, back2 }),
      );
      await page.keyboard.press('Escape');

      // On the sheet: the tool draws straight into a frame.
      await page.getByTestId('back-to-sheet').click();
      const onSheetFrame = page.locator(`[data-sketch-id="${lineSketch}"][data-frame-id]`);
      await onSheetFrame.waitFor({ timeout: 5000 });
      // Still open: the panel remembers which parts are folded.
      const stillOpen = await page.getByTestId('graphics').locator('details').first().evaluate((d) => d.open);
      await page.getByTestId('graphics').getByRole('button', { name: 'Draw on sketch' }).click();
      const line_frameRect = await onSheetFrame.boundingBox();
      const line_sheetMm = await page
        .getByTestId('paper')
        .evaluate((el) => el.getBoundingClientRect().width / Number(el.dataset.widthMm));
      for (const [x, y] of [[5, 5], [20, 5]]) {
        await page.mouse.click(line_frameRect.x + x * line_sheetMm, line_frameRect.y + y * line_sheetMm);
        await page.waitForTimeout(450);
      }
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);
      const keptFavorite = await page.getByTestId('graphic-favorite').count();
      check(
        'on the sheet, a line is drawn straight into a frame',
        stillOpen &&
          keptFavorite === 1 &&
          (await onSheetFrame.locator('[data-shape="graphic"]').count()) === 4,
        JSON.stringify({ stillOpen, keptFavorite, n: await onSheetFrame.locator('[data-shape="graphic"]').count() }),
      );
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export').click();
      const [attachDownload] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        page.getByTestId('export-submit').click(),
      ]);
      attachFile = { path: path.join(repo, `out/e2e-${kind}-attached.endstate`), unit: unit0 };
      await attachDownload.saveAs(attachFile.path);
      // Decision 52 on the sheet: a text is turned in its frame, edited while turned, and kept.
      const onFrame = (x, y) => ({ x: line_frameRect.x + x * line_sheetMm, y: line_frameRect.y + y * line_sheetMm });
      await page.locator('[data-tool="text"]').click();
      await page.mouse.click(onFrame(40, 40).x, onFrame(40, 40).y);
      await page.keyboard.type('Objective');
      await page.keyboard.press('Control+Enter');
      const turnText = onSheetFrame.locator('[data-layer-id] [data-shape="text"]').last();
      await turnText.waitFor({ timeout: 3000 });
      const turnTextId = await turnText.getAttribute('data-object-id');
      const textBox = await turnText.boundingBox();
      await page.keyboard.press('v');
      await page.mouse.click(textBox.x + textBox.width / 2, textBox.y + textBox.height / 2);
      const tg = await page.getByTestId('turn-handle').boundingBox();
      const tc = { x: textBox.x + textBox.width / 2, y: textBox.y + textBox.height / 2 };
      const reach = tc.y - (tg.y + tg.height / 2);
      await page.keyboard.down('Shift');
      await press({ x: tc.x, y: tc.y - reach }, { x: tc.x + reach, y: tc.y });
      await page.keyboard.up('Shift');
      const turnedText = await stored(lineSketch, turnTextId);
      await page.mouse.dblclick(tc.x, tc.y);
      const typing = await page.locator('.sketch-page__text-input').boundingBox();
      await shot('text-turned-editing');
      await page.keyboard.press('Control+a');
      await page.keyboard.type('Objective A');
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(1500);
      await page.reload();
      await onSheetFrame.waitFor({ timeout: 8000 });
      const keptText = await stored(lineSketch, turnTextId);
      const turnedAttr = await onSheetFrame
        .locator(`[data-layer-id] [data-object-id="${turnTextId}"]`)
        .first()
        .getAttribute('transform');
      check(
        'on the sheet, a text is turned in its frame, typed in while turned, and kept after a reload',
        turnedText.rotation === 90 &&
          typing.height > typing.width &&
          keptText.rotation === 90 &&
          keptText.text === 'Objective A' &&
          turnedAttr?.startsWith('rotate(90'),
        JSON.stringify({ turned: turnedText.rotation, typing, kept: keptText.rotation, text: keptText.text, turnedAttr }),
      );
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.context().setOffline(false);
    }

    // ---- Stage 6.1: phases, offline, in the second project. ----
    {
      await page.context().setOffline(true);
      await page.goto(created[1]);
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 8000 });
      const panel = page.getByTestId('phases');
      const details = page.getByTestId('phase-details');
      const props = page.getByTestId('properties');
      const names = () => panel.locator('.plan-row__name').allTextContents();
      const times = () => panel.locator('.plan-row__time').allTextContents();
      const row = (name) => panel.getByRole('button', { name: new RegExp(`^${name}`) });
      const shot = async (name) => {
        if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-${name}.png`) });
      };
      for (let i = 0; i < 3; i++) await panel.getByRole('button', { name: '+ Phase' }).click();
      await row('Phase 1').click();
      await details.getByLabel('Phase name').fill('Verplaatsing');
      await details.getByLabel('Description').fill('Naar de brug');
      // Typed with the keyboard only; a date without a time is 0000, then a time of four digits.
      const onlyStart =
        (await details.getByLabel('End date').count()) === 0 &&
        (await details.getByRole('group', { name: /colour/i }).count()) === 0;
      await details.getByLabel('Start date').click();
      await page.keyboard.type('17-12-2026');
      await page.keyboard.press('Tab');
      const noTime = await details.getByLabel('Start time').inputValue();
      await page.keyboard.press('Control+A');
      await page.keyboard.type('0600');
      // A press on the sheet takes the fields away: what was typed last is still kept.
      await page.locator('[data-block-id="opdracht"]').click();
      check(
        'phases: added, named and given a start only (no end, no colour); 0600 is accepted, a date alone is 0000',
        (await names()).join() === 'Verplaatsing,Phase 2,Phase 3' &&
          onlyStart &&
          noTime === '0000' &&
          (await times())[0] === '17-12-2026 0600',
        JSON.stringify({ names: await names(), onlyStart, noTime, time: (await times())[0] }),
      );

      await row('Verplaatsing').click();
      const kept = await details.getByLabel('Description').inputValue();
      await details.getByLabel('Start time').fill('2500');
      await page.keyboard.press('Enter');
      const refused = (await details.getByRole('alert').textContent()) ?? '';
      const notStored = (await times())[0];
      await details.getByLabel('Start time').click();
      await page.keyboard.press('Escape');
      check(
        'phases: a time that cannot be read is refused with a message, and Esc takes it back',
        kept === 'Naar de brug' &&
          refused.includes('0000 to 2359') &&
          notStored === '17-12-2026 0600' &&
          (await details.getByRole('alert').count()) === 0 &&
          (await details.getByLabel('Start time').inputValue()) === '0600',
        refused,
      );

      // Reorder: keys, then by dragging; each is one undo step.
      await row('Phase 3').click();
      await page.keyboard.press('Alt+ArrowUp');
      await page.keyboard.press('Alt+ArrowUp');
      const byKeys = (await names()).join();
      await panel.locator('[data-plan-id]').first().dragTo(panel.locator('[data-plan-id]').last(), {
        targetPosition: { x: 60, y: 30 },
      });
      const byDrag = (await names()).join();
      await page.getByRole('button', { name: 'Undo' }).click();
      check(
        'phases: reordered with the keys and by dragging, one undo step each',
        byKeys === 'Phase 3,Verplaatsing,Phase 2' &&
          byDrag === 'Verplaatsing,Phase 2,Phase 3' &&
          (await names()).join() === byKeys,
        JSON.stringify({ byKeys, byDrag, undone: await names() }),
      );

      // Link a new sketch from the phase, then a second phase from the sketch itself.
      await page.getByRole('button', { name: '+ New sketch' }).click();
      await props.getByLabel('Verplaatsing').check();
      await shot('phases-sketch');
      await row('Phase 2').click();
      await details.getByLabel('Sketch 1').check();
      await shot('phases');
      // Opened full-size, the sketch shows both too.
      await page.getByRole('button', { name: 'Open sketch "Sketch 1" full-size' }).click();
      await page.waitForSelector('[data-testid="paper"][data-sketch-id]', { timeout: 5000 });
      const fullSize = [
        await props.getByLabel('Verplaatsing').isChecked(),
        await props.getByLabel('Phase 2').isChecked(),
        await props.getByLabel('Phase 3').isChecked(),
      ];
      await page.getByTestId('back-to-sheet').click();
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 5000 });
      check(
        'phases: a sketch is linked to two phases, from the phase and from the sketch, also full-size',
        fullSize.join() === 'true,true,false',
        fullSize.join(),
      );

      // Picking a phase with a drawing tool on: its details show, not the style for new objects.
      await page.keyboard.press('l');
      await row('Phase 2').click();
      const detailsShown = (await details.count()) === 1;
      await panel.getByRole('button', { name: 'Duplicate' }).click();
      const duplicated = (await names()).join();
      const copyLinked = await details.getByLabel('Sketch 1').isChecked();
      await row('Phase 2').first().focus();
      await page.keyboard.press('Delete');
      const question = (await page.locator('dialog[open]').textContent()) ?? '';
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      const afterDelete = (await names()).join();
      const focused = await page.evaluate(() => document.activeElement?.textContent ?? '');
      await page.keyboard.press('Control+z');
      await row('Phase 2').first().click();
      check(
        'phases: a copy has no links; deleting says what is linked, keeps the sketch, and undo restores the link',
        detailsShown &&
          duplicated === 'Phase 3,Verplaatsing,Phase 2,Phase 2 copy' &&
          !copyLinked &&
          question.includes('1 sketch') &&
          afterDelete === 'Phase 3,Verplaatsing,Phase 2 copy' &&
          focused.startsWith('Phase 2 copy') &&
          (await page.getByTestId('sketch-list').getByRole('button', { name: 'Sketch 1', exact: true }).count()) === 1 &&
          (await details.getByLabel('Sketch 1').isChecked()),
        JSON.stringify({ detailsShown, duplicated, copyLinked, afterDelete, focused }),
      );

      await page.waitForTimeout(1500);
      await page.reload();
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 8000 });
      const reloaded = { names: (await names()).join(), time: (await times())[1] };
      await row('Phase 2').first().click();
      check(
        'phases: order, start times and links are kept after an offline reload',
        reloaded.names === 'Phase 3,Verplaatsing,Phase 2,Phase 2 copy' &&
          reloaded.time === '17-12-2026 0600' &&
          (await details.getByLabel('Sketch 1').isChecked()),
        JSON.stringify(reloaded),
      );
      await page.context().setOffline(false);
    }

    // ---- Stage 6.2: tasks and their table on the sheet, offline, in the same project. ----
    {
      await page.context().setOffline(true);
      const panel = page.getByTestId('tasks');
      const details = page.getByTestId('task-details');
      const props = page.getByTestId('properties');
      const table = page.getByTestId('task-table');
      const names = async () => (await panel.locator('.plan-row__name').allTextContents()).join();
      const row = (name) => panel.getByRole('button', { name: new RegExp(`^${name}`) });
      const cells = () =>
        table.locator('[data-task-id]').evaluateAll((rows) =>
          rows.map((r) => [...r.children].map((c) => c.textContent.replaceAll('\u00a0', ' '))),
        );
      const shot = async (name) => {
        if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-${name}.png`) });
      };
      for (let i = 0; i < 3; i++) await panel.getByRole('button', { name: '+ Task' }).click();
      await row('Task 1').click();
      await details.getByLabel('Task name').fill('Verken de route naar de brug');
      await details.getByLabel('Description').fill('Let op mijnen');
      await details.getByLabel('Unit or person').fill('A-Cie');
      // Real keys: fill() types before the app has taken in that the field before it was left.
      for (const [name, text] of [
        ['Start date', '17-12-2026'],
        ['Start time', '0500'],
      ]) {
        await details.getByLabel(name).click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type(text);
      }
      await page.keyboard.press('Tab');
      await details.getByLabel('Phase', { exact: true }).selectOption({ label: 'Verplaatsing' });
      await details.getByLabel('Sketch', { exact: true }).selectOption({ label: 'Sketch 1' });
      const outside = (await details.getByTestId('task-outside').textContent()) ?? '';
      const first = (await cells())[0];
      await shot('tasks');
      check(
        'tasks: all fields are filled in (start only), the table shows the start, and a task starting before its phase gets a note',
        first?.join('|') === '1|Verken de route naar de brug|A-Cie|17-12-2026 0500|Verplaatsing' &&
          (await details.getByLabel('End date').count()) === 0 &&
          outside.includes('"Verplaatsing" (From 17-12-2026 0600)'),
        JSON.stringify({ first, outside }),
      );

      // Nothing of the text is wider than its cell, with the real font.
      const tooWide = await table.locator('.sheet-table__cell').evaluateAll(
        (all) => all.filter((c) => c.scrollWidth > c.clientWidth + 1).length,
      );
      check('tasks: the text in the table fits its cells', tooWide === 0, String(tooWide));

      await row('Task 3').click();
      await page.keyboard.press('Alt+ArrowUp');
      await page.keyboard.press('Alt+ArrowUp');
      const byKeys = await names();
      const numbered = (await cells()).map((c) => c.slice(0, 2).join(' ')).join();
      await panel.locator('[data-plan-id]').first().dragTo(panel.locator('[data-plan-id]').last(), {
        targetPosition: { x: 60, y: 30 },
      });
      const byDrag = await names();
      check(
        'tasks: reordered with the keys and by dragging; the numbers on the sheet follow',
        byKeys === 'Task 3,Verken de route naar de brug,Task 2' &&
          numbered === '1 Task 3,2 Verken de route naar de brug,3 Task 2' &&
          byDrag === 'Verken de route naar de brug,Task 2,Task 3',
        JSON.stringify({ byKeys, numbered, byDrag }),
      );

      // A press on a row selects the task, also while its name is being typed in a field.
      await table.getByRole('row', { name: /Task 2/ }).click();
      const picked = await details.getByLabel('Task name').inputValue();
      await details.getByLabel('Task name').fill('Beveilig de brug');
      await table.getByRole('row', { name: /Task 3/ }).click();
      check(
        'tasks: a press on a row of the table selects that task, and keeps what was being typed',
        picked === 'Task 2' &&
          (await details.getByLabel('Task name').inputValue()) === 'Task 3' &&
          (await names()) === 'Verken de route naar de brug,Beveilig de brug,Task 3',
        picked,
      );

      await row('Task 3').focus();
      await page.keyboard.press('Delete');
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      const afterDelete = await names();
      await page.keyboard.press('Control+z');
      const undone = await names();
      check(
        'tasks: deleted after a question, and undo brings the task back',
        afterDelete === 'Verken de route naar de brug,Beveilig de brug' && undone === `${afterDelete},Task 3`,
        JSON.stringify({ afterDelete, undone }),
      );

      // Deleting the phase keeps the task and empties its cell.
      const phases = page.getByTestId('phases');
      await phases.getByRole('button', { name: /^Verplaatsing/ }).focus();
      await page.keyboard.press('Delete');
      const question = (await page.locator('dialog[open]').textContent()) ?? '';
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      const unlinked = (await cells())[0]?.[4];
      await page.keyboard.press('Control+z');
      check(
        'tasks: deleting the phase names the task in the question and only removes the link',
        question.includes('1 task') && unlinked === '' && (await cells())[0]?.[4] === 'Verplaatsing',
        JSON.stringify({ question, unlinked }),
      );

      // A heading is renamed in the properties of the block.
      await page.locator('[data-block-id="deeltaken"] .sheet-label').click();
      await props.getByLabel('Column heading "Wie"').fill('Eenheid');
      await page.keyboard.press('Enter');
      const heading = await table.getByRole('columnheader').allTextContents();

      // A full block: smaller text first, then whole rows are left out and counted.
      for (let i = 0; i < 12; i++) await panel.getByRole('button', { name: '+ Task' }).click();
      const shown = (await cells()).length;
      const mark = (await page.getByTestId('tasks-missing').textContent()) ?? '';
      const size = Number(await table.getAttribute('data-size-mm'));
      // 7 pt on A4; larger paper scales it by its short side over 210 mm (decision 65).
      const textK = await page.evaluate(() => {
        const p = document.querySelector('[data-testid="paper"]');
        return Math.max(1, Math.min(Number(p.dataset.widthMm), Number(p.dataset.heightMm)) / 210);
      });
      const inside = await table.evaluate((el) => {
        const bottom = el.getBoundingClientRect().bottom;
        return [...el.querySelectorAll('[data-task-id]')].every((r) => r.getBoundingClientRect().bottom <= bottom + 0.5);
      });
      await page.locator('[data-block-id="deeltaken"] .sheet-label').click();
      const inProps = (await page.getByTestId('props-tasks-missing').textContent()) ?? '';
      await shot('tasks-full');
      if (process.env.E2E_SHOTS) {
        await page.getByLabel('Zoom').selectOption('2');
        await table.scrollIntoViewIfNeeded();
        await shot('tasks-zoomed');
        await page.getByLabel('Zoom').selectOption('fit');
      }
      check(
        'tasks: a heading is renamed; a full block uses its smallest text (7 pt on A4, scaled with the paper), leaves out whole rows and says how many',
        heading.join() === 'Nr,Deeltaak,Eenheid,Tijd,Fase' &&
          shown > 0 &&
          inside &&
          Math.abs(size * (72 / 25.4) - 7 * textK) < 0.01 &&
          mark === `${15 - shown} tasks do not fit` &&
          inProps.startsWith(`${15 - shown} tasks`),
        JSON.stringify({ heading, shown, size, textK, mark, inProps, inside }),
      );

      await page.waitForTimeout(1500);
      await page.reload();
      await page.waitForSelector('[data-block-id="operatieschets"]', { timeout: 8000 });
      const back = (await cells())[0];
      await row('Verken').click();
      check(
        'tasks: order, fields, links and headings are kept after an offline reload',
        back?.join('|') === '1|Verken de route naar de brug|A-Cie|17-12-2026 0500|Verplaatsing' &&
          (await panel.locator('[data-plan-id]').count()) === 15 &&
          (await details.getByLabel('Description').inputValue()) === 'Let op mijnen' &&
          (await details.getByLabel('Sketch', { exact: true }).locator('option:checked').textContent()) === 'Sketch 1' &&
          (await table.getByRole('columnheader').allTextContents())[2] === 'Eenheid',
        JSON.stringify(back),
      );
      await page.context().setOffline(false);
    }

    // ---- Decision 60 (stage R1): the timeline editor and the bottom panel are gone. ----
    {
      const workspace = await page.locator('.workspace').boundingBox();
      const canvas = await page.locator('.ws-canvas').boundingBox();
      check(
        'no timeline editor and no bottom panel: the sheet gets the whole height',
        (await page.getByTestId('panel-bottom').count()) === 0 &&
          (await page.getByRole('button', { name: '+ Milestone' }).count()) === 0 &&
          Math.abs(workspace.y + workspace.height - (canvas.y + canvas.height)) < 2,
        JSON.stringify({ workspace, canvas }),
      );
    }

    // ---- Stage R2 (decision 60): phase lines on the sheet, offline, in the same project. ----
    {
      await page.context().setOffline(true);
      const panel = page.getByTestId('phases');
      const details = page.getByTestId('phase-details');
      const lineField = page.getByTestId('phase-line').getByLabel('End line (mm from the left)');
      const row = (name) => panel.getByRole('button', { name: new RegExp(`^${name}`) }).first();
      const names = async () => (await panel.locator('.plan-row__name').allTextContents()).join();
      const ats = () => page.locator('[data-phase-line]').evaluateAll((els) => els.map((e) => Number(e.dataset.at)));
      const columns = () =>
        page
          .locator('[data-phase-column]')
          .evaluateAll((els) => els.map((e) => e.textContent.replaceAll('\u00a0', ' ').replace('\u2002', '  ')));
      const line = (i) => page.locator('[data-phase-line]').nth(i);
      const rising = (xs) => xs.every((x, i) => i === 0 || x > xs[i - 1]);
      const shot = async (name) => {
        if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-${name}.png`) });
      };

      // One line and one column per phase, in the order of the list, from the Tijdlijn to Opgedragen deeltaken.
      const box = async (sel) => page.locator(sel).boundingBox();
      const [first, tijdlijn, deeltaken] = [
        await line(0).boundingBox(),
        await box('[data-block-id="tijdlijn"]'),
        await box('[data-block-id="deeltaken"]'),
      ];
      const start = await ats();
      const cols = await columns();
      await shot('phase-lines');
      check(
        'phase lines: one per phase, in list order, from the top of the Tijdlijn down to Opgedragen deeltaken',
        start.length === 4 &&
          rising(start) &&
          cols.length === 4 &&
          (await names()) === 'Phase 3,Verplaatsing,Phase 2,Phase 2 copy' &&
          cols[0] === 'Phase 3' &&
          cols[1] === 'Verplaatsing  17-12-2026 0600' &&
          Math.abs(first.y - tijdlijn.y) < 2 &&
          Math.abs(first.y + first.height - deeltaken.y) < 2,
        JSON.stringify({ start, cols, first, tijdlijn, deeltaken }),
      );

      // A press on a line selects its phase; a drag moves it, as one undo step.
      const b = await line(1).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + 10);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 - 40, b.y + 10, { steps: 5 });
      await page.mouse.up();
      const dragged = await ats();
      const selected = await details.getByLabel('Phase name').inputValue();
      await page.getByRole('button', { name: 'Undo' }).click();
      const undone = await ats();
      check(
        'phase lines: a press selects the phase, a drag moves its line, and one undo puts it back',
        selected === 'Verplaatsing' &&
          dragged[1] < start[1] - 0.02 &&
          dragged[0] === start[0] &&
          undone.join() === start.join(),
        JSON.stringify({ selected, dragged, undone }),
      );

      // Arrow keys: 1 mm, with Shift 10 mm. A drag never passes the next line.
      await line(1).focus();
      const mm0 = Number(await lineField.inputValue());
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+ArrowRight');
      const mm1 = Number(await lineField.inputValue());
      const c = await line(1).boundingBox();
      await page.mouse.move(c.x + c.width / 2, c.y + 10);
      await page.mouse.down();
      // To the right edge of the page, not past it (Firefox).
      await page.mouse.move(page.viewportSize().width - 2, c.y + 10, { steps: 5 });
      await page.mouse.up();
      const stopped = await ats();
      check(
        'phase lines: arrow keys move 1 mm, Shift+arrow 10 mm, and a drag stops before the next line',
        Math.abs(mm1 - mm0 - 11) < 0.15 && stopped[1] < stopped[2] && stopped[2] === start[2],
        JSON.stringify({ mm0, mm1, stopped }),
      );

      // Typed in Properties: refused when it is not a number, clamped by the neighbours.
      await lineField.fill('x');
      await page.keyboard.press('Enter');
      const refused = (await page.getByTestId('phase-line').getByRole('alert').count()) === 1;
      await lineField.fill('10');
      await page.keyboard.press('Enter');
      const typed = await ats();
      check(
        'phase lines: a position typed in Properties is used, kept after the line before it, and text is refused',
        refused && typed[1] > typed[0] && typed[1] < stopped[1],
        JSON.stringify({ refused, typed }),
      );

      // Reordering moves the names to other columns; the lines stay. Deleting a phase removes its line.
      const placed = await ats();
      await row('Phase 2 copy').click();
      await page.keyboard.press('Alt+ArrowUp');
      const reordered = { at: await ats(), cols: await columns() };
      await panel.getByRole('button', { name: 'Delete', exact: true }).click();
      if (await page.locator('dialog[open]').count()) {
        await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      }
      const deleted = await ats();
      await page.keyboard.press('Control+z');
      check(
        'phase lines: reordering keeps the lines where they are, deleting a phase removes its line, undo brings it back',
        reordered.at.join() === placed.join() &&
          reordered.cols[2] === 'Phase 2 copy' &&
          deleted.length === 3 &&
          deleted.join() === [placed[0], placed[1], placed[3]].join() &&
          (await ats()).join() === placed.join(),
        JSON.stringify({ placed, reordered, deleted }),
      );

      await page.waitForTimeout(1500);
      await page.reload();
      await page.waitForSelector('[data-phase-line]', { timeout: 8000 });
      const reloaded = { at: await ats(), cols: await columns() };
      check(
        'phase lines: positions and columns are kept after an offline reload',
        reloaded.at.join() === placed.join() && reloaded.cols[2] === 'Phase 2 copy' && reloaded.cols.length === 4,
        JSON.stringify(reloaded),
      );

      // Decision 61: a start of only a time, without a date, in the list and on the sheet.
      await row('Phase 3').click();
      await details.getByLabel('Start time').click();
      await page.keyboard.type('0500');
      await page.keyboard.press('Tab');
      const timeOnly = {
        alert: await details.getByRole('alert').count(),
        list: await panel.locator('.plan-row__time').first().textContent(),
        column: (await columns())[0],
      };
      check(
        'phases: a time without a date is accepted, and shown as 0500 in the list and in its Tijdlijn column',
        timeOnly.alert === 0 && timeOnly.list === '0500' && timeOnly.column === 'Phase 3  0500',
        JSON.stringify(timeOnly),
      );
      // Let that change be saved before the next project is opened.
      await page.waitForTimeout(1500);

      // ---- Stage 8.1: export the sheet and one sketch as SVG, offline, and compare with the screen. ----
      // Text that wraps, with a typed line break and a word wider than the block, so the comparison
      // below also covers wrapping.
      await page.getByTestId('text-opdracht').fill(
        'Beveilig de brug over het kanaal bij Noord en houd deze open voor eigen troepen tot de aflossing. ' +
          'Uiterlijk 1700 gereed.\nVerbindingsofficiersvergaderingsruimtereserveringssysteembeheerder ' +
          'meldt zich bij de staf. '.repeat(4),
      );
      const paperBox = await page.getByTestId('paper').boundingBox();
      // Nothing selected and no hover: a press on the paper's margin clears the selection.
      await page.mouse.click(paperBox.x + 3, paperBox.y + 3);
      /** Exports through "Export sheet or sketch…": what (or the dialog's own choice) in a format. */
      const pictureExport = async (format, what, options = {}) => {
        await page.getByRole('button', { name: /^Project/ }).click();
        await page.getByTestId('menu-export-picture').click();
        await page.getByTestId('picture-format').selectOption(format);
        if (what) await page.getByTestId(`picture-${what}`).check();
        if (options.dpi) await page.getByTestId('picture-dpi').selectOption(String(options.dpi));
        if (options.quality) await page.getByTestId('picture-quality').selectOption(String(options.quality));
        const [file] = await Promise.all([
          page.waitForEvent('download', { timeout: 30000 }),
          page.getByTestId('picture-submit').click(),
        ]);
        const target = path.join(repo, `out/e2e-${kind}-${what ?? 'default'}.${format}`);
        await file.saveAs(target);
        const bytes = fs.readFileSync(target);
        return { name: file.suggestedFilename(), text: bytes.toString('latin1'), bytes };
      };
      const svgExport = (what) => pictureExport('svg', what);

      // ---- Stage 9.5: text that does not fit its block is marked on screen, not in the export. ----
      const opdrachtBox = page.getByTestId('text-opdracht');
      const longEnough = await opdrachtBox.inputValue();
      const cutState = () =>
        opdrachtBox.evaluate((el) => ({
          marked: el.classList.contains('sheet-text--overflow'),
          outline: getComputedStyle(el).outlineStyle,
          scrolled: el.scrollTop,
          title: el.title,
        }));
      await opdrachtBox.fill('Een regel tekst.\n'.repeat(40) + 'Slot.');
      await page.mouse.click(paperBox.x + 3, paperBox.y + 3);
      const cutMarked = await cutState();
      const cutSvg = await svgExport('sheet');
      await opdrachtBox.click();
      const cutProps = await page.getByTestId('props-text-cut').textContent({ timeout: 3000 }).catch(() => '');
      if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-text-cut.png`) });
      await opdrachtBox.fill('Kort.');
      await page.mouse.click(paperBox.x + 3, paperBox.y + 3);
      const cutGone = await cutState();
      await opdrachtBox.fill(longEnough);
      await page.mouse.click(paperBox.x + 3, paperBox.y + 3);
      check(
        'text that does not fit (9.5): a dashed mark and a line in Properties, the text shows from its start, no mark in the export, and none when it fits',
        cutMarked.marked &&
          cutMarked.outline === 'dashed' &&
          cutMarked.scrolled === 0 &&
          cutMarked.title !== '' &&
          cutProps.includes('does not fit') &&
          cutSvg.text.includes('Een regel tekst.') &&
          !/e0a526|224, ?165, ?38/i.test(cutSvg.text) &&
          !cutGone.marked &&
          cutGone.title === '',
        JSON.stringify({ cutMarked, cutProps, cutGone }),
      );

      const sheetSvg = await svgExport('sheet');
      const paperMm = await page
        .getByTestId('paper')
        .evaluate((el) => ({ w: el.dataset.widthMm, h: el.dataset.heightMm }));
      const sheetHead = sheetSvg.text.slice(0, sheetSvg.text.indexOf('>', sheetSvg.text.indexOf('<svg')) + 1);
      check(
        'export SVG (8.1): the sheet, offline, at the paper size in mm, with its fonts embedded and no app attributes',
        /^.+ \d{2}-\d{2}-\d{4}\.svg$/.test(sheetSvg.name) &&
          sheetHead.includes(`width="${paperMm.w}mm"`) &&
          sheetHead.includes(`height="${paperMm.h}mm"`) &&
          sheetHead.includes(`viewBox="0 0 ${paperMm.w} ${paperMm.h}"`) &&
          /@font-face\{font-family:'Roboto';font-weight:700/.test(sheetSvg.text) &&
          sheetSvg.text.includes('data:font/woff2;base64,') &&
          !/\sdata-[a-z-]+=/.test(sheetSvg.text) &&
          (await page.locator('dialog[open]').count()) === 0,
        `${sheetSvg.name} ${sheetHead.slice(0, 200)} ${sheetSvg.text.length} bytes`,
      );

      // The picture against the screen: editor-only marks hidden, both drawn at the same pixel size.
      // At 100 %, where lines are drawn at their width (at Fit they are at least 1 px), in a window
      // large enough to show the whole sheet (a screenshot cannot reach past the scrolling canvas).
      const viewport = page.viewportSize();
      await page.setViewportSize({ width: 2600, height: 1600 });
      await page.getByLabel('Zoom', { exact: true }).selectOption('1');
      await page.waitForTimeout(300);
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('.sheet-frame__name, .sheet-table__missing')) {
          el.style.visibility = 'hidden';
        }
        for (const el of document.querySelectorAll('[data-overflow], .sheet-frame, .sheet-table')) {
          el.style.outline = 'none';
        }
        // Exports leave out the frames' outlines (owner, 2026-12-19).
        for (const el of document.querySelectorAll('.sheet-frame')) el.style.borderColor = 'transparent';
      });
      const screen = await page.getByTestId('paper').screenshot();
      const blank = await page.context().newPage();
      /** Two pictures drawn at the first one's size, compared in 6 px blocks by their mean grey. */
      const compareImages = async ({ shot, svg }) => {
          const load = (src) =>
            new Promise((ok, fail) => {
              const img = new Image();
              img.onload = () => ok(img);
              img.onerror = () => fail(new Error('image did not load'));
              img.src = src;
            });
          const a = await load(shot);
          const b = await load(svg);
          const [w, h] = [a.naturalWidth, a.naturalHeight];
          const pixels = (img) => {
            const c = document.createElement('canvas');
            [c.width, c.height] = [w, h];
            const x = c.getContext('2d');
            x.fillStyle = '#fff';
            x.fillRect(0, 0, w, h);
            x.drawImage(img, 0, 0, w, h);
            return { data: x.getImageData(0, 0, w, h).data, url: c.toDataURL() };
          };
          const [pa, pb] = [pixels(a), pixels(b)];
          // Blocks of 6 × 6 px, by their mean grey: a moved line of text shows, anti-aliasing does not.
          const B = 6;
          let sum = 0;
          let bad = 0;
          let n = 0;
          for (let by = 0; by + B <= h; by += B) {
            for (let bx = 0; bx + B <= w; bx += B) {
              let d = 0;
              for (let y = by; y < by + B; y++) {
                for (let x = bx; x < bx + B; x++) {
                  const i = (y * w + x) * 4;
                  const grey = (p) => (p[i] + p[i + 1] + p[i + 2]) / 3;
                  d += grey(pa.data) - grey(pb.data);
                }
              }
              const diff = Math.abs(d / (B * B));
              sum += diff;
              if (diff > 48) bad++;
              n++;
            }
          }
          return { w, h, mean: sum / n, badShare: bad / n, svgUrl: pb.url };
      };
      const shotUrl = `data:image/png;base64,${screen.toString('base64')}`;
      const compared = await blank.evaluate(compareImages, {
        shot: shotUrl,
        svg: `data:image/svg+xml;base64,${Buffer.from(sheetSvg.text).toString('base64')}`,
      });
      fs.writeFileSync(path.join(repo, `out/e2e-${kind}-sheet-screen.png`), screen);
      fs.writeFileSync(
        path.join(repo, `out/e2e-${kind}-sheet-svg.png`),
        Buffer.from(compared.svgUrl.split(',')[1], 'base64'),
      );

      // ---- Stage 8.3: PNG and JPG, offline. Pixel sizes from the files, their dpi, and the picture. ----
      const pxOf = (mm, dpi) => Math.round((Number(mm) / 25.4) * dpi);
      const sheetPng = await pictureExport('png', 'sheet', { dpi: 150 });
      const png = pngFacts(sheetPng.bytes);
      const pngCompared = await blank.evaluate(compareImages, {
        shot: shotUrl,
        svg: `data:image/png;base64,${sheetPng.bytes.toString('base64')}`,
      });
      check(
        'export PNG (8.3): the sheet offline at 150 dpi, the pixel size of the paper, its dpi in the file, and like the screen',
        /^.+ \d{2}-\d{2}-\d{4}\.png$/.test(sheetPng.name) &&
          png.w === pxOf(paperMm.w, 150) &&
          png.h === pxOf(paperMm.h, 150) &&
          png.dpi === 150 &&
          pngCompared.mean < 4 &&
          pngCompared.badShare < 0.01,
        `${sheetPng.name} ${JSON.stringify(png)} mean ${pngCompared.mean.toFixed(2)}, different ${(pngCompared.badShare * 100).toFixed(2)} %`,
      );
      const sheetJpg = await pictureExport('jpg', 'sheet', { dpi: 300, quality: 80 });
      const jpg = jpegFacts(sheetJpg.bytes);
      const jpgOpened = await blank.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        // The page's corner is paper: white, not black or transparent.
        const corner = x.getImageData(2, 2, 1, 1).data;
        return { w: img.naturalWidth, h: img.naturalHeight, corner: [...corner] };
      }, `data:image/jpeg;base64,${sheetJpg.bytes.toString('base64')}`);
      check(
        'export JPG (8.3): the sheet at 300 dpi opens as a picture of the paper size, on white, with its dpi in the file',
        /\.jpg$/.test(sheetJpg.name) &&
          jpg.w === pxOf(paperMm.w, 300) &&
          jpg.h === pxOf(paperMm.h, 300) &&
          jpg.dpi === 300 &&
          jpgOpened.w === jpg.w &&
          jpgOpened.corner.slice(0, 3).every((v) => v > 245) &&
          jpgOpened.corner[3] === 255,
        `${sheetJpg.name} ${JSON.stringify({ jpg, jpgOpened })}`,
      );
      await blank.close();
      await page.getByLabel('Zoom', { exact: true }).selectOption('fit');
      await page.setViewportSize(viewport);
      check(
        'export SVG (8.1): the picture matches the sheet on screen (6 px blocks: mean difference and share of different blocks small)',
        compared.mean < 4 && compared.badShare < 0.01,
        `${compared.w}×${compared.h} px, mean ${compared.mean.toFixed(2)}, different ${(compared.badShare * 100).toFixed(2)} %`,
      );

      // One sketch: picked on the sheet, offered first, on a page of its own size.
      const frameEl = page.locator('[data-frame-id]').first();
      const frameSketch = await frameEl.getAttribute('data-sketch-id');
      await frameEl.click();
      const frameSize = await frameMm(page);
      const sketchSvg = await svgExport();
      const sketchHead = sketchSvg.text.slice(0, sketchSvg.text.indexOf('>', sketchSvg.text.indexOf('<svg')) + 1);
      const mmOf = (attr) => Number(new RegExp(`${attr}="([\\d.]+)mm"`).exec(sketchHead)?.[1]);
      check(
        'export SVG (8.1): a selected sketch is offered and exported on a page of its own size, named after it',
        frameSketch !== null &&
          near(mmOf('width'), frameSize.w) &&
          near(mmOf('height'), frameSize.h) &&
          / - .+ \d{2}-\d{2}-\d{4}\.svg$/.test(sketchSvg.name),
        `${sketchSvg.name} ${sketchHead.slice(0, 160)}`,
      );

      // ---- Stage 8.2: PDF, offline. Page sizes from the MediaBox, in pt (72 per inch). ----
      const PT = 72 / 25.4;
      const boxes = (pdf) =>
        [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const exact = (box, w, h) => box && Math.abs(box[0] - w * PT) < 0.01 && Math.abs(box[1] - h * PT) < 0.01;
      /** Fonts embedded (TrueType, with a map back to text), the text set only in those, no pictures. */
      const pdfFacts = (file) => {
        const textFonts = pdfTextFonts(file.bytes);
        return {
          embedded: (file.text.match(/\/FontFile2/g) ?? []).length,
          toUnicode: (file.text.match(/\/ToUnicode/g) ?? []).length,
          textFonts,
          onlyEmbedded: textFonts.length > 0 && textFonts.every((f) => /^(Roboto|Arimo|OpenSans|Open)/.test(f)),
          images: /\/Subtype \/Image/.test(file.text),
        };
      };
      const sheetPdf = await pictureExport('pdf', 'sheet');
      const sheetFacts = pdfFacts(sheetPdf);
      const sheetBoxes = boxes(sheetPdf.text);
      check(
        'export PDF (8.2): the sheet offline as one vector page of the exact paper size and orientation, its text only in embedded fonts',
        /^.+ \d{2}-\d{2}-\d{4}\.pdf$/.test(sheetPdf.name) &&
          sheetPdf.text.startsWith('%PDF-') &&
          sheetBoxes.length === 1 &&
          exact(sheetBoxes[0], Number(paperMm.w), Number(paperMm.h)) &&
          Number(paperMm.w) > Number(paperMm.h) === sheetBoxes[0][0] > sheetBoxes[0][1] &&
          sheetFacts.embedded >= 2 &&
          sheetFacts.toUnicode === sheetFacts.embedded &&
          sheetFacts.onlyEmbedded &&
          !sheetFacts.images,
        `${sheetPdf.name} ${JSON.stringify({ sheetBoxes, sheetFacts })}`,
      );
      // The whole project: the sheet, then each sketch on a page of its own size.
      const sketchCount =
        (await page.locator('[data-frame-id]').count()) + (await page.getByTestId('page-sketch').count());
      const projectPdf = await pictureExport('pdf', 'project');
      const projectBoxes = boxes(projectPdf.text);
      check(
        'export PDF (8.2): the whole project gives the sheet and then every sketch, each page at its own size',
        projectBoxes.length === 1 + sketchCount &&
          exact(projectBoxes[0], Number(paperMm.w), Number(paperMm.h)) &&
          projectBoxes.slice(1).some((b) => near(b[0] / PT, frameSize.w) && near(b[1] / PT, frameSize.h)) &&
          pdfFacts(projectPdf).onlyEmbedded,
        JSON.stringify({ sketchCount, projectBoxes, frameSize }),
      );

      // ---- Stage 8.4: the classification marking, on screen and on every exported page. ----
      const MARK = 'NATO RESTRICTED REL TO NLD';
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-classification').click();
      await page.getByTestId('marking-level').selectOption('NATO RESTRICTED');
      await page.getByTestId('marking-caveat').fill('rel to nld');
      await page.getByTestId('marking-save').click();
      const onSheet = await page.getByTestId('paper').evaluate((paper) => {
        const svg = paper.querySelector('[data-testid="sheet-marking"]');
        if (!svg) return null;
        const p = paper.getBoundingClientRect();
        const k = p.width / Number(paper.dataset.widthMm);
        const texts = [...svg.querySelectorAll('text')].map((t) => {
          const r = t.getBoundingClientRect();
          return { text: t.textContent, top: (r.top - p.top) / k, bottom: (r.bottom - p.top) / k, mid: (r.left + r.width / 2 - p.left) / k, weight: t.getAttribute('font-weight') };
        });
        return { label: svg.getAttribute('aria-label'), texts, h: Number(paper.dataset.heightMm), w: Number(paper.dataset.widthMm) };
      });
      check(
        'marking (8.4): set in the Project menu, it shows in bold top and bottom centre of the sheet, in the margins',
        onSheet !== null &&
          onSheet.texts.length === 2 &&
          onSheet.texts.every((t) => t.text === MARK && t.weight === '700' && Math.abs(t.mid - onSheet.w / 2) < 1) &&
          onSheet.texts[0].bottom < 8 &&
          onSheet.texts[1].top > onSheet.h - 8,
        JSON.stringify(onSheet),
      );
      await page.keyboard.press('Control+z');
      const markUndone = (await page.getByTestId('sheet-marking').count()) === 0;
      // Set again in the export dialog: saved with the project before the export, and in the SVG.
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export-picture').click();
      const emptyBefore = (await page.getByTestId('marking-level').inputValue()) === '';
      await page.getByTestId('marking-level').selectOption('NATO RESTRICTED');
      await page.getByTestId('marking-caveat').fill('REL TO NLD');
      await page.getByTestId('picture-format').selectOption('svg');
      await page.getByTestId('picture-sheet').check();
      const [markedSvgFile] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      const markedSvg = fs.readFileSync(await markedSvgFile.path(), 'utf8');
      check(
        'marking (8.4): one undo takes it away; set in the export dialog it is saved and printed twice in the SVG',
        undone &&
          emptyBefore &&
          (await page.getByTestId('sheet-marking').count()) === 1 &&
          markedSvg.split(`>${MARK}</text>`).length - 1 === 2,
        JSON.stringify({ markUndone, emptyBefore }),
      );
      const markedPdf = await pictureExport('pdf', 'project');
      const pageTexts = pdfPageTexts(markedPdf.bytes);
      check(
        'marking (8.4): every page of the whole-project PDF has it twice, the sketch pages too',
        pageTexts.length === 1 + sketchCount &&
          pageTexts.every((texts) => texts.filter((t) => t === MARK).length === 2),
        JSON.stringify(pageTexts.map((texts) => texts.filter((t) => t.startsWith('NATO')))),
      );

      // ---- Stage 8.5: Print opens the PDF in a new tab; without a tab it is downloaded. ----
      // The PDF's bytes are read where the app hands them to the tab (the tab shows the browser's viewer).
      await page.evaluate(() => {
        const make = URL.createObjectURL.bind(URL);
        window.__pdfs = [];
        URL.createObjectURL = (blob) => {
          if (blob.type === 'application/pdf') window.__pdfs.push(blob);
          return make(blob);
        };
      });
      const lastPdf = async () =>
        Buffer.from(
          await page.evaluate(async () => {
            const bytes = new Uint8Array(await window.__pdfs.at(-1).arrayBuffer());
            let text = '';
            for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            return btoa(text);
          }),
          'base64',
        );
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-print').click();
      const printFormatShown = await page.getByTestId('picture-format').count();
      await page.getByTestId('picture-sheet').check();
      const [printTab] = await Promise.all([
        page.context().waitForEvent('page', { timeout: 10000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      await printTab.waitForURL(/^blob:/, { waitUntil: 'commit', timeout: 30000 }).catch(() => {}); // checked below
      const printed = await lastPdf();
      const printedBoxes = boxes(printed.toString('latin1'));
      await page.locator('dialog[open]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      // Playwright's Firefox turns every PDF into a download in a kept profile (its own setting, which
      // it does not let us change there), so its tab stays blank. Checked once by a script in a fresh
      // Firefox profile in stage 9.2, online and offline: the tab shows the PDF in Firefox's viewer.
      if (FIREFOX) skip('print (8.5): the new tab shows the PDF', "Playwright's Firefox downloads PDFs in a kept profile");
      check(
        `print (8.5): the PDF of the sheet opens in a new tab${FIREFOX ? ' (made for it)' : ''}, at the exact paper size, with the marking`,
        printFormatShown === 0 &&
          (FIREFOX || printTab.url().startsWith('blob:')) &&
          printedBoxes.length === 1 &&
          exact(printedBoxes[0], Number(paperMm.w), Number(paperMm.h)) &&
          pdfPageTexts(printed)[0].filter((t) => t === MARK).length === 2 &&
          (await page.locator('dialog[open]').count()) === 0,
        JSON.stringify({ printFormatShown, url: printTab.url().slice(0, 30), printedBoxes }),
      );
      await printTab.close();
      // A browser that opens no tab: the PDF is downloaded, and the dialog says so.
      await page.evaluate(() => {
        window.__open = window.open;
        window.open = () => null;
      });
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-print').click();
      const [printDownload] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      const saidDownloaded = await page.getByTestId('print-downloaded').isVisible();
      await page.getByTestId('print-close').click();
      await page.evaluate(() => {
        window.open = window.__open;
      });
      check(
        'print (8.5): when no tab opens, the PDF is downloaded instead and the dialog says so',
        /\.pdf$/.test(printDownload.suggestedFilename()) && saidDownloaded,
        printDownload.suggestedFilename(),
      );
      // A sketch fitted to the project's paper, with its scale in a corner.
      await page.locator('[data-frame-id]').first().click();
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export-picture').click();
      await page.getByTestId('picture-format').selectOption('pdf');
      await page.getByTestId('picture-sketch').check();
      await page.getByTestId('picture-fit').check();
      const [fittedFile] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      const fitted = fs.readFileSync(await fittedFile.path());
      const fittedBoxes = boxes(fitted.toString('latin1'));
      const fittedTexts = pdfPageTexts(fitted)[0] ?? [];
      const wantScale = Math.min((Number(paperMm.w) - 16) / frameSize.w, (Number(paperMm.h) - 16) / frameSize.h);
      check(
        'fit (8.5): a sketch fitted to the project paper is a page of that paper, with "Schaal 1:…" and the marking',
        fittedBoxes.length === 1 &&
          exact(fittedBoxes[0], Number(paperMm.w), Number(paperMm.h)) &&
          fittedTexts.includes(`Schaal 1:${String(Math.round((1 / wantScale) * 100) / 100).replace('.', ',')}`) &&
          fittedTexts.filter((t) => t === MARK).length === 2,
        JSON.stringify({ fittedBoxes, fittedTexts, wantScale }),
      );
      await page.context().setOffline(false);
    }

    // A blank canvas opens on its sheet view: the page with its page sketch and no blocks.
    await page.goto(created[2].replace(/\/sketch\/.*$/, ''));
    await page.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
    check(
      'a blank canvas opens on its page (1500 × 600 mm), with no blocks and no breadcrumb',
      (await page.getByTestId('paper').getAttribute('data-width-mm')) === '1500' &&
        (await page.getByTestId('paper').getAttribute('data-height-mm')) === '600' &&
        (await page.locator('[data-block-id]').count()) === 0 &&
        (await page.getByTestId('page-sketch').count()) === 1 &&
        (await page.getByRole('navigation', { name: 'Breadcrumb' }).count()) === 0,
    );
    // Extra sketches on a blank canvas are free frames, like the planning sheet's (decision 21).
    await page.getByRole('button', { name: '+ New sketch' }).click();
    // The page around the frame is the page sketch: a double-click there edits it.
    const blank = await page.getByTestId('paper').boundingBox();
    await page.mouse.dblclick(blank.x + blank.width * 0.7, blank.y + blank.height * 0.7);
    const blankInPlace = (await page.getByTestId('page-sketch').getAttribute('data-editing')) === 'true';
    await page.keyboard.press('Escape');
    await page.locator('[data-frame-id]').first().click();
    await page.getByRole('button', { name: 'Open full-size' }).click();
    await page.waitForSelector('[data-testid="paper"][data-sketch-id]', { timeout: 5000 });
    check(
      'a blank canvas is edited in place by a double-click; a frame on it opens full-size, with a way back',
      blankInPlace && (await page.getByRole('navigation', { name: 'Breadcrumb' }).count()) === 1,
    );
    await page.getByTestId('back-to-sheet').click();
    await page.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });

    // The favourite saved in the other project (stage 4.6): picked here, then placed by a click.
    const favorite = page.getByTestId('favorite').filter({ hasText: 'B Company' });
    await favorite.click();
    const favPreview = await page.getByTestId('symbol-tile').textContent();
    await favorite.dblclick();
    await page.mouse.click(blank.x + blank.width * 0.6, blank.y + blank.height * 0.8);
    const onBlank = page.locator('[data-testid="page-sketch"] [data-layer-id] [data-shape="symbol"]');
    await onBlank.first().waitFor({ timeout: 5000 });
    const placedFav = await onBlank.allTextContents();
    await page.keyboard.press('Escape');
    check(
      'a favourite can be used in another project, with its text',
      favPreview.includes('B/17') && placedFav.length === 1 && placedFav[0].includes('B/17'),
      JSON.stringify({ favPreview, placedFav }),
    );
    // And from a symbol that is already placed, with another designation and size.
    await page.keyboard.press('v');
    const favBox = await onBlank.first().boundingBox(); // the editor lies over it, so by place
    await page.mouse.click(favBox.x + favBox.width / 2, favBox.y + favBox.height / 2);
    const placedDetails = page.getByTestId('symbol-details');
    await placedDetails.getByLabel('Unique Designation (T) of the selected symbols').fill('C/42');
    await placedDetails.getByLabel('Size of the selected symbols (mm)').fill('25');
    await page.keyboard.press('Enter');
    await placedDetails.getByRole('button', { name: 'Save as favourite' }).click();
    await page.keyboard.press('Enter');
    const fromPlaced = page.getByTestId('favorite').filter({ hasText: 'Infantry C/42' });
    await fromPlaced.waitFor({ timeout: 5000 });
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-fav-placed.png`) });
    await fromPlaced.click();
    const pickedSize = await page.getByTestId('library').getByLabel('Size (mm)').inputValue();
    check(
      'a placed symbol is saved as a favourite from Symbol details, with its designation and size',
      pickedSize === '25' && (await page.getByTestId('symbol-tile').textContent()).includes('C/42'),
      pickedSize,
    );
    await page.getByTestId('favorites').getByRole('button', { name: 'Delete' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
    await fromPlaced.waitFor({ state: 'detached', timeout: 3000 });
    await favorite.click();
    await page.getByTestId('favorites').getByRole('button', { name: 'Delete' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
    await favorite.waitFor({ state: 'detached', timeout: 3000 });
    check(
      'a deleted favourite is gone, and the symbol placed from it stays',
      (await page.getByTestId('favorite').count()) === 0 && (await onBlank.count()) === 1,
    );
    // Stage 8.2: the blank canvas page (a custom 1500 × 600 mm) with its symbol as PDF, offline.
    {
      await page.context().setOffline(true);
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export-picture').click();
      await page.getByTestId('picture-format').selectOption('pdf');
      await page.getByTestId('picture-sheet').check();
      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      const target = path.join(repo, `out/e2e-${kind}-blank.pdf`);
      await file.saveAs(target);
      const bytes = fs.readFileSync(target);
      const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(bytes.toString('latin1'));
      const fonts = pdfTextFonts(bytes);
      const PT = 72 / 25.4;
      check(
        'export PDF (8.2): a custom page of 1500 × 600 mm with a symbol; its texts are in embedded Arimo, not Helvetica',
        box !== null &&
          Math.abs(Number(box[1]) - 1500 * PT) < 0.01 &&
          Math.abs(Number(box[2]) - 600 * PT) < 0.01 &&
          fonts.includes('Arimo') &&
          fonts.every((name) => /^(Roboto|Arimo|OpenSans)/.test(name)) &&
          !/\/Subtype \/Image/.test(bytes.toString('latin1')),
        JSON.stringify({ box: box?.slice(1), fonts }),
      );
      // Stage 8.3: this page is too large for 300 dpi in a browser; the dialog offers the most that fits.
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-export-picture').click();
      await page.getByTestId('picture-format').selectOption('png');
      await page.getByTestId('picture-sheet').check();
      const dpiSelect = page.getByTestId('picture-dpi');
      const dpiOptions = await dpiSelect.locator('option').evaluateAll((list) =>
        list.map((o) => ({ value: o.value, disabled: o.disabled, text: o.textContent })),
      );
      const dpiPicked = await dpiSelect.inputValue();
      const limitShown = await page.getByTestId('picture-dpi-limit').isVisible();
      await dpiSelect.selectOption('150');
      const [bigFile] = await Promise.all([
        page.waitForEvent('download', { timeout: 60000 }),
        page.getByTestId('picture-submit').click(),
      ]);
      const bigTarget = path.join(repo, `out/e2e-${kind}-blank.png`);
      await bigFile.saveAs(bigTarget);
      const big = pngFacts(fs.readFileSync(bigTarget));
      check(
        'export PNG (8.3): a page too large for 300 dpi offers the most that fits instead (and says so), and exports at 150 dpi',
        dpiOptions.find((o) => o.value === '300')?.disabled === true &&
          dpiOptions.find((o) => o.value === '600')?.disabled === true &&
          dpiOptions.some((o) => !o.disabled && /^277 dpi .*the most that fits/.test(o.text)) &&
          dpiPicked === '277' &&
          limitShown &&
          big.w === 8858 &&
          big.h === 3543 &&
          big.dpi === 150,
        JSON.stringify({ dpiOptions, dpiPicked, limitShown, big }),
      );
      // Stage 8.4: a marking on this project, which the project file check below exports and imports.
      await page.getByRole('button', { name: /^Project/ }).click();
      await page.getByTestId('menu-classification').click();
      await page.getByTestId('marking-level').selectOption('NATO UNCLASSIFIED');
      await page.getByTestId('marking-save').click();
      await page.getByTestId('sheet-marking').waitFor({ timeout: 3000 });
      await page.context().setOffline(false);
    }
    await backToProjects(page);
    const rows = page.locator('[data-testid="project-list"] tbody tr');
    const row = rows.filter({ hasText: 'Oefening Noord' });
    const rowText = (await row.first().textContent()) ?? '';
    check(
      'start screen lists all projects, the last changed first, with paper, creation DTG and dd-mm-yyyy time',
      (await rows.count()) === 3 &&
        ((await rows.first().textContent()) ?? '').includes('Groot') &&
        rowText.includes('A4 portrait') &&
        /\d{6}[AB][A-Z]{3}\d{4}/.test(rowText) &&
        /\d{2}-\d{2}-\d{4} \d{4}/.test(rowText),
      (await rows.allTextContents()).join(' | '),
    );
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(repo, `out/${kind}-start.png`) });
    await row.first().getByRole('button', { name: 'Delete' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
    const keptAfterCancel = (await rows.count()) === 3;
    await row.first().getByRole('button', { name: 'Delete' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="project-list"] tbody tr').length === 2,
      null,
      { timeout: 5000 },
    );
    check(
      'delete asks for confirmation; Cancel keeps the project, Delete removes only it',
      keptAfterCancel &&
        !(await page.locator('[data-testid="project-list"]').textContent()).includes('Oefening Noord'),
    );
    await page.goto(projectUrl);
    check(
      'a deleted project cannot be opened',
      await page.waitForSelector('text=does not exist in this browser', { timeout: 5000 }).then(
        () => true,
        () => false,
      ),
    );
    await page.goto(base);

    // Project file (stage 7.1): export from the Project menu, offline; import in a fresh browser.
    await rows.first().locator('.project-list__title a').click();
    await page.waitForSelector('[data-testid="paper"]', { timeout: 8000 });
    const exportedId = await page.getAttribute('.project-page', 'data-project-id');
    const exportedTitle = await page.locator('.title-field__input').inputValue().catch(() => '');
    await page.getByRole('button', { name: /^Project/ }).click();
    await page.getByTestId('menu-export').click();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }),
      page.getByTestId('export-submit').click(),
    ]);
    const exportPath = path.join(repo, `out/e2e-${kind}.endstate`);
    await download.saveAs(exportPath);
    const exported = unzipSync(new Uint8Array(fs.readFileSync(exportPath)));
    const fileManifest = JSON.parse(strFromU8(exported['manifest.json']));
    const fileProject = JSON.parse(strFromU8(exported['project.json']));
    check(
      'export: Project menu gives "<title> <dd-mm-yyyy>.endstate" with the manifest and the whole project',
      /^.+ \d{2}-\d{2}-\d{4}\.endstate$/.test(download.suggestedFilename()) &&
        download.suggestedFilename().startsWith(exportedTitle) &&
        fileManifest.format === 'endstate' &&
        fileManifest.kind === 'project' &&
        fileManifest.schemaVersion === 4 &&
        fileProject.schemaVersion === 4 &&
        fileProject.classification?.level === 'NATO UNCLASSIFIED' &&
        fileManifest.appVersion === V1 &&
        fileProject.id === exportedId &&
        fileProject.sketches.length > 0 &&
        fileProject.sketches.every((sk) => Array.isArray(sk.objects)),
      download.suggestedFilename(),
    );
    // With a password (decision 62): asked twice, at least 8 characters.
    await page.getByRole('button', { name: /^Project/ }).click();
    await page.getByTestId('menu-export').click();
    await page.getByTestId('export-protect').check();
    await page.getByTestId('export-password').fill('kort');
    await page.getByTestId('export-repeat').fill('kort');
    await page.getByTestId('export-submit').click();
    const tooShort = await page.getByText('Use at least 8 characters.').isVisible();
    await page.getByTestId('export-password').fill('brug noord 1700');
    await page.getByTestId('export-repeat').fill('brug noord 1700');
    const [lockedDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.getByTestId('export-submit').click(),
    ]);
    const lockedPath = path.join(repo, `out/e2e-${kind}-password.endstate`);
    await lockedDownload.saveAs(lockedPath);
    const lockedFiles = unzipSync(new Uint8Array(fs.readFileSync(lockedPath)));
    const lockedManifest = JSON.parse(strFromU8(lockedFiles['manifest.json']));
    const dialogClosed = (await page.locator('dialog[open]').count()) === 0;
    check(
      'export with a password: too short is refused; the file is encrypted and its manifest names the method',
      tooShort &&
        dialogClosed &&
        lockedManifest.encryption?.method === 'AES-256-GCM/PBKDF2-SHA-256' &&
        !lockedFiles['project.json'] &&
        !strFromU8(lockedFiles['project.json.enc'], true).includes(exportedTitle),
    );
    await backToProjects(page);

    const fresh = await engine.launch(launchOptions);
    try {
      const other = await guard(await fresh.newContext(), origin, seen).newPage();
      await other.goto(base);
      await other.waitForSelector('text=No projects yet', { timeout: 8000 });
      await other.getByTestId('import-file').setInputFiles({
        name: 'not a project.endstate',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('hello'),
      });
      const refused = await other
        .getByRole('alert')
        .filter({ hasText: 'is not an Endstate project file' })
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      check(
        'import: a file that is not a project is refused, and nothing is added',
        refused && (await other.locator('[data-project-id]').count()) === 0,
      );
      // 1.0.1: a file of an older format opens with a note that names its app and the update. In a
      // context of its own, so the project counts below stay as they are.
      const oldContext = await fresh.newContext();
      try {
        const old = await guard(oldContext, origin, seen).newPage();
        await old.goto(base);
        await old.waitForSelector('text=No projects yet', { timeout: 8000 });
        await old.getByTestId('import-file').setInputFiles(path.join(repo, 'src/storage/fixtures/project-v1.endstate'));
        await old.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
        const oldNote = await old.getByTestId('upgrade-note').textContent({ timeout: 5000 }).catch(() => '');
        await old.getByTestId('upgrade-note').getByRole('button', { name: 'Close' }).click().catch(() => {});
        const oldNoteClosed = (await old.getByTestId('upgrade-note').count()) === 0;
        await backToProjects(old);
        await old.locator('[data-project-id] a').first().click();
        await old.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
        const noteAgain = await old.getByTestId('upgrade-note').count();
        check(
          'import: a file of an older format says which app made it and that it was updated; not again later',
          !!oldNote?.includes('made with Endstate 0.6.0 (format 1)') && oldNoteClosed && noteAgain === 0,
          JSON.stringify({ oldNote, oldNoteClosed, noteAgain }),
        );
        // A project stored by an older version in this browser: as if the last save was in format 3.
        await backToProjects(old);
        await old.evaluate(async () => {
          const db = await new Promise((ok, fail) => {
            const r = indexedDB.open('endstate-db');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => fail(r.error);
          });
          await new Promise((ok, fail) => {
            const store = db.transaction('projects', 'readwrite').objectStore('projects');
            const all = store.getAll();
            all.onsuccess = () => {
              for (const p of all.result) store.put({ ...p, schemaVersion: 3 });
              store.transaction.oncomplete = ok;
            };
            all.onerror = () => fail(all.error);
          });
          db.close();
        });
        await old.locator('[data-project-id] a').first().click();
        await old.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
        const storedNote = await old.getByTestId('upgrade-note').textContent({ timeout: 5000 }).catch(() => '');
        check(
          'a project last saved by an older version opens with a note on its stored format',
          !!storedNote?.includes('older version of Endstate (stored format 3)'),
          String(storedNote),
        );
      } finally {
        await oldContext.close();
      }
      await other.getByTestId('import-file').setInputFiles(exportPath);
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const importedId = await other.getAttribute('.project-page', 'data-project-id');
      check('import: a file of the current format opens without that note', (await other.getByTestId('upgrade-note').count()) === 0);
      const importedMarking = await other.getByTestId('sheet-marking').getAttribute('aria-label').catch(() => null);
      check(
        'marking (8.4): kept in the project file, and shown again after the import',
        importedMarking === 'Classification marking: NATO UNCLASSIFIED',
        String(importedMarking),
      );
      const importedTitle = await other.locator('.title-field__input').inputValue().catch(() => '');
      const sketchIds = await other.evaluate(async () => {
        const db = await new Promise((ok, fail) => {
          const r = indexedDB.open('endstate-db');
          r.onsuccess = () => ok(r.result);
          r.onerror = () => fail(r.error);
        });
        const ids = await new Promise((ok) => {
          const r = db.transaction('sketches').objectStore('sketches').getAllKeys();
          r.onsuccess = () => ok(r.result);
        });
        db.close();
        return ids;
      });
      const objectsShown = await other.locator('[data-testid="paper"] [data-object-id]').count();
      check(
        'import in a fresh browser: opens as a new project with new ids, the same title and its drawings',
        importedId !== exportedId &&
          importedTitle === exportedTitle &&
          sketchIds.length === fileProject.sketches.length &&
          sketchIds.every((id) => !fileProject.sketches.some((sk) => sk.id === id)) &&
          (objectsShown > 0) === fileProject.sketches.some((sk) => sk.objects.length > 0),
        `${objectsShown} objects shown`,
      );
      // Dropping a file on the start screen imports it as well; importing twice gives two projects.
      await backToProjects(other);
      const bytes = [...fs.readFileSync(exportPath)];
      await other.evaluate((data) => {
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array(data)], 'dropped.endstate'));
        const target = document.querySelector('[data-testid="start"]');
        target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
        target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, bytes);
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const droppedId = await other.getAttribute('.project-page', 'data-project-id');
      await backToProjects(other);
      check(
        'import by dropping a file: another new project next to the first',
        droppedId !== importedId && droppedId !== exportedId && (await other.locator('[data-project-id]').count()) === 2,
      );
      // A protected file asks for its password; a wrong one is refused and the dialog stays.
      await other.getByTestId('import-file').setInputFiles(lockedPath);
      await other.getByTestId('import-password').fill('brug noord 1701');
      await other.getByTestId('import-password-open').click();
      const wrong = await other
        .getByText('Wrong password, or the file was changed after it was made.')
        .waitFor({ timeout: 10000 })
        .then(
          () => true,
          () => false,
        );
      const notAdded = (await other.locator('[data-project-id]').count()) === 2;
      await other.getByTestId('import-password').fill('brug noord 1700');
      await other.getByTestId('import-password-open').click();
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 10000 });
      const unlockedTitle = await other.locator('.title-field__input').inputValue().catch(() => '');
      check(
        'import with a password: asked for, a wrong one refused, the right one opens a new project',
        wrong && notAdded && unlockedTitle === exportedTitle,
        unlockedTitle,
      );
      await backToProjects(other);
      // The file made under the other server (another origin, so other browser storage) opens here.
      if (carried) {
        await other.getByTestId('import-file').setInputFiles(carried.path);
        await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
        const title = await other.locator('.title-field__input').inputValue().catch(() => '');
        check(`import: a file exported under ${carried.kind} opens under ${kind}`, title === carried.title, title);
        await backToProjects(other);
      }

      await other.getByTestId('import-file').setInputFiles(attachFile.path);
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const attachProject = await other.getAttribute('.project-page', 'data-project-id');
      const attachObjects = await other.evaluate(async (projectId) => {
        const db = await new Promise((ok) => {
          const r = indexedDB.open('endstate-db');
          r.onsuccess = () => ok(r.result);
        });
        const rows = await new Promise((ok) => {
          const r = db.transaction('sketches').objectStore('sketches').getAll();
          r.onsuccess = () => ok(r.result);
        });
        db.close();
        return rows.filter((x) => x.projectId === projectId).flatMap((x) => x.objects);
      }, attachProject);
      const importedUnit = attachObjects.find((o) => o.id === attachFile.unit.id);
      check(
        'export and import keep a unit attached to its arrow (stage 9.6)',
        isDeepStrictEqual(importedUnit, attachFile.unit) &&
          attachObjects.some((o) => o.id === importedUnit?.attach?.to),
        JSON.stringify(importedUnit?.attach),
      );
      await backToProjects(other);

      // Managing projects (stage 7.3), in this fresh browser: duplicate, Ctrl+S, rename, export from
      // the list, and the backup note with the clock set 8 days ahead.
      const row = (id) => other.locator(`tr[data-project-id="${id}"]`);
      const rowCount = await other.locator('tr[data-project-id]').count();
      await row(importedId).getByTestId('row-duplicate').click();
      await other.waitForFunction((n) => document.querySelectorAll('tr[data-project-id]').length === n, rowCount + 1, { timeout: 8000 });
      const copyRow = other.locator('tr[data-project-id]').filter({ hasText: `${exportedTitle} copy` });
      const copyId = await copyRow.getAttribute('data-project-id');
      await copyRow.locator('.project-list__title a').click();
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const copyObjects = await other.locator('[data-testid="paper"] [data-object-id]').count();
      const copyTitle = await other.locator('.title-field__input').inputValue();
      check(
        'duplicate: a new project "<title> copy" with new ids and the same drawings',
        copyId && copyId !== importedId && copyTitle === `${exportedTitle} copy` && copyObjects === objectsShown,
        `${copyTitle}, ${copyObjects} objects`,
      );
      // Ctrl+S while still typing in the title: the text is committed and stored at once.
      await other.locator('.title-field__input').fill('Kopie Noord');
      await other.evaluate(() => {
        window.addEventListener('keydown', (e) => {
          if (e.ctrlKey && e.key === 's') window.__browserSaveBlocked = e.defaultPrevented;
        });
      });
      await other.keyboard.press('Control+s');
      // Stored without leaving the field: only Ctrl+S commits it (a field commits when it is left).
      const storedTitle = await other
        .waitForFunction(
          async (id) => {
            const db = await new Promise((ok, fail) => {
              const r = indexedDB.open('endstate-db');
              r.onsuccess = () => ok(r.result);
              r.onerror = () => fail(r.error);
            });
            const title = await new Promise((ok) => {
              const r = db.transaction('projects').objectStore('projects').get(id);
              r.onsuccess = () => ok(r.result?.title);
            });
            db.close();
            return title === 'Kopie Noord';
          },
          copyId,
          { timeout: 5000, polling: 100 },
        )
        .then(() => true, () => false);
      const savedText = await other.getByTestId('save-status').textContent();
      const browserSaveBlocked = await other.evaluate(() => window.__browserSaveBlocked === true);
      await other.reload();
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const afterReload = await other.locator('.title-field__input').inputValue();
      check(
        'Ctrl+S stores the title being typed; the status shows the time of the save',
        storedTitle &&
          browserSaveBlocked &&
          /^Saved in this browser \d{4}$/.test(savedText) &&
          afterReload === 'Kopie Noord',
        `${savedText} / ${afterReload}`,
      );
      await other.getByTestId('save-now').click();
      check('Save now leaves the status at saved', (await other.getByTestId('save-status').textContent()).startsWith('Saved in this browser'));
      await backToProjects(other);
      await row(copyId).getByTestId('row-rename').click();
      await other.getByTestId('rename-input').fill('Kopie Zuid');
      await other.getByTestId('rename-submit').click();
      const renamed = await row(copyId)
        .locator('.project-list__title')
        .filter({ hasText: 'Kopie Zuid' })
        .waitFor({ timeout: 5000 })
        .then(() => true, () => false);
      check('rename from the project list', renamed && !(await other.locator('dialog[open]').count()));
      // Export from the list; the row then shows when.
      const neverBefore = (await row(importedId).getByTestId('last-exported').textContent()).trim();
      await row(importedId).getByTestId('row-export').click();
      const [rowDownload] = await Promise.all([
        other.waitForEvent('download', { timeout: 8000 }),
        other.getByTestId('export-submit').click(),
      ]);
      await other.waitForFunction(
        (id) => !/Never/.test(document.querySelector(`tr[data-project-id="${id}"] [data-testid="last-exported"]`)?.textContent ?? 'Never'),
        importedId,
        { timeout: 5000 },
      ).catch(() => {});
      const exportedAt = (await row(importedId).getByTestId('last-exported').textContent()).trim();
      check(
        'export from the project list downloads the file and shows when it was exported',
        neverBefore === 'Never' &&
          rowDownload.suggestedFilename().startsWith(exportedTitle) &&
          /^\d{2}-\d{2}-\d{4} \d{4}$/.test(exportedAt),
        `${neverBefore} -> ${exportedAt}`,
      );
      const dueNow = await other.getByTestId('backup-due').count();
      await other.clock.setFixedTime(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000));
      await other.reload();
      await other.waitForSelector('[data-testid="project-list"]', { timeout: 8000 });
      const dueLater = {
        copy: await row(copyId).getByTestId('backup-due').count(),
        exported: await row(importedId).getByTestId('backup-due').count(),
        note: await other.getByTestId('backup-note').count(),
      };
      check(
        'backup note: none today; 8 days later on a project never exported, not on one unchanged since its export',
        dueNow === 0 && dueLater.copy === 1 && dueLater.exported === 0 && dueLater.note === 1,
        JSON.stringify({ dueNow, ...dueLater }),
      );
      if (process.env.E2E_SHOTS) await other.screenshot({ path: path.join(repo, `out/${kind}-project-list.png`) });

      // Templates (stage 7.5), in this fresh browser: save the imported project as a template, make a
      // new project from it, export the template, delete it and import the file again.
      const readStored = (id) =>
        other.evaluate(async (projectId) => {
          const db = await new Promise((ok, fail) => {
            const r = indexedDB.open('endstate-db');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => fail(r.error);
          });
          const get = (store, fn) =>
            new Promise((ok) => {
              const r = fn(db.transaction(store).objectStore(store));
              r.onsuccess = () => ok(r.result);
            });
          const project = await get('projects', (s) => s.get(projectId));
          const sketches = await get('sketches', (s) => s.index('projectId').getAll(projectId));
          db.close();
          return { project, sketches };
        }, id);
      await row(importedId).locator('.project-list__title a').click();
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      await other.getByRole('button', { name: /^Project/ }).click();
      await other.getByTestId('menu-save-template').click();
      const suggested = await other.getByTestId('save-template-name').inputValue();
      await other.getByTestId('save-template-name').fill('Sjabloon Noord');
      await other.getByTestId('save-template-submit').click();
      const savedNote = await other
        .getByTestId('save-template-done')
        .waitFor({ timeout: 5000 })
        .then(() => true, () => false);
      await other.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
      await backToProjects(other);
      const templateRow = other.locator('tr[data-template-id]').filter({ hasText: 'Sjabloon Noord' });
      check(
        'save as template: named after the project by default, saved, and listed under Templates',
        suggested === exportedTitle && savedNote && (await templateRow.count()) === 1,
        suggested,
      );
      await templateRow.getByTestId('template-use').click();
      const pickedInDialog = await other.locator('dialog[open] [data-template-id]').isChecked();
      await other.locator('dialog[open]').getByLabel('Title').fill('Uit sjabloon');
      await other.locator('dialog[open]').getByRole('button', { name: 'Create' }).click();
      await other.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const fromTemplateId = await other.getAttribute('.project-page', 'data-project-id');
      const made = await readStored(fromTemplateId);
      const layerNames = (nodes) =>
        nodes.flatMap((n) => [n.name, ...(n.kind === 'folder' ? layerNames(n.children) : [])]);
      const madeObjects = made.sketches.reduce((n, sk) => n + sk.objects.length, 0);
      const blockTexts = Object.values(made.project.sheet.blocks).flatMap((b) =>
        b.kind === 'text' ? [b.text] : b.kind === 'fields' ? Object.values(b.fields) : [],
      );
      check(
        'a project from the template: same paper, frames, sketches, layers and phases; new ids; nothing drawn or written',
        pickedInDialog &&
          made.project.title === 'Uit sjabloon' &&
          JSON.stringify(made.project.paper) === JSON.stringify(fileProject.paper) &&
          made.project.sheet.frames.length === fileProject.sheet.frames.length &&
          JSON.stringify(made.project.sheet.labels) === JSON.stringify(fileProject.sheet.labels) &&
          made.project.sketches.length === fileProject.sketches.length &&
          made.project.sketches.length > 0 &&
          JSON.stringify(made.project.sketches.map((sk) => layerNames(sk.layerTree))) ===
            JSON.stringify(fileProject.sketches.map((sk) => layerNames(sk.layerTree))) &&
          JSON.stringify(made.project.phases.map((p) => p.name)) === JSON.stringify(fileProject.phases.map((p) => p.name)) &&
          made.project.sketches.every((sk) => !fileProject.sketches.some((o) => o.id === sk.id)) &&
          madeObjects === 0 &&
          made.project.tasks.length === 0 &&
          blockTexts.every((x) => x === '') &&
          (await other.locator('[data-testid="paper"] [data-object-id]').count()) === 0,
        `${made.project.sketches.length} sketches, ${made.project.sheet.frames.length} frames, ${made.project.phases.length} phases, ${madeObjects} objects`,
      );
      await backToProjects(other);
      const [templateDownload] = await Promise.all([
        other.waitForEvent('download', { timeout: 8000 }),
        templateRow.getByTestId('template-export').click(),
      ]);
      const templatePath = path.join(repo, `out/e2e-${kind}-template.endstate`);
      await templateDownload.saveAs(templatePath);
      const templateFiles = unzipSync(new Uint8Array(fs.readFileSync(templatePath)));
      const templateManifest = JSON.parse(strFromU8(templateFiles['manifest.json']));
      const templateJson = JSON.parse(strFromU8(templateFiles['template.json']));
      check(
        'export a template: "<name> (template) <date>.endstate", kind "template", no project content',
        /^Sjabloon Noord \(template\) \d{2}-\d{2}-\d{4}\.endstate$/.test(templateDownload.suggestedFilename()) &&
          templateManifest.kind === 'template' &&
          !templateFiles['project.json'] &&
          templateJson.name === 'Sjabloon Noord' &&
          !('tasks' in templateJson),
        templateDownload.suggestedFilename(),
      );
      await templateRow.getByTestId('template-delete').click();
      await other.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
      await other.waitForFunction(() => !document.querySelector('tr[data-template-id]'), null, { timeout: 5000 });
      const projectsBefore = await other.locator('tr[data-project-id]').count();
      await other.getByTestId('import-file').setInputFiles(templatePath);
      const importedNote = await other
        .getByTestId('action-note')
        .filter({ hasText: 'Template "Sjabloon Noord" was added' })
        .waitFor({ timeout: 5000 })
        .then(() => true, () => false);
      await other.waitForSelector('tr[data-template-id]', { timeout: 5000 }).catch(() => {});
      const back = other.locator('tr[data-template-id]').filter({ hasText: 'Sjabloon Noord' });
      check(
        'import a template file: added under Templates with a note, no project added, and it can be used again',
        importedNote &&
          (await back.count()) === 1 &&
          (await back.getAttribute('data-template-id')) !== templateJson.id &&
          (await other.locator('tr[data-project-id]').count()) === projectsBefore,
      );
      if (process.env.E2E_SHOTS) await other.screenshot({ path: path.join(repo, `out/${kind}-templates.png`) });

      // Stage 9.1: a template with phases. A planning sheet gets three phases, one line moved; a
      // project made from its template has the same phases (new ids, no sketch links), lines in place.
      await other.getByRole('button', { name: 'New project' }).first().click();
      await other.locator('dialog[open]').getByLabel('Title').fill('Fasen bron');
      await other.locator('dialog[open]').getByRole('button', { name: 'Create' }).click();
      await other.waitForSelector('.project-page [data-block-id="tijdlijn"]', { timeout: 8000 });
      const sourceId = await other.getAttribute('.project-page', 'data-project-id');
      const phasesPanel = other.getByTestId('phases');
      for (let i = 0; i < 3; i++) await phasesPanel.getByRole('button', { name: '+ Phase' }).click();
      await phasesPanel.getByRole('button', { name: /^Phase 1/ }).first().click();
      const endLine = other.getByTestId('phase-line').getByLabel('End line (mm from the left)');
      await endLine.fill('40');
      await endLine.press('Enter');
      const lineAtsOnPage = () =>
        other.locator('[data-phase-line]').evaluateAll((els) => els.map((e) => Number(e.dataset.at)));
      const sourceAts = await lineAtsOnPage();
      await other.waitForTimeout(1500); // the save
      const source = (await readStored(sourceId)).project;
      await other.getByRole('button', { name: /^Project/ }).click();
      await other.getByTestId('menu-save-template').click();
      await other.getByTestId('save-template-name').fill('Sjabloon Fasen');
      await other.getByTestId('save-template-submit').click();
      await other.getByTestId('save-template-done').waitFor({ timeout: 5000 });
      await other.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
      await backToProjects(other);
      await other
        .locator('tr[data-template-id]')
        .filter({ hasText: 'Sjabloon Fasen' })
        .getByTestId('template-use')
        .click();
      await other.locator('dialog[open]').getByLabel('Title').fill('Uit fasen');
      await other.locator('dialog[open]').getByRole('button', { name: 'Create' }).click();
      await other.waitForSelector('.project-page [data-phase-line]', { timeout: 8000 });
      const phased = (await readStored(await other.getAttribute('.project-page', 'data-project-id'))).project;
      const madeAts = await lineAtsOnPage();
      const lineAts = (phases) => JSON.stringify(phases.map((p) => p.lineAt));
      check(
        'a template with phases: the new project has the same phases with new ids, the moved line in the same place, no sketch links',
        source.phases.length === 3 &&
          phased.phases.length === 3 &&
          JSON.stringify(phased.phases.map((p) => p.name)) === JSON.stringify(source.phases.map((p) => p.name)) &&
          source.phases.every((p) => typeof p.lineAt === 'number') &&
          lineAts(phased.phases) === lineAts(source.phases) &&
          phased.phases.every((p) => !source.phases.some((o) => o.id === p.id)) &&
          phased.sketches.every((sk) => sk.phaseIds.length === 0) &&
          madeAts.length === 3 &&
          madeAts.join() === sourceAts.join() &&
          sourceAts[0] < 0.5,
        JSON.stringify({ sourceAts, madeAts, stored: phased.phases.map((p) => p.lineAt) }),
      );
      await backToProjects(other);
    } finally {
      await fresh.close();
    }
    carried = { kind, path: exportPath, title: exportedTitle };

    // Recovery (stage 7.4): a change that only reached the journal comes back after a crash.
    const projectHref = `${base}#/project/${exportedId}`;
    /** Opens the project in a new tab, retitles it, and crashes that tab before the save runs. */
    const crashAfterChange = async (title) => {
      const tab = await ctx.newPage();
      await tab.goto(projectHref);
      await tab.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      if (FIREFOX) {
        // Firefox has no CDP tab crash: the tab is closed instead, with the app's pagehide save
        // stopped first (a capturing listener at the window runs before the app's own).
        await tab.evaluate(() => window.addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true));
      }
      await tab.locator('.title-field__input').fill(title);
      await tab.locator('.title-field__input').press('Enter');
      // Wait for the journal entry (written at once), then crash before the save (300 ms later).
      const journaled = await tab
        .waitForFunction(
          async (id) => {
            const db = await new Promise((ok, fail) => {
              const r = indexedDB.open('endstate-db');
              r.onsuccess = () => ok(r.result);
              r.onerror = () => fail(r.error);
            });
            const count = await new Promise((ok) => {
              const r = db.transaction('journal').objectStore('journal').index('projectId').count(id);
              r.onsuccess = () => ok(r.result);
            });
            db.close();
            return count > 0;
          },
          exportedId,
          { timeout: 2000, polling: 10 },
        )
        .then(() => true, () => false);
      if (!FIREFOX) {
        const tabCdp = await ctx.newCDPSession(tab);
        // The renderer dies before it can answer, so neither call may be waited for without a limit.
        await Promise.race([tabCdp.send('Page.crash').catch(() => {}), wait(1500)]);
      }
      await Promise.race([tab.close().catch(() => {}), wait(1500)]);
      return journaled;
    };
    const journaled = await crashAfterChange('Na de crash');
    const reopened = await ctx.newPage();
    await reopened.goto(projectHref);
    const offeredBack = await reopened.getByTestId('restore-prompt').waitFor({ timeout: 8000 }).then(() => true, () => false);
    const promptText = offeredBack ? await reopened.getByTestId('restore-prompt').textContent() : '';
    if (offeredBack) await reopened.getByTestId('restore-yes').click();
    await reopened.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
    const restoredTitle = await reopened.locator('.title-field__input').inputValue();
    await reopened.reload();
    await reopened.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
    const restoredStays = (await reopened.locator('.title-field__input').inputValue()) === 'Na de crash';
    check(
      'recovery: after a crash before the save, the change is offered back, restored and stored',
      journaled && offeredBack && /1 change was not stored/.test(promptText) && restoredTitle === 'Na de crash' && restoredStays,
      `${journaled} / ${promptText.slice(0, 80)} / ${restoredTitle}`,
    );
    await reopened.close();
    // "Open as last saved" throws the unsaved change away.
    const journaled2 = await crashAfterChange('Weggegooid');
    const reopened2 = await ctx.newPage();
    await reopened2.goto(projectHref);
    const offered2 = await reopened2.getByTestId('restore-prompt').waitFor({ timeout: 8000 }).then(() => true, () => false);
    if (offered2) await reopened2.getByTestId('restore-no').click();
    await reopened2.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
    const keptTitle = await reopened2.locator('.title-field__input').inputValue();
    await reopened2.reload();
    const noPromptAgain = await reopened2
      .waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 })
      .then(async () => !(await reopened2.getByTestId('restore-prompt').count()), () => false);
    check(
      'recovery: "Open as last saved" discards the change and does not ask again',
      journaled2 && offered2 && keptTitle === 'Na de crash' && noPromptAgain,
      keptTitle,
    );
    // A stored project that fails the checks is reported and can be exported as it is stored.
    await reopened2.evaluate(async (id) => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      await new Promise((ok, fail) => {
        const tx = db.transaction('projects', 'readwrite');
        const store = tx.objectStore('projects');
        const get = store.get(id);
        get.onsuccess = () => store.put({ ...get.result, id: `${id}-damaged`, title: 'Beschadigd', paper: 'A4' });
        tx.oncomplete = ok;
        tx.onerror = () => fail(tx.error);
      });
      db.close();
    }, exportedId);
    await reopened2.goto(`${base}#/project/${exportedId}-damaged`);
    const reported = await reopened2.getByTestId('load-report').waitFor({ timeout: 8000 }).then(() => true, () => false);
    const [rescue] = await Promise.all([
      reopened2.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      reopened2.getByTestId('export-stored').click(),
    ]);
    let rescueOk = false;
    if (rescue) {
      const rescuePath = path.join(repo, `out/e2e-${kind}-damaged.endstate`);
      await rescue.saveAs(rescuePath);
      const files = unzipSync(new Uint8Array(fs.readFileSync(rescuePath)));
      rescueOk = JSON.parse(strFromU8(files['project.json'])).paper === 'A4' && rescue.suggestedFilename().startsWith('Beschadigd');
    }
    const nothingShown = await reopened2.getByTestId('readonly-none').isVisible();
    check(
      'a damaged stored project is reported, its data can be exported unchanged, and a broken paper shows no view',
      reported && rescueOk && nothingShown,
    );
    // Broken inside a list (here one phase): the rest is shown read-only, with what was left out.
    // The stored project itself is broken (its sketch rows belong to it), then put back unchanged.
    const brokenOne = (id, broken) =>
      reopened2.evaluate(
        async ([id, broken]) => {
          const db = await new Promise((ok, fail) => {
            const r = indexedDB.open('endstate-db');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => fail(r.error);
          });
          const before = await new Promise((ok, fail) => {
            const tx = db.transaction('projects', 'readwrite');
            const store = tx.objectStore('projects');
            const get = store.get(id);
            let old;
            get.onsuccess = () => {
              old = get.result;
              store.put(broken ?? { ...old, phases: [...old.phases, { id: 'kapot' }] });
            };
            tx.oncomplete = () => ok(old);
            tx.onerror = () => fail(tx.error);
          });
          db.close();
          return before;
        },
        [id, broken],
      );
    const original = await brokenOne(exportedId, null);
    await reopened2.goto(`${base}#/project/${exportedId}`);
    const view = reopened2.getByTestId('readonly-view');
    const shown = await view.waitFor({ timeout: 8000 }).then(() => true, () => false);
    const viewState = shown
      ? await view.evaluate((el) => ({
          inert: el.inert,
          paper: !!el.querySelector('[data-testid="paper"]'),
          drawn: el.querySelectorAll('svg').length,
        }))
      : { page: (await reopened2.locator('main').innerText()).slice(-200) };
    const leftOutText = shown ? await reopened2.getByText(/1 item that fails the checks is left out/).isVisible() : false;
    await brokenOne(exportedId, original);
    check(
      'a project broken in one phase is shown read-only, without that phase, and cannot be changed',
      shown && viewState.inert && viewState.paper && viewState.drawn > 0 && leftOutText,
      JSON.stringify(viewState),
    );
    await reopened2.goto(base);
    await reopened2.waitForSelector('[data-testid="project-list"]', { timeout: 8000 });
    await reopened2.locator('tr', { hasText: 'Beschadigd' }).getByRole('button', { name: 'Delete' }).click();
    await reopened2.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
    await reopened2.close();

    // Offline hash-route deep link (an app route that is not a file).
    const deep = await ctx.newPage();
    await deep.goto(base + '#/project/abc/sketch/def');
    const deepOk = await deep.waitForSelector('main[data-route="sketch"]', { timeout: 8000 }).then(
      () => true,
      () => false,
    );
    check('offline: a hash-route deep link loads the app at that route', deepOk);
    await deep.close();

    // Projects made before the app was called Endstate are copied from the old database (decision 39).
    await ctx.setOffline(false);
    const stored = await page.evaluate(async () => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      const all = (table) =>
        new Promise((ok, fail) => {
          const r = db.transaction(table).objectStore(table).getAll();
          r.onsuccess = () => ok(r.result);
          r.onerror = () => fail(r.error);
        });
      const result = { projects: await all('projects'), sketches: await all('sketches') };
      db.close();
      return result;
    });
    const other = await engine.launch(launchOptions);
    try {
      const oldUser = await guard(await other.newContext(), origin, seen).newPage();
      await oldUser.goto(base + 'favicon.svg'); // the same origin, without starting the app
      await oldUser.evaluate(async (data) => {
        const db = await new Promise((ok, fail) => {
          const r = indexedDB.open('nato-sketch-tool', 10); // Dexie's version 1
          r.onupgradeneeded = () => {
            r.result.createObjectStore('projects', { keyPath: 'id' });
            r.result.createObjectStore('sketches', { keyPath: 'id' }).createIndex('projectId', 'projectId');
          };
          r.onsuccess = () => ok(r.result);
          r.onerror = () => fail(r.error);
        });
        const tx = db.transaction(['projects', 'sketches'], 'readwrite');
        for (const p of data.projects) tx.objectStore('projects').put(p);
        for (const s of data.sketches) tx.objectStore('sketches').put(s);
        await new Promise((ok, fail) => {
          tx.oncomplete = ok;
          tx.onerror = () => fail(tx.error);
        });
        db.close();
      }, stored);
      await oldUser.goto(base);
      await oldUser.waitForSelector('[data-testid="project-list"]', { timeout: 8000 });
      const listed = await oldUser.locator('[data-project-id]').count();
      await oldUser.locator('[data-project-id] .project-list__title a').first().click();
      const opened = await oldUser.waitForSelector('.project-page', { timeout: 8000 }).then(
        () => true,
        () => false,
      );
      check(
        'projects from before the new name are listed and open',
        stored.projects.length > 0 && listed === stored.projects.length && opened,
        `${listed} of ${stored.projects.length}`,
      );
    } finally {
      await other.close();
    }

    // Update: publish a newer build, go online; the app must offer it, not apply it.
    await ctx.setOffline(false);
    build(V2);
    await page.reload();
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    const offered = await page.waitForSelector('[data-testid="update-banner"]', { timeout: 15000 }).then(
      () => true,
      () => false,
    );
    const stillV1 = (await appVersion(page)) === V1;
    check('update: a new version is offered while the old one keeps running', offered && stillV1);
    if (offered) {
      // A title still being typed when "Reload" is pressed: it is stored before the reload (7.4).
      await page.evaluate((id) => (location.hash = `#/project/${id}`), exportedId);
      await page.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      await page.locator('.title-field__input').fill('Voor de update');
      await Promise.all([
        page.waitForEvent('load', { timeout: 15000 }),
        page.getByRole('button', { name: 'Reload' }).click(),
      ]);
      check('update: after "Reload" the new version runs', (await appVersion(page)) === V2);
      await page.waitForSelector('.project-page [data-testid="paper"]', { timeout: 8000 });
      const afterUpdate = await page.locator('.title-field__input').inputValue();
      check('update: "Reload" first stores the change being typed', afterUpdate === 'Voor de update', afterUpdate);
    }

    // Server gone (launcher window closed, or the host is down): the app still opens.
    stopServer(server);
    await wait(500);
    const serverGone = await fetch(base).then(
      () => false,
      () => true,
    );
    await page.reload();
    const opens = (await appVersion(page)) !== null;
    check(
      'server stopped: the app still opens from the cache',
      serverGone && opens,
      serverGone ? '' : 'server still up',
    );
    // Stage 7.6: the whole run stayed on the app's own address and inside the host's CSP.
    check(
      'no request in the whole run went to another address than the app\'s own',
      seen.foreign.length === 0,
      [...new Set(seen.foreign)].slice(0, 5).join(' '),
    );
    if (kind === 'vite') {
      check(
        'the whole run broke no rule of the Content-Security-Policy in public/_headers',
        seen.csp.length === 0,
        [...new Set(seen.csp)].slice(0, 5).join(' | '),
      );
    }
  } catch (e) {
    fs.writeFileSync(path.join(repo, `out/e2e-err-${kind}.txt`), String(e));
    check('suite ran without errors', false, String(e).split('\n')[0]);
  } finally {
    await ctx?.close();
    stopServer(server);
    fs.rmSync(profile, { recursive: true, force: true });
  }
  return results;
}

// --only=vite or --only=launcher runs one half (while fixing a browser).
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const all = [
  ...(only === 'launcher' ? [] : await suite('vite', 4173)),
  ...(only === 'vite' ? [] : await suite('launcher', 8765)),
];
// Leave a normal build behind, not the e2e "newer version" one.
build(JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version);
fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
fs.writeFileSync(path.join(repo, `out/e2e-pwa-${BROWSER}.json`), JSON.stringify(all, null, 1));
const failed = all.filter((r) => !r.ok).length;
const skips = all.filter((r) => r.skipped);
const ran = all.length - skips.length;
console.log(`\n${BROWSER}: ${ran - failed}/${ran} checks passed${skips.length ? `, ${skips.length} skipped` : ''}`);
process.exit(failed ? 1 : 0);
