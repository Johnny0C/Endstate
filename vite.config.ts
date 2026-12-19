// Build config. PWA settings come from spike c (spikes/c-pwa/FINDINGS.md):
// - relative base, so one build works on any host path and from the zip launcher;
// - updates are offered, never forced (registerType 'prompt');
// - everything the app needs, fonts included, is precached: no runtime network use.
/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_DESCRIPTOR, APP_NAME } from './src/i18n/en';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};
// APP_VERSION lets the e2e test build a "newer" version to check the update prompt.
const appVersion = process.env.APP_VERSION ?? pkg.version;
// The short commit hash, shown in About so the owner can see which build is installed. Cloudflare's
// Git builds give it in WORKERS_CI_COMMIT_SHA; elsewhere git is asked. Empty when neither works.
function commitHash(): string {
  const ci = process.env.WORKERS_CI_COMMIT_SHA;
  if (ci) return ci.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

/**
 * `vite preview` stands in for the host, so it sends the headers of public/_headers (copied into the
 * build) as Cloudflare does: every rule whose path matches adds its headers. That file uses only exact
 * paths and a trailing "*". This puts the e2e suite under the real CSP.
 */
function hostHeaders(file: string): (url: string) => [string, string][] {
  if (!existsSync(file)) return () => [];
  const rules: { path: string; headers: [string, string][] }[] = [];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push({ path: line.trim(), headers: [] });
    else {
      const at = line.indexOf(':');
      rules.at(-1)?.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return (url) => {
    const p = url.split(/[?#]/)[0] ?? url;
    return rules
      .filter((r) => (r.path.endsWith('*') ? p.startsWith(r.path.slice(0, -1)) : p === r.path))
      .flatMap((r) => r.headers);
  };
}

export default defineConfig({
  base: './',
  resolve: {
    // Optional parts of jsPDF that the app never calls (src/export/unusedPdfFeature.ts).
    alias: Object.fromEntries(
      ['html2canvas', 'dompurify', 'canvg'].map((m) => [m, path.resolve('src/export/unusedPdfFeature.ts')]),
    ),
  },
  build: {
    // Vite inlines files under 4 KB as data: URLs. A few font subsets are that small, and the host's
    // CSP (font-src 'self', public/_headers) refuses fonts from data: URLs, so fonts stay files.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf)$/.test(file) ? false : undefined),
  },
  define: { __APP_VERSION__: JSON.stringify(appVersion), __APP_COMMIT__: JSON.stringify(commitHash()) },
  plugins: [
    react(),
    {
      name: 'host-headers',
      configurePreviewServer(server) {
        const headersFor = hostHeaders(
          path.resolve(server.config.root, server.config.build.outDir, '_headers'),
        );
        server.middlewares.use((req, res, next) => {
          for (const [name, value] of headersFor(req.url ?? '/')) {
            const old = res.getHeader(name);
            res.setHeader(name, old === undefined ? value : `${String(old)}, ${value}`);
          }
          next();
        });
      },
    },
    {
      // The product name lives in one place, src/i18n/en.ts; index.html has placeholders for it.
      name: 'app-name',
      transformIndexHtml: (html: string) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTOR%', APP_DESCRIPTOR),
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        // Relative, like start_url and scope: one build serves the host's root and the zip launcher.
        // Resolved against start_url, it is the app's root address on either.
        id: './',
        description: APP_DESCRIPTOR,
        start_url: './',
        scope: './',
        display: 'standalone',
        // Dark, not the brand's Paper: the app is dark (decision 16), so it must not flash light.
        background_color: '#1B2329',
        theme_color: '#1B2329',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff,woff2,ttf,json,txt}'],
        // Workbox leaves files over 2 MB out of the offline cache, with only a warning. The library that
        // draws lines and areas is larger.
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Vitest's file-system module cache (node_modules/.vitest-cache) went stale after new files or
    // a build, and then every suite failed with "Cannot read properties of undefined (reading
    // 'config')". The suite is small, so it runs without that cache.
    fsModuleCache: false,
  },
});
