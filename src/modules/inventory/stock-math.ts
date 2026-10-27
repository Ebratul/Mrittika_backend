import { Prisma, StockMovementType } from '../../generated/prisma/client.js';

type Decimal = Prisma.Decimal;

const ZERO = new Prisma.Decimal(0);

/** One stock statement row (business-rules §4.3). Quantities are magnitudes except adjustment. */
export interface StockRow {
  opening: Decimal;
  purchase: Decimal;
  total: Decimal;
  consumption: Decimal;
  waste: Decimal;
  adjustment: Decimal;
  closing: Decimal;
}

/**
 * Total = Opening + Purchase; Closing = Total − Consumption − Waste ± Adjustment. `opening` is the sum of all
 * signed movements before the day, so Opening(d+1) = Closing(d) holds by construction.
 */
export function stockRow(
  opening: Decimal,
  dayMovements: readonly { type: StockMovementType; quantity: Decimal }[],
): StockRow {
  const sum = (type: StockMovementType) =>
    dayMovements
      .filter((movement) => movement.type === type)
      .reduce((total, movement) => total.plus(movement.quantity), ZERO);
  // OPENING rows entered on the day itself count as stock found that morning.
  const start = opening.plus(sum(StockMovementType.OPENING));
  const purchase = sum(StockMovementType.PURCHASE);
  const consumption = sum(StockMovementType.CONSUMPTION).abs();
  const waste = sum(StockMovementType.WASTE).abs();
  const adjustment = sum(StockMovementType.ADJUSTMENT);
  const total = start.plus(purchase);
  return {
    opening: start,
    purchase,
    total,
    consumption,
    waste,
    adjustment,
    closing: total.minus(consumption).minus(waste).plus(adjustment),
  };
}

/** Stock value at the item's unit cost (the sheet's MRP), rounded to paisa. */
export function stockValue(quantity: Decimal, unitCost: Decimal): Decimal {
  return quantity.times(unitCost).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** Sign a movement quantity by its type: CONSUMPTION and WASTE are stored negative (check constraint). */
export function signedQuantity(type: StockMovementType, magnitude: Decimal): Decimal {
  return type === StockMovementType.CONSUMPTION || type === StockMovementType.WASTE
    ? magnitude.abs().negated()
    : magnitude;
}
