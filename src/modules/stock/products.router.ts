import express, { Router, type ErrorRequestHandler } from 'express';
import type { Db } from '../../db/client.js';
import {
  InvalidMovementError,
  listMovements,
  parseMovementInput,
  recordReceipt,
} from './movements.js';
import {
  createProduct,
  findProduct,
  InvalidProductError,
  listProducts,
  parseProductInput,
  type ProductView,
  SkuTakenError,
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

  router.post('/products/:id/receipts', express.json(), (req, res) => {
    // Takes the write lock before the read, so the unit cannot change between the check of the
    // quantity and the insert. `db` has one connection, so its queries here are in the transaction.
    const movement = db.transaction(
      () => {
        const product = getProduct(db, req.params.id);
        const input = parseMovementInput(req.body ?? {}, product.unit);
        return recordReceipt(db, product.id, res.locals.worker, input);
      },
      { behavior: 'immediate' },
    );
    res.status(201).json(movement);
  });

  router.get('/products/:id/movements', (req, res) => {
    const product = getProduct(db, req.params.id);
    res.status(200).json({ movements: listMovements(db, product.id) });
  });

  router.use(handleProductError);

  return router;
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
  if (error instanceof SkuTakenError) {
    res.status(409).json({ error: error.message });
    return;
  }
  // A `URIError` means that the id has invalid percent-encoding, such as `/products/%`.
  if (error instanceof ProductNotFoundError || error instanceof URIError) {
    res.status(404).json(PRODUCT_NOT_FOUND);
    return;
  }
  next(error);
};
