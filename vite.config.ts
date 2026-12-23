import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Pure-llm-lead-prediction-/',
  build: {
    target: 'es2022',
    sourcemap: true
  },
  assetsInclude: ['**/*.txt']
});
