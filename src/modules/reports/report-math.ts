import type { OrderItem } from '../../generated/prisma/client.js';

/** Persons on a line: a dala variant is per piece; set menus and events already count persons. */
export function linePersons(item: Pick<OrderItem, 'persons' | 'quantity' | 'variantId'>): number {
  if (item.persons === null) return 0;
  return item.variantId ? item.persons * item.quantity : item.persons;
}
