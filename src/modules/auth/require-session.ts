import type { RequestHandler } from 'express';
import type { Db } from '../../db/client.js';
import type { Session, Worker } from '../../db/schema.js';
import { findValidSession } from './sessions.js';

declare global {
  namespace Express {
    /** Set by `requireSession`, so only handlers mounted after it can rely on these. */
    interface Locals {
      worker: Pick<Worker, 'id' | 'username'>;
      session: Pick<Session, 'id' | 'expiresAt'>;
    }
  }
}

/** Lets a request through only with a valid session, and exposes it in `res.locals`. */
export function requireSession(db: Db): RequestHandler {
  return (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];
    const found = token === undefined ? undefined : findValidSession(db, token);
    if (!found) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.locals.worker = found.worker;
    res.locals.session = found.session;
    next();
  };
}
