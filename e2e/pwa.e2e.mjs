// End-to-end: offline operation, install, deep links, About and the update prompt, in Microsoft
// Edge (playwright-core, no browser download). Adapted from spikes/c-pwa/test.mjs.
// Runs every check against both ways of serving the build:
//   vite    = `vite preview`, standing in for the static HTTPS host
//   launcher = launcher/start.ps1 on the fixed port 8765, the zip fallback
// Prints one PASS/FAIL line per check; details go to out/e2e-pwa.json (git-ignored).
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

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

async function suite(kind, port) {
  const base = `http://localhost:${port}/`;
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ kind, name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} [${kind}] ${name}${detail ? ' (' + detail + ')' : ''}`);
  };

  build(V1);
  const server = startServer(kind, port);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nsk-e2e-'));
  let ctx;
  try {
    await waitForUrl(base);
    ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true });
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

    const cdp = await ctx.newCDPSession(page);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    check(
      'installable (no Chromium installability errors)',
      installabilityErrors.length === 0,
      installabilityErrors.map((e) => e.errorId).join(', '),
    );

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
        roboto: [...document.fonts].some((f) => f.family.includes('Roboto') && f.status === 'loaded'),
        icon: !!icon && icon.complete && icon.naturalWidth > 0,
      };
    });
    check('network really blocked (an uncached fetch fails)', offline.networkBlocked);
    check('offline: the app loads (start screen shown)', offline.title === 'Projects', offline.title);
    check('offline: the bundled Roboto font is loaded', offline.roboto);
    check('offline: the app icon loads', offline.icon);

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
    await page.keyboard.press('Escape');
    check('About closes with Esc', !(await page.locator('dialog[open]').count()));

    // Projects (stages 2.2, 2.3), still offline: create through the dialog, check the page shape,
    // rename, undo/redo, persist, list, delete.
    const created = [];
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
        return {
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
      await backToProjects(page);
    }
    // The rest works on the first project.
    await page.goto(created[0]);
    await page.waitForSelector('.project-page', { timeout: 8000 });
    const projectUrl = page.url();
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
    await page.mouse.move(handle.x + handle.width / 2, handle.y - 400, { steps: 8 });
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
      () => document.querySelector('[data-testid="save-status"]')?.textContent === 'Saved in this browser',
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
    await backToProjects(page);
    const rows = page.locator('[data-testid="project-list"] tbody tr');
    const row = rows.filter({ hasText: 'Oefening Noord' });
    const rowText = (await row.first().textContent()) ?? '';
    check(
      'start screen lists all projects, the last changed first, with paper and dd-mm-yyyy time',
      (await rows.count()) === 3 &&
        ((await rows.first().textContent()) ?? '').includes('Oefening Noord') &&
        rowText.includes('A4 portrait') &&
        /\d{2}-\d{2}-\d{4} \d{4}/.test(rowText),
      rowText,
    );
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

    // Offline hash-route deep link (an app route that is not a file).
    const deep = await ctx.newPage();
    await deep.goto(base + '#/project/abc/sketch/def');
    const deepOk = await deep.waitForSelector('main[data-route="sketch"]', { timeout: 8000 }).then(
      () => true,
      () => false,
    );
    check('offline: a hash-route deep link loads the app at that route', deepOk);
    await deep.close();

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
      await Promise.all([
        page.waitForEvent('load', { timeout: 15000 }),
        page.getByRole('button', { name: 'Reload' }).click(),
      ]);
      check('update: after "Reload" the new version runs', (await appVersion(page)) === V2);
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
  } catch (e) {
    check('suite ran without errors', false, String(e).split('\n')[0]);
  } finally {
    await ctx?.close();
    stopServer(server);
    fs.rmSync(profile, { recursive: true, force: true });
  }
  return results;
}

const all = [...(await suite('vite', 4173)), ...(await suite('launcher', 8765))];
// Leave a normal build behind, not the e2e "newer version" one.
build(JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version);
fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
fs.writeFileSync(path.join(repo, 'out/e2e-pwa.json'), JSON.stringify(all, null, 1));
const failed = all.filter((r) => !r.ok).length;
console.log(`\n${all.length - failed}/${all.length} checks passed`);
process.exit(failed ? 1 : 0);
