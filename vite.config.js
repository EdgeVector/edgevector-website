import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const generated = fileURLToPath(new URL('./.generated/', import.meta.url));

export default defineConfig({
  root: generated,
  appType: 'mpa',
  publicDir: fileURLToPath(new URL('./public/', import.meta.url)),
  resolve: {
    alias: { '/src': fileURLToPath(new URL('./src/', import.meta.url)) },
  },
  build: {
    outDir: fileURLToPath(new URL('./dist/', import.meta.url)),
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(['index', 'purpose', 'projects', 'involved', '404']
        .map(page => [page, `${generated}${page}.html`])),
    },
  },
});
