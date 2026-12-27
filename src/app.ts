import express, { type ErrorRequestHandler, type Express } from 'express';
import type { Db } from './db/client.js';
import { createHealthRouter } from './modules/health/health.router.js';

export interface AppDeps {
  db: Db;
}

export function createApp({ db }: AppDeps): Express {
  const app = express();

  app.use(createHealthRouter(db));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not Found' });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({ error: 'Internal Server Error' });
  };
  app.use(errorHandler);

  return app;
}
