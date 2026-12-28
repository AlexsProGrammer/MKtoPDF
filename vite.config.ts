import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  server: {
    port: 3000,
    host: '127.0.0.1',
  },
  plugins: [
    react(),
    // Keeps a copy of the whole app in the browser, so that it opens without a connection.
    // To switch this off again, publish one build with `selfDestroying: true`.
    VitePWA({
      // A new version waits until the user chooses to reload.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'MKtoPDF',
        short_name: 'MKtoPDF',
        description: 'Write Markdown and export it as a PDF, in your browser.',
        theme_color: '#4f46e5',
        background_color: '#f9fafb',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // All supported browsers use woff2, so the other font formats are left out.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,txt}'],
        // The largest diagram parts are over the default limit of 2 MiB.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, '.') },
      // The browser version of this package needs a DOM, which workers do not have.
      { find: /^decode-named-character-reference$/, replacement: path.resolve(__dirname, 'node_modules/decode-named-character-reference/index.js') },
      { find: /^pagedjs$/, replacement: path.resolve(__dirname, 'node_modules/pagedjs/dist/paged.js') },
      { find: /^pagedjs\/dist\/paged\.js$/, replacement: path.resolve(__dirname, 'node_modules/pagedjs/dist/paged.js') },
    ]
  },
  build: {
    rollupOptions: {
      output: {
        // The editor is needed at once, but rarely changes, so browsers can keep it over releases.
        manualChunks: (id) => (/node_modules\/(@codemirror|@lezer|@uiw|codemirror|style-mod|w3c-keyname|crelt)\//.test(id) ? 'editor' : undefined),
      },
    },
  },
  worker: {
    format: 'es',
  }
});
