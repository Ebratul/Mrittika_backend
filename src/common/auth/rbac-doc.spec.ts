import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { UserRole } from '../../generated/prisma/client.js';
import { ALL_PERMISSIONS, ROLE_PERMISSIONS } from './permissions.js';

const ROLES = Object.values(UserRole);

describe('docs/rbac.md', () => {
  it('shows exactly the permission map', () => {
    const doc = readFileSync('docs/rbac.md', 'utf8');
    const rows = doc
      .split('\n')
      .filter((line) => line.startsWith('| `') && line.includes(':'))
      .map((line) => line.split('|').map((cell) => cell.trim()))
      .filter((cells) => cells.length === ROLES.length + 3);
    const documented: Record<string, string[]> = Object.fromEntries(
      rows.map((cells): [string, string[]] => [
        (cells[1] ?? '').replaceAll('`', ''),
        ROLES.filter((_, index) => cells[index + 2] === '✓'),
      ]),
    );
    const actual = Object.fromEntries(
      ALL_PERMISSIONS.map((permission) => [
        permission,
        ROLES.filter((role) => ROLE_PERMISSIONS[role].has(permission)),
      ]),
    );
    expect(documented).toEqual(actual);
  });
});
