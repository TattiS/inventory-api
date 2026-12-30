import { Router } from 'express';
import type { Db } from '../../db/client.js';
import { endSession } from './sessions.js';

/** Protected: must be mounted after the `requireSession` middleware. */
export function createAuthRouter(db: Db): Router {
  const router = Router();

  router.get('/auth/me', (_req, res) => {
    const { id, username } = res.locals.worker;
    res.status(200).json({ id, username });
  });

  router.post('/auth/logout', (_req, res) => {
    endSession(db, res.locals.session.id);
    res.status(204).end();
  });

  return router;
}
