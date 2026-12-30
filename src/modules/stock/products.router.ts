import express, { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import type { Db } from '../../db/client.js';
import type { Movement } from '../../db/schema.js';
import {
  InsufficientStockError,
  InvalidMovementError,
  listMovements,
  parseMovementInput,
  recordMovement,
} from './movements.js';
import {
  createProduct,
  findProduct,
  InvalidProductError,
  listProducts,
  parseProductChanges,
  parseProductInput,
  type ProductView,
  SkuTakenError,
  UnitFixedError,
  updateProduct,
} from './products.js';

const PRODUCT_NOT_FOUND = { error: 'Product not found' };

/** Protected: must be mounted after the `requireSession` middleware. */
export function createProductsRouter(db: Db): Router {
  const router = Router();

  router.post('/products', express.json(), (req, res) => {
    const input = parseProductInput(req.body ?? {});
    res.status(201).json(createProduct(db, input));
  });

  router.get('/products', (_req, res) => {
    res.status(200).json({ products: listProducts(db) });
  });

  router.get('/products/:id', (req, res) => {
    res.status(200).json(getProduct(db, req.params.id));
  });

  router.patch('/products/:id', express.json(), (req, res) => {
    // Takes the write lock before the read, so no movement can appear between the check for
    // movements and the change of the unit. See `postMovement` for the use of `db` here.
    const updated = db.transaction(
      () => {
        const product = getProduct(db, req.params.id);
        const changes = parseProductChanges(req.body ?? {});
        return updateProduct(db, product, changes);
      },
      { behavior: 'immediate' },
    );
    res.status(200).json(updated);
  });

  router.post('/products/:id/receipts', express.json(), postMovement(db, 'receipt'));

  router.post('/products/:id/write-offs', express.json(), postMovement(db, 'write-off'));

  router.get('/products/:id/movements', (req, res) => {
    const product = getProduct(db, req.params.id);
    res.status(200).json({ movements: listMovements(db, product.id) });
  });

  router.use(handleProductError);

  return router;
}

function postMovement(db: Db, type: Movement['type']): RequestHandler<{ id: string }> {
  return (req, res) => {
    // Takes the write lock before the read, so neither the unit nor the stock level can change
    // between the checks and the insert. `db` has one connection, so its queries here are in the
    // transaction.
    const movement = db.transaction(
      () => {
        const product = getProduct(db, req.params.id);
        const input = parseMovementInput(req.body ?? {}, product.unit);
        return recordMovement(db, type, product, res.locals.worker, input);
      },
      { behavior: 'immediate' },
    );
    res.status(201).json(movement);
  };
}

class ProductNotFoundError extends Error {
  override name = 'ProductNotFoundError';
}

/** Throws `ProductNotFoundError` for an unknown or invalid id. */
function getProduct(db: Db, rawId: string): ProductView {
  const id = parseId(rawId);
  const product = id === undefined ? undefined : findProduct(db, id);
  if (!product) {
    throw new ProductNotFoundError();
  }
  return product;
}

/** Accepts only the form in which the API shows ids, so `01` or `1.0` is not an id. */
function parseId(value: string): number | undefined {
  return /^[1-9]\d*$/.test(value) ? Number(value) : undefined;
}

const handleProductError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof InvalidProductError || error instanceof InvalidMovementError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof SkuTakenError || error instanceof UnitFixedError) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (error instanceof InsufficientStockError) {
    res.status(409).json({ error: error.message, stockLevel: error.stockLevel });
    return;
  }
  // A `URIError` means that the id has invalid percent-encoding, such as `/products/%`.
  if (error instanceof ProductNotFoundError || error instanceof URIError) {
    res.status(404).json(PRODUCT_NOT_FOUND);
    return;
  }
  next(error);
};
