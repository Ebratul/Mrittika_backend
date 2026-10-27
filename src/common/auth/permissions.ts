import { UserRole } from '../../generated/prisma/client.js';

/** Every permission an admin route can require. docs/rbac.md shows ROLE_PERMISSIONS; a test keeps them equal. */
export const Permission = {
  StaffManage: 'staff:manage',
  SettingsManage: 'settings:manage',
  AuditRead: 'audit:read',
  CustomersRead: 'customers:read',
  CustomersWrite: 'customers:write',
  CatalogWrite: 'catalog:write',
  MenusWrite: 'menus:write',
  ContentWrite: 'content:write',
  ZonesWrite: 'zones:write',
  RidersWrite: 'riders:write',
  BookingsRead: 'bookings:read',
  BookingsWrite: 'bookings:write',
  OrdersRead: 'orders:read',
  OrdersWrite: 'orders:write',
  OrdersReadToday: 'orders:read:today',
  OrdersPrepare: 'orders:prepare',
  DeliveriesOwn: 'deliveries:own',
  PaymentsRead: 'payments:read',
  PaymentsWrite: 'payments:write',
  PurchasesWrite: 'purchases:write',
  ExpensesWrite: 'expenses:write',
  InventoryRead: 'inventory:read',
  InventoryWrite: 'inventory:write',
  StockConsume: 'stock:consume',
  ReportsRead: 'reports:read',
  ReportsWrite: 'reports:write',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(Permission);

const P = Permission;

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, ReadonlySet<Permission>>> = {
  [UserRole.SUPER_ADMIN]: new Set(ALL_PERMISSIONS),
  [UserRole.MANAGER]: new Set([
    P.CustomersRead,
    P.CustomersWrite,
    P.CatalogWrite,
    P.MenusWrite,
    P.ContentWrite,
    P.ZonesWrite,
    P.RidersWrite,
    P.BookingsRead,
    P.BookingsWrite,
    P.OrdersRead,
    P.OrdersWrite,
    P.OrdersReadToday,
    P.OrdersPrepare,
    P.PaymentsRead,
    P.InventoryRead,
    P.ReportsRead,
  ]),
  [UserRole.ACCOUNTANT]: new Set([
    P.CustomersRead,
    P.BookingsRead,
    P.OrdersRead,
    P.OrdersReadToday,
    P.PaymentsRead,
    P.PaymentsWrite,
    P.PurchasesWrite,
    P.ExpensesWrite,
    P.InventoryRead,
    P.InventoryWrite,
    P.StockConsume,
    P.ReportsRead,
    P.ReportsWrite,
  ]),
  [UserRole.KITCHEN]: new Set([
    P.OrdersReadToday,
    P.OrdersPrepare,
    P.InventoryRead,
    P.StockConsume,
  ]),
  [UserRole.RIDER]: new Set([P.DeliveriesOwn]),
};

export function permissionsFor(role: UserRole): Permission[] {
  return ALL_PERMISSIONS.filter((permission) => ROLE_PERMISSIONS[role].has(permission));
}

export function roleHas(role: UserRole, required: readonly Permission[]): boolean {
  return required.every((permission) => ROLE_PERMISSIONS[role].has(permission));
}
