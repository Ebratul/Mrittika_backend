import type { UserRole } from '../../generated/prisma/client.js';

export const Audience = { Staff: 'staff', Customer: 'customer' } as const;
export type Audience = (typeof Audience)[keyof typeof Audience];

export interface StaffPrincipal {
  kind: 'staff';
  id: string;
  role: UserRole;
  email: string;
  name: string;
  mustChangePassword: boolean;
}

export interface CustomerPrincipal {
  kind: 'customer';
  id: string;
  phone: string;
}

export type Principal = StaffPrincipal | CustomerPrincipal;

/** Set on the Express request by AuthGuard. */
export interface AuthenticatedRequest {
  principal?: Principal;
}
