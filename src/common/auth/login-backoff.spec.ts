import { describe, expect, it } from 'vitest';

import { clientNetwork, throttleTracker } from './login-backoff.js';

describe('clientNetwork', () => {
  it.each([
    ['203.0.113.77', '203.0.113.0/24'],
    ['::ffff:203.0.113.77', '203.0.113.0/24'],
    ['2001:db8:abcd:12:1:2:3:4', '2001:db8:abcd:12::/64'],
    ['2001:DB8::1', '2001:db8::/64'],
    [null, 'unknown'],
  ])('%s → %s', (ip, network) => {
    expect(clientNetwork(ip)).toBe(network);
  });
});

describe('throttleTracker', () => {
  it('keeps IPv4 addresses apart and groups an IPv6 /64', () => {
    expect(throttleTracker('203.0.113.7')).toBe('203.0.113.7');
    expect(throttleTracker('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(throttleTracker('2001:db8:1:2:aaaa::1')).toBe(throttleTracker('2001:db8:1:2:bbbb::9'));
    expect(throttleTracker('2001:db8:1:2:aaaa::1')).not.toBe(throttleTracker('2001:db8:1:3::1'));
    expect(throttleTracker(null)).toBe('unknown');
  });
});
