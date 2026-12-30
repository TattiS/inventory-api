import express, { Router } from 'express';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { workers, type Worker } from '../../db/schema.js';
import { normalizeUsername } from './create-worker.js';
import { hashPassword, verifyPassword } from './password.js';
import { startSession } from './sessions.js';

export interface LoginRouterDeps {
  db: Db;
  sessionTtlHours: number;
}

/** Public: must be mounted before the `requireSession` middleware. */
export function createLoginRouter({ db, sessionTtlHours }: LoginRouterDeps): Router {
  const router = Router();

  router.post('/auth/login', express.json(), async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'username and password are required and must be strings' });
      return;
    }

    const worker = await authenticate(db, username, password);
    if (!worker) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const { token, expiresAt } = startSession(db, worker.id, sessionTtlHours);
    res.status(200).json({ token, expiresAt: expiresAt.toISOString() });
  });

  return router;
}

async function authenticate(
  db: Db,
  username: string,
  password: string,
): Promise<Worker | undefined> {
  const worker = db
    .select()
    .from(workers)
    .where(eq(workers.username, normalizeUsername(username)))
    .get();
  if (!worker) {
    // Do the same work as for a known username, so response time does not reveal which exist.
    await hashPassword(password);
    return undefined;
  }
  return (await verifyPassword(password, worker.passwordHash)) ? worker : undefined;
}
