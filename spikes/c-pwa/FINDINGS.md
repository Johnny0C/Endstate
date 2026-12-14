# Spike (c): offline PWA and install, findings

Date: 2026-12-14. Tools: `vite` 8.4.3, `vite-plugin-pwa` 2.0.0 (Workbox 7.4.1, `generateSW`), tested in Microsoft Edge through `playwright-core` 1.66.0 with a fresh browser profile per run.

## How to reproduce

```
cd spikes/c-pwa && npm ci
npm test          # builds, serves, runs 12 checks per server, prints PASS/FAIL (details: out/results.json)
npm run package   # builds out/nato-sketch-spike.zip (app/ + start.cmd + start.ps1)
```

**The test app** loads a real library (milsymbol draws an APP-6(E) Ver 1 symbol), a bundled font (Roboto via `@fontsource`), and reads and writes IndexedDB. It uses relative paths (`base: './'`), so one build works on any host path and from the zip.

## Results: 24 of 24 checks pass

Each check was run against both ways of serving the app:
- **`vite preview`**, standing in for the static HTTPS host
- **`launcher/start.ps1`**, the zip fallback, which uses only PowerShell and .NET (no install, no admin rights)

| Check | Vite preview | Zip launcher |
|---|---|---|
| The service worker takes control after the first visit | PASS | PASS |
| Installable: Chromium reports no installability errors (the same test that shows the install button) | PASS | PASS |
| The network is really cut: a fetch of an uncached file fails | PASS | PASS |
| The app loads with the network off | PASS | PASS |
| Offline: milsymbol draws the symbol | PASS | PASS |
| Offline: the bundled Roboto font loads | PASS | PASS |
| Offline: IndexedDB read and write work | PASS | PASS |
| Offline: a hash-route deep link (`#/projects/demo/sketch/1`) loads the app | PASS | PASS |
| A new version is detected and **offered**, while the old version keeps running | PASS | PASS |
| After the user clicks "Reload", the new version runs | PASS | PASS |
| **The server is stopped** (launcher window closed, or host down): the app still opens from the cache | PASS | PASS |
| `navigator.storage.persist()` answers | PASS (the answer is `false`, see below) | PASS |

The zip was also tested on its own: extracted to a temporary folder and started with `start.cmd`. It served the app with the correct content types for the service worker and manifest.

Size: the precache holds 41 files, 1.3 MB (milsymbol about 0.5 MB, plus Roboto font subsets). The zip is 0.65 MB.

## Findings that shape the design

1. **Use hash routes** (`#/project/…`). A nested path such as `/projects/demo/…` does not load offline: with relative asset paths, the files are requested under the nested folder. Hash routes work on any host path and inside the zip.
2. **Don't trust `navigator.onLine`.** It stayed `true` under offline emulation. The app never needs to know whether it's online, because it always works locally, so no feature should depend on that flag.
3. **Updates are offered, not forced** (`registerType: 'prompt'`). The app shows "New version available: Reload" and applies the update only when the user clicks. That way the code never changes mid-edit. Unsaved state must be flushed to IndexedDB before the reload.
4. **Persistent storage is not granted automatically.** `persist()` returned `false` in a fresh profile. Browsers usually grant it to installed or frequently used apps, but we can't count on it. That confirms the planned safeguards: the autosave journal, a visible "export backup" reminder, and a warning shown when persistence is denied.
5. **The zip launcher** is a double-click `start.cmd`, which runs `start.ps1`.
   - `localhost` counts as a secure context, so the service worker, offline mode and install all work exactly as over HTTPS.
   - Once the app has been opened (or installed), it starts even when the launcher isn't running.
   - The launcher only accepts requests from this computer (`localhost`).
   - Risk: a strict corporate PowerShell policy (for example AllSigned, set by group policy) may block `-ExecutionPolicy Bypass`. The fallback for that case is a signed script, or a tiny signed `.exe` server. To be checked on the target machines.
6. Security: `npm audit` reports 0 vulnerabilities in the runtime dependencies and 4 moderate ones in build-only tooling (not shipped).

## Not tested yet

- **The visible install flow** (clicking "Install app" in Edge or Chrome, then opening the installed app from the Start menu with Wi-Fi off). The automated test used Chromium's installability check, which is the condition for that button, but no person clicked it. A manual check takes 2 minutes:
  1. `npm run package`
  2. extract the zip and double-click `start.cmd`
  3. install the app from the address bar
  4. close everything, turn off the network, and open the app from the Start menu
- Firefox. Firefox on desktop does not install PWAs, but offline caching should still work there. Not run.
- Safari, and any mobile device.
- The real internal HTTPS host, including its certificate and any proxy that might strip headers.
- Storage limits and eviction under disk pressure.
