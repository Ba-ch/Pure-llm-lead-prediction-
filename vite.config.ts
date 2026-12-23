import { defineConfig } from 'vite';

// Set VITE_BASE to the GitHub Pages sub-path, e.g. "/lead-intent-scoring/".
// Default "/" works for custom domains and local dev.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  build: {
    target: 'es2022',
    sourcemap: true
  },
  assetsInclude: ['**/*.txt']
});
