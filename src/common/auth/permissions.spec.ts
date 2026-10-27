import { describe, expect, it } from 'vitest';

import { UserRole } from '../../generated/prisma/client.js';
import {
  ALL_PERMISSIONS,
  Permission,
  permissionsFor,
  ROLE_PERMISSIONS,
  roleHas,
} from './permissions.js';

describe('permissions map', () => {
  it('gives SUPER_ADMIN every permission', () => {
    expect(permissionsFor(UserRole.SUPER_ADMIN)).toEqual(ALL_PERMISSIONS);
  });

  it('only refers to declared permissions and has a unique value per key', () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    for (const granted of Object.values(ROLE_PERMISSIONS)) {
      for (const permission of granted) expect(ALL_PERMISSIONS).toContain(permission);
    }
  });

  it('keeps staff, settings and audit to SUPER_ADMIN', () => {
    for (const role of [UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.KITCHEN, UserRole.RIDER]) {
      expect(roleHas(role, [Permission.StaffManage])).toBe(false);
      expect(roleHas(role, [Permission.SettingsManage])).toBe(false);
      expect(roleHas(role, [Permission.AuditRead])).toBe(false);
    }
  });

  it('matches the role descriptions in docs/rbac.md', () => {
    expect(
      roleHas(UserRole.MANAGER, [
        Permission.CatalogWrite,
        Permission.OrdersWrite,
        Permission.ReportsRead,
      ]),
    ).toBe(true);
    expect(roleHas(UserRole.MANAGER, [Permission.PaymentsWrite])).toBe(false);
    expect(roleHas(UserRole.MANAGER, [Permission.ReportsWrite])).toBe(false);
    expect(
      roleHas(UserRole.ACCOUNTANT, [
        Permission.PaymentsWrite,
        Permission.InventoryWrite,
        Permission.OrdersRead,
      ]),
    ).toBe(true);
    expect(roleHas(UserRole.ACCOUNTANT, [Permission.OrdersWrite])).toBe(false);
    expect(permissionsFor(UserRole.KITCHEN)).toEqual([
      Permission.OrdersReadToday,
      Permission.OrdersPrepare,
      Permission.InventoryRead,
      Permission.StockConsume,
    ]);
    expect(permissionsFor(UserRole.RIDER)).toEqual([Permission.DeliveriesOwn]);
  });

  it('requires every listed permission', () => {
    expect(roleHas(UserRole.KITCHEN, [Permission.StockConsume, Permission.CustomersRead])).toBe(
      false,
    );
    expect(roleHas(UserRole.KITCHEN, [])).toBe(true);
  });
});
