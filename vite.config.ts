import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the project under https://freddy811.github.io/torheit/
  base: '/torheit/',
  build: {
    target: 'es2022',
    // three.js alone is ~530 kB minified; that is expected for this game.
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
