import { defineConfig } from 'vite';

// File names stay fixed (no hashes) so that a new build replaces the old one
// wherever it is hosted. `base: './'` lets it run from any folder.
export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    modulePreload: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
