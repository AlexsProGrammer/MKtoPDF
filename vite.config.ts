import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    server: {
      port: 3000,
      host: '127.0.0.1',
    },
    plugins: [react()],
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(__dirname, '.') },
        { find: /^pagedjs$/, replacement: path.resolve(__dirname, 'node_modules/pagedjs/dist/paged.js') },
        { find: /^pagedjs\/dist\/paged\.js$/, replacement: path.resolve(__dirname, 'node_modules/pagedjs/dist/paged.js') },
      ]
    },
    worker: {
      format: 'es',
    }
  };
});
