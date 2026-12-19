# Putting Endstate online (Cloudflare)

Written for: the owner. Decision 64; stage 7.6 of `docs/phase7/plan.md`.

Endstate is only files. Cloudflare serves them over HTTPS from your own address; there is no server program, database or account system, and project data never leaves the user's browser. The repository already holds everything Cloudflare needs:

| File | What it does |
| --- | --- |
| `wrangler.jsonc` | Tells Cloudflare to serve the `dist/` folder, with no Worker script. |
| `public/_headers` | Security policy (CSP) and caching rules. Copied into `dist/` by the build. |
| `public/robots.txt` | Keeps search engines out (together with the `X-Robots-Tag` header). |
| `scripts/check-deploy.mjs` | `npm run check:deploy`: checks a deployed address. It only reads. |

Claude never logs in to Cloudflare, deploys or changes DNS unless you ask for it in that session. You do the steps below.

## Before you start: three choices

1. **The address:** `endstate.tdelta.nl` (chosen by the owner, 2026-12-19; endstate.nl, .com and .org are taken).
2. **Whether the DNS of tdelta.nl moves to Cloudflare.** A Cloudflare custom domain needs the domain as an active Cloudflare zone, which means changing the nameservers at your registrar. That moves the management of *all* the domain's DNS records, email included.
3. **How to deploy:** Git-connected builds in Cloudflare (recommended: every push to `main` builds and deploys, and no token is kept anywhere on your computer or in the repository), or `npm run deploy` by hand from your computer.

## One address only

Browser storage belongs to the address. Projects saved on `endstate-xyz.workers.dev` are not visible on `endstate.tdelta.nl`, and they are lost to the user once that address is switched off. So:

- Use the `workers.dev` address only for the first test. **Never keep real projects there.**
- Once the custom domain works, switch `workers.dev` and preview addresses off (step 6).
- The zip with `start.cmd` (port 8765) is a separate address too. Moving between the hosted app and the zip goes through Export and Import project.

## Steps

### 1. Cloudflare account
Create an account at dash.cloudflare.com, or use your existing one, and turn on two-factor sign-in (My Profile → Authentication).

### 2. Add tdelta.nl to Cloudflare (only if its DNS is not there yet)
1. At your registrar, write down or export **every** DNS record of the domain. Email records matter most: MX, and the TXT records for SPF, DKIM and DMARC.
2. In Cloudflare: Add a domain. Cloudflare reads the existing records; compare them with your list and add what is missing.
3. Change the nameservers at your registrar to the two Cloudflare gives you. This can take from minutes to a day.
4. When Cloudflare shows the domain as **Active**, send yourself a test email to check that mail still arrives.

### 3. Create the Worker

**Git-connected (recommended):** Workers & Pages → Create → Import a repository → pick `Johnny0C/Endstate`. Settings:
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: the repository root; production branch `main`.

Cloudflare then builds and deploys on every push to `main`. The commit hash is shown in About (Version 0.7.0 (build abc1234)), so you can see which build is installed.

**By hand instead:** on your computer, `npx wrangler login` once, then `npm run build` and `npm run deploy`.

The first deploy gives a `https://endstate.<account>.workers.dev` address. Open it to see that the app loads. Do not save real projects there.

### 4. Add the custom domain
Either in the dashboard (the Worker → Settings → Domains & Routes → Add → Custom domain → `endstate.tdelta.nl`), or ask Claude to add this to `wrangler.jsonc` and deploy again:

```jsonc
"routes": [{ "pattern": "endstate.tdelta.nl", "custom_domain": true }]
```

Cloudflare creates the DNS record and the HTTPS certificate itself.

### 5. Check the address
```
npm run check:deploy -- endstate.tdelta.nl
```
It checks HTTPS, that `/`, `/index.html`, `/sw.js` and `/manifest.webmanifest` each have exactly one `Cache-Control: no-cache`, that program files under `/assets/` are kept for a year, the security headers (exactly as in `public/_headers`), the "not findable" settings and every app icon. All lines must say PASS.

If a `Cache-Control` line shows two values joined by a comma (for example `public, max-age=0, must-revalidate, no-cache`), Cloudflare added its own default to ours: tell Claude, and the rule is changed so that each path gets one value.

### 6. Switch off the temporary addresses
In `wrangler.jsonc` set `"workers_dev": false` and `"preview_urls": false`, commit, and deploy again (a push does this with Git builds). Then:
```
npm run check:deploy -- endstate.tdelta.nl --old endstate.<account>.workers.dev
```
The last line checks that the `workers.dev` address no longer serves the app.

### 7. Install and test offline
Open `https://endstate.tdelta.nl` in Edge or Chrome, click Install, open the installed app, make a small project, close it. Switch the network off (or unplug), open the app again: the project must be there and everything must work. About shows the version and build.

## Updates
A new deploy does not change a running app by surprise: the app shows "A new version is available" with a Reload button. Reload first stores whatever is being typed and waits for the save; it never reloads while a save is still running. Projects saved by an older version open in the newer one (the stored format has migrations, and e2e opens databases of earlier versions).

## Security policy
`public/_headers` sets a Content-Security-Policy that lets the app load only its own files and talk only to its own address (`connect-src 'self'`). That is what makes "nothing leaves the device" enforceable by the browser, not only promised. The e2e suite runs the whole app under this policy and fails on any violation and on any request to another address.
- Never loosen `script-src` or `connect-src`. If something breaks under the policy, the code is fixed.
- What came up when the suite first ran under it (stage 7.6): Vite had inlined a few tiny font files as `data:` addresses, which `font-src 'self'` refuses; the build now keeps fonts as files. And Zod (the data checker) probed once whether it may generate code with `new Function`; the app now tells it not to (`src/model/zodConfig.ts`). Nothing else: `style-src` works without `'unsafe-inline'`.
- `Strict-Transport-Security` has no `includeSubDomains` or `preload`, because tdelta.nl may serve other sites.
- **Findable in search:** not, by default. To change that, remove the `X-Robots-Tag` line from `public/_headers` and change `robots.txt`.

## Good to know
- Browsers can clear their storage (the user, or the browser when the disk is full). The project file from Export is the real backup; the start screen reminds users after 7 days.
- Cloudflare redirects `/index.html` to `/`. The service worker handles that; `check:deploy` follows the redirect.
- No API token, account id or `.dev.vars` belongs in the repository. With Git builds none is needed at all.
