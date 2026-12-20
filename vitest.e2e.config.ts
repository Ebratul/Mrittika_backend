import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e-spec.ts'],
    environment: 'node',
    globalSetup: ['test/setup/global-setup.ts'],
    setupFiles: ['test/setup/env.ts'],
    // Containers are shared, so files run one after another.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage/e2e',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/generated/**', 'src/**/*.spec.ts'],
      // Exercised end to end; each module is held to the floor on its own, so a weak one cannot hide.
      thresholds: Object.fromEntries(
        [
          'src/modules/auth/**',
          'src/modules/users/**',
          'src/modules/customers/**',
          'src/modules/audit/**',
          'src/modules/catalog/**',
          'src/modules/menus/**',
          'src/modules/content/**',
          'src/modules/chatbot/**',
          'src/modules/delivery/**',
          'src/modules/orders/**',
          'src/modules/payments/**',
          'src/modules/bookings/**',
          'src/modules/inventory/**',
          'src/modules/purchases/**',
          'src/modules/expenses/**',
          'src/modules/reports/**',
        ].map((glob) => [glob, { lines: 80, functions: 80, branches: 70, statements: 80 }]),
      ),
    },
  },
});
