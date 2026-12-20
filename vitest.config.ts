import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Modules are decorator metadata only; the e2e suite proves the wiring.
      exclude: [
        'src/main.ts',
        'src/generated/**',
        'src/**/*.spec.ts',
        'src/**/*.module.ts',
        // Exercised through HTTP and measured by `pnpm test:e2e:cov` with 80% thresholds.
        'src/modules/{auth,users,customers,audit,catalog,menus,content,chatbot,delivery,orders,payments,bookings,inventory,purchases,expenses,reports}/**',
      ],
      // Starting floor while the codebase is mostly wiring; raised in Phase 15.
      thresholds: { lines: 60, functions: 60, branches: 60, statements: 60 },
    },
  },
});
