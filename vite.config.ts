import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  server: {
    port: 3000,
    host: '127.0.0.1',
  },
  plugins: [react()],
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
