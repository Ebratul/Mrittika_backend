import type { Customer, CustomerAddress, DeliveryZone } from '../../generated/prisma/client.js';
import type { AddressDto, CustomerSummaryDto } from './customer.interface.js';

export type AddressWithZone = CustomerAddress & {
  zone: Pick<DeliveryZone, 'id' | 'nameBn' | 'nameEn'>;
};

export const ZONE_REF = { select: { id: true, nameBn: true, nameEn: true } } as const;

export function toAddressDto(address: AddressWithZone): AddressDto {
  return {
    id: address.id,
    label: address.label,
    addressLine: address.addressLine,
    landmark: address.landmark,
    isDefault: address.isDefault,
    zone: address.zone,
  };
}

export function toCustomerSummary(customer: Customer): CustomerSummaryDto {
  return {
    id: customer.id,
    phone: customer.phone,
    name: customer.name,
    email: customer.email,
    isBlocked: customer.isBlocked,
    lastLoginAt: customer.lastLoginAt?.toISOString() ?? null,
    createdAt: customer.createdAt.toISOString(),
  };
}
