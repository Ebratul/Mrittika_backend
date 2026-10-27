/** Every audited action. AuditLog.action stays a string column; this is the closed set in code (ADR 0006). */
export const AuditAction = {
  LoginSucceeded: 'auth.login.succeeded',
  LoginFailed: 'auth.login.failed',
  RefreshReuse: 'auth.refresh.reuse',
  LogoutAll: 'auth.logout.all',
  PasswordChanged: 'auth.password.changed',
  StaffCreate: 'staff.create',
  StaffUpdate: 'staff.update',
  StaffResetPassword: 'staff.password.reset',
  StaffDeactivate: 'staff.deactivate',
  StaffActivate: 'staff.activate',
  CustomerUpdate: 'customer.update',
  CustomerBlock: 'customer.block',
  CustomerUnblock: 'customer.unblock',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AuditEntity = {
  User: 'User',
  Customer: 'Customer',
  RefreshToken: 'RefreshToken',
} as const;

export type AuditEntity = (typeof AuditEntity)[keyof typeof AuditEntity];
