// Build config. PWA settings come from spike c (spikes/c-pwa/FINDINGS.md):
// - relative base, so one build works on any host path and from the zip launcher;
// - updates are offered, never forced (registerType 'prompt');
// - everything the app needs, fonts included, is precached: no runtime network use.
/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_DESCRIPTOR, APP_NAME } from './src/i18n/en';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};
// APP_VERSION lets the e2e test build a "newer" version to check the update prompt.
const appVersion = process.env.APP_VERSION ?? pkg.version;

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    react(),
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
        description: APP_DESCRIPTOR,
        start_url: './',
        scope: './',
        display: 'standalone',
        // Dark, not the brand's Paper: the app is dark (decision 16), so it must not flash light.
        background_color: '#1B2421',
        theme_color: '#1B2421',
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
