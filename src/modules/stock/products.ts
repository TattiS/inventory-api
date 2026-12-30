import { eq, getTableColumns, sql } from 'drizzle-orm';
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

/** Checks and normalizes untrusted input. Throws `InvalidProductError` if it breaks a rule. */
export function parseProductInput(input: Record<string, unknown>): ProductInput {
  return {
    name: parseText('name', input.name, MAX_NAME_LENGTH),
    sku: parseText('sku', input.sku, MAX_SKU_LENGTH, normalizeSku),
    unit: parseUnit(input.unit),
  };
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
    throw new SkuTakenError(`A product with the SKU "${input.sku}" already exists`);
  }
  return toView({ ...product, stockLevelThousandths: 0 });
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

function parseText(
  field: string,
  value: unknown,
  maxLength: number,
  normalize = (text: string) => text.trim(),
): string {
  const text = typeof value === 'string' ? normalize(value) : '';
  if (text.length === 0 || text.length > maxLength) {
    throw new InvalidProductError(
      `${field} is required and must be a string of 1 to ${maxLength} characters`,
    );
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
  const unit = UNITS.find((known) => known === value);
  if (!unit) {
    throw new InvalidProductError(`unit is required and must be one of: ${UNITS.join(', ')}`);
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
