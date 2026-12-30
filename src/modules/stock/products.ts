import { and, eq, getTableColumns, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { movements, products, UNITS, type Product } from '../../db/schema.js';
import { fromThousandths } from './quantity.js';

const MAX_NAME_LENGTH = 200;
const MAX_SKU_LENGTH = 64;

/** Ignores letter case. The locale is fixed, so the order does not depend on the server. */
const collator = new Intl.Collator('uk', { sensitivity: 'accent' });

export type ProductInput = Pick<Product, 'name' | 'sku' | 'unit'>;

export type ProductView = Pick<Product, 'id' | 'name' | 'sku' | 'unit'> & { stockLevel: number };

/** The input breaks a rule for products. The message is safe to show. */
export class InvalidProductError extends Error {
  override name = 'InvalidProductError';
}

/** The SKU already belongs to a product. The message is safe to show. */
export class SkuTakenError extends Error {
  override name = 'SkuTakenError';
}

/** The product has movements, so its unit is fixed. The message is safe to show. */
export class UnitFixedError extends Error {
  override name = 'UnitFixedError';
}

/** Checks and normalizes untrusted input. Throws `InvalidProductError` if it breaks a rule. */
export function parseProductInput(input: Record<string, unknown>): ProductInput {
  return {
    name: parseName(input.name),
    sku: parseSku(input.sku),
    unit: parseUnit(input.unit),
  };
}

/**
 * Like `parseProductInput`, but for a change: a field that is absent stays absent.
 * Throws `InvalidProductError` also if there is nothing to change.
 */
export function parseProductChanges(input: Record<string, unknown>): Partial<ProductInput> {
  const changes: Partial<ProductInput> = {};
  if (input.name !== undefined) {
    changes.name = parseName(input.name);
  }
  if (input.sku !== undefined) {
    changes.sku = parseSku(input.sku);
  }
  if (input.unit !== undefined) {
    changes.unit = parseUnit(input.unit);
  }
  if (Object.keys(changes).length === 0) {
    throw new InvalidProductError('at least one of name, sku and unit is required');
  }
  return changes;
}

/** Throws `SkuTakenError` if another product has the same SKU. */
export function createProduct(db: Db, input: ProductInput): ProductView {
  const [product] = db
    .insert(products)
    .values({ ...input, createdAt: new Date() })
    .onConflictDoNothing({ target: products.sku })
    .returning()
    .all();
  if (!product) {
    throw skuTaken(input.sku);
  }
  return toView({ ...product, stockLevelThousandths: 0 });
}

/**
 * Throws `SkuTakenError` if another product has the new SKU, and `UnitFixedError` if the unit
 * changes after the first movement. Read `product` and call this in the same `BEGIN IMMEDIATE`
 * transaction, so that no movement or SKU can appear between the checks and the update.
 */
export function updateProduct(
  db: Db,
  product: ProductView,
  changes: Partial<ProductInput>,
): ProductView {
  if (changes.sku !== undefined && isSkuTaken(db, changes.sku, product.id)) {
    throw skuTaken(changes.sku);
  }
  if (changes.unit !== undefined && changes.unit !== product.unit && hasMovements(db, product.id)) {
    throw new UnitFixedError('The unit cannot change after the first movement of the product');
  }
  db.update(products).set(changes).where(eq(products.id, product.id)).run();
  return { ...product, ...changes };
}

/** Sorted by name without regard to letter case, then by SKU. */
export function listProducts(db: Db): ProductView[] {
  // Not sorted in SQL: the SQLite functions ignore the case of Latin letters only.
  return selectWithStockLevel(db)
    .all()
    .sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.sku, b.sku))
    .map(toView);
}

export function findProduct(db: Db, id: number): ProductView | undefined {
  const product = selectWithStockLevel(db).where(eq(products.id, id)).get();
  return product && toView(product);
}

function skuTaken(sku: string): SkuTakenError {
  return new SkuTakenError(`A product with the SKU "${sku}" already exists`);
}

function isSkuTaken(db: Db, sku: string, exceptProductId: number): boolean {
  const other = db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.sku, sku), ne(products.id, exceptProductId)))
    .get();
  return other !== undefined;
}

function hasMovements(db: Db, productId: number): boolean {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, productId))
    .limit(1)
    .get();
  return movement !== undefined;
}

function selectWithStockLevel(db: Db) {
  return db
    .select({
      ...getTableColumns(products),
      stockLevelThousandths: sql<number>`coalesce(sum(case ${movements.type}
        when 'receipt' then ${movements.quantityThousandths}
        when 'write-off' then -${movements.quantityThousandths}
      end), 0)`,
    })
    .from(products)
    .leftJoin(movements, eq(movements.productId, products.id))
    .groupBy(products.id);
}

function requirePresent(field: string, value: unknown): void {
  if (value === undefined) {
    throw new InvalidProductError(`${field} is required`);
  }
}

function parseName(value: unknown): string {
  return parseText('name', value, MAX_NAME_LENGTH);
}

function parseSku(value: unknown): string {
  return parseText('sku', value, MAX_SKU_LENGTH, normalizeSku);
}

function parseText(
  field: string,
  value: unknown,
  maxLength: number,
  normalize = (text: string) => text.trim(),
): string {
  requirePresent(field, value);
  const text = typeof value === 'string' ? normalize(value) : '';
  if (text.length === 0 || text.length > maxLength) {
    throw new InvalidProductError(`${field} must be a string of 1 to ${maxLength} characters`);
  }
  return text;
}

/**
 * Not done in SQL: the SQLite functions change the case of Latin letters only.
 * NFC gives letters such as "й" one form, because Unicode can also write them as two characters.
 */
function normalizeSku(sku: string): string {
  return sku.trim().toUpperCase().normalize('NFC');
}

function parseUnit(value: unknown): Product['unit'] {
  requirePresent('unit', value);
  const unit = UNITS.find((known) => known === value);
  if (!unit) {
    throw new InvalidProductError(`unit must be one of: ${UNITS.join(', ')}`);
  }
  return unit;
}

function toView({
  id,
  name,
  sku,
  unit,
  stockLevelThousandths,
}: Product & { stockLevelThousandths: number }): ProductView {
  return { id, name, sku, unit, stockLevel: fromThousandths(stockLevelThousandths) };
}
