import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/Pure-llm-lead-prediction-/',
  
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['tests/**/*.test.ts']
  }
});
