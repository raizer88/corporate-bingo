import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    reporters: ['default'],
    // Worker threads invece dei processi figli: più leggero e compatibile con
    // ambienti che non permettono pipe fra processi.
    pool: 'threads',
  },
});
