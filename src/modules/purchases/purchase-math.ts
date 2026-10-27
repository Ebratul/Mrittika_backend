import { Prisma } from '../../generated/prisma/client.js';

/** qty × unitCost, half up to paisa, as on a handwritten bazar slip. */
export function lineTotal(quantity: Prisma.Decimal, unitCost: Prisma.Decimal): Prisma.Decimal {
  return quantity.times(unitCost).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
