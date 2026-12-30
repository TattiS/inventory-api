// Quantities are stored as whole thousandths, so sums have no floating-point errors (ADR 0003).
const THOUSANDTHS = 1000;

/** Returns `undefined` if the number has more decimal places than can be stored. */
export function toThousandths(quantity: number): number | undefined {
  // The product can have a floating-point error (1.005 * 1000 < 1005), so round it and check
  // that the result still means the same number.
  const thousandths = Math.round(quantity * THOUSANDTHS);
  return fromThousandths(thousandths) === quantity ? thousandths : undefined;
}

export function fromThousandths(thousandths: number): number {
  return thousandths / THOUSANDTHS;
}
