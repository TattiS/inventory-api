import express, { Router, type ErrorRequestHandler } from 'express';
import type { Db } from '../../db/client.js';
import {
  createProduct,
  findProduct,
  InvalidProductError,
  listProducts,
  parseProductInput,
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
    const id = parseId(req.params.id);
    const product = id === undefined ? undefined : findProduct(db, id);
    if (!product) {
      res.status(404).json(PRODUCT_NOT_FOUND);
      return;
    }
    res.status(200).json(product);
  });

  router.use(handleProductError);

  return router;
}

/** Accepts only the form in which the API shows ids, so `01` or `1.0` is not an id. */
function parseId(value: string): number | undefined {
  return /^[1-9]\d*$/.test(value) ? Number(value) : undefined;
}

const handleProductError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof InvalidProductError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof SkuTakenError) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (error instanceof URIError) {
    // The id in the path has invalid percent-encoding, such as `/products/%`.
    res.status(404).json(PRODUCT_NOT_FOUND);
    return;
  }
  next(error);
};
