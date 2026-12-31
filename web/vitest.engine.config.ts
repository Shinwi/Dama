import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/engine/**/*.spec.ts', 'src/fight/**/*.spec.ts'],
    environment: 'node',
    globals: true,
  },
});
