import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A casca React + Astryx é compilada para public/assets (nomes com hash +
// manifest, que o server.mjs usa para apontar o HTML aos arquivos certos)
// e servida junto das telas vanilla existentes. O build roda no Docker
// (multi-stage); em runtime só o Node + pg são necessários.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'public/assets',
    emptyOutDir: true,
    cssCodeSplit: false,
    manifest: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: 'web/main.jsx',
      output: {
        entryFileNames: 'astryx-shell-[hash].js',
        chunkFileNames: '[name]-[hash].js',
        assetFileNames: '[name]-[hash][extname]',
      },
    },
  },
});
