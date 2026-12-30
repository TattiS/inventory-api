import { desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { movements, workers, type Movement, type Product, type Worker } from '../../db/schema.js';
import type { ProductView } from './products.js';
import { fromThousandths, toThousandths } from './quantity.js';

const MAX_QUANTITY = 1_000_000;
const MAX_NOTE_LENGTH = 500;

export type MovementInput = Pick<Movement, 'quantityThousandths' | 'note'>;

type Author = Pick<Worker, 'id' | 'username'>;

export type MovementView = Pick<Movement, 'id' | 'type' | 'note'> & {
  quantity: number;
  /** ISO 8601. */
  createdAt: string;
  worker: Author;
};

/** The input breaks a rule for movements. The message is safe to show. */
export class InvalidMovementError extends Error {
  override name = 'InvalidMovementError';
}

/** A write-off is larger than the stock level. The message is safe to show. */
export class InsufficientStockError extends Error {
  override name = 'InsufficientStockError';

  constructor(readonly stockLevel: number) {
    super('Insufficient stock');
  }
}

/**
 * Checks and normalizes untrusted input for a product counted in `unit`.
 * Throws `InvalidMovementError` if it breaks a rule.
 */
export function parseMovementInput(
  input: Record<string, unknown>,
  unit: Product['unit'],
): MovementInput {
  return {
    quantityThousandths: parseQuantity(input.quantity, unit),
    note: parseNote(input.note),
  };
}

/**
 * Throws `InsufficientStockError` if a write-off is larger than the stock level of `product`.
 * Read `product` in the same `BEGIN IMMEDIATE` transaction, so that its stock level is current.
 */
export function recordMovement(
  db: Db,
  type: Movement['type'],
  product: Pick<ProductView, 'id' | 'stockLevel'>,
  worker: Author,
  input: MovementInput,
): MovementView {
  // Exact: both sides are whole thousandths converted in the same way.
  if (type === 'write-off' && fromThousandths(input.quantityThousandths) > product.stockLevel) {
    throw new InsufficientStockError(product.stockLevel);
  }
  const movement = db
    .insert(movements)
    .values({
      ...input,
      productId: product.id,
      workerId: worker.id,
      type,
      createdAt: new Date(),
    })
    .returning()
    .get();
  return toView(movement, worker);
}

/** Newest first. Movements with the same time are sorted by id, highest first. */
export function listMovements(db: Db, productId: number): MovementView[] {
  return db
    .select({ movement: movements, worker: { id: workers.id, username: workers.username } })
    .from(movements)
    .innerJoin(workers, eq(workers.id, movements.workerId))
    .where(eq(movements.productId, productId))
    .orderBy(desc(movements.createdAt), desc(movements.id))
    .all()
    .map(({ movement, worker }) => toView(movement, worker));
}

function parseQuantity(value: unknown, unit: Product['unit']): number {
  if (typeof value !== 'number' || value <= 0 || value > MAX_QUANTITY) {
    throw new InvalidMovementError(
      `quantity is required and must be a number greater than 0 and at most ${MAX_QUANTITY}`,
    );
  }
  if (unit === 'pcs' && !Number.isInteger(value)) {
    throw new InvalidMovementError('quantity must be a whole number for a product counted in pcs');
  }
  const thousandths = toThousandths(value);
  if (thousandths === undefined) {
    throw new InvalidMovementError('quantity must have at most 3 decimal places');
  }
  return thousandths;
}

function parseNote(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const note = typeof value === 'string' ? value.trim() : undefined;
  if (note === undefined || note.length > MAX_NOTE_LENGTH) {
    throw new InvalidMovementError(
      `note must be a string of at most ${MAX_NOTE_LENGTH} characters`,
    );
  }
  return note === '' ? null : note;
}

function toView(movement: Movement, worker: Author): MovementView {
  return {
    id: movement.id,
    type: movement.type,
    quantity: fromThousandths(movement.quantityThousandths),
    note: movement.note,
    createdAt: movement.createdAt.toISOString(),
    worker: { id: worker.id, username: worker.username },
  };
}
