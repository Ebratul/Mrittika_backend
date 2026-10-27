import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Modules are decorator metadata only; the e2e suite proves the wiring.
      exclude: ['src/main.ts', 'src/generated/**', 'src/**/*.spec.ts', 'src/**/*.module.ts'],
      // Starting floor while the codebase is mostly wiring; raised in Phase 15.
      thresholds: { lines: 60, functions: 60, branches: 60, statements: 60 },
    },
  },
});
