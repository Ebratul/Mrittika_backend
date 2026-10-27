import { describe, expect, it } from 'vitest';

import { testConfig } from '../../test/support/unit.js';

describe('AppConfig', () => {
  it('exposes typed values', () => {
    expect(testConfig({ PORT: '5000' }).get('PORT')).toBe(5000);
  });

  it.each([
    ['development', true, false],
    ['test', false, false],
    ['production', false, true],
  ] as const)(
    'NODE_ENV=%s → isDevelopment %s, isProduction %s',
    (nodeEnv, development, production) => {
      const config = testConfig({ NODE_ENV: nodeEnv });
      expect(config.isDevelopment).toBe(development);
      expect(config.isProduction).toBe(production);
    },
  );
});
