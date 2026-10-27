import argon2 from 'argon2';

/** argon2id at OWASP's recommended cost; shared by the API and the seed so hashes verify the same way. */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 64 * 1024,
  timeCost: 3,
  parallelism: 4,
} as const;
