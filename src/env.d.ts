/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

/** App version, from package.json (or APP_VERSION when the e2e test builds a newer one). */
declare const __APP_VERSION__: string;

/** Short git commit hash of the build, or "" when it was unknown at build time. */
declare const __APP_COMMIT__: string;
