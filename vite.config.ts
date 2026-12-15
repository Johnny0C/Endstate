// Build config. PWA settings come from spike c (spikes/c-pwa/FINDINGS.md):
// - relative base, so one build works on any host path and from the zip launcher;
// - updates are offered, never forced (registerType 'prompt');
// - everything the app needs, fonts included, is precached: no runtime network use.
/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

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
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'NATO Operational Sketch Tool',
        short_name: 'Sketch Tool',
        description: 'Operational sketches and planning sheets with APP-6(E) symbols. Works offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0f1418',
        theme_color: '#0f1418',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff,woff2,ttf,json,txt}'],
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
