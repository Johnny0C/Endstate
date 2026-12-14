// Spike (c): minimal offline-first PWA. APP_VERSION lets the test build a "v2" to check updates.
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './', // relative paths, so the same build works from any folder or host path
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? '1') },
  plugins: [
    VitePWA({
      registerType: 'prompt', // never swap code under a user mid-edit; ask first
      injectRegister: false,
      manifest: {
        name: 'NATO Operational Sketch Tool (spike)',
        short_name: 'Sketch spike',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1f4e79',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      workbox: {
        // Precache everything the app needs, fonts included; no runtime network dependency.
        globPatterns: ['**/*.{js,css,html,png,svg,woff,woff2,ttf,json}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
