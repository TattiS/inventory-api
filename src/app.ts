import express, { type ErrorRequestHandler, type Express } from 'express';
import type { Db } from './db/client.js';
import { createAuthRouter } from './modules/auth/auth.router.js';
import { createLoginRouter } from './modules/auth/login.router.js';
import { requireSession } from './modules/auth/require-session.js';
import { createHealthRouter } from './modules/health/health.router.js';
import { createProductsRouter } from './modules/stock/products.router.js';

export interface AppDeps {
  db: Db;
  sessionTtlHours: number;
}

export function createApp({ db, sessionTtlHours }: AppDeps): Express {
  const app = express();

  // Public routers.
  app.use(createHealthRouter(db));
  app.use(createLoginRouter({ db, sessionTtlHours }));

  // Everything mounted below requires a valid session. Mount new routers here.
  app.use(requireSession(db));
  app.use(createAuthRouter(db));
  app.use(createProductsRouter(db));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not Found' });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    // Body parser errors carry the raw body, which can hold a password: never log them.
    if (error?.expose === true && error.status >= 400 && error.status < 500) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Internal Server Error' });
  };
  app.use(errorHandler);

  return app;
}
