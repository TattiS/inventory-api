import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lte } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { sessions, workers, type Session, type Worker } from '../../db/schema.js';

const TOKEN_BYTES = 32;
const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Starts a session and deletes the worker's expired ones.
 * The plain token is returned only here; the database keeps its hash.
 */
export function startSession(
  db: Db,
  workerId: number,
  ttlHours: number,
): { token: string; expiresAt: Date } {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + ttlHours * MS_PER_HOUR);

  db.delete(sessions)
    .where(and(eq(sessions.workerId, workerId), lte(sessions.expiresAt, createdAt)))
    .run();
  db.insert(sessions)
    .values({ workerId, tokenHash: hashToken(token), createdAt, expiresAt })
    .run();

  return { token, expiresAt };
}

/**
 * Finds the valid session that the token belongs to, together with its worker.
 * Deletes the session if it has expired.
 */
export function findValidSession(
  db: Db,
  token: string,
):
  | { session: Pick<Session, 'id' | 'expiresAt'>; worker: Pick<Worker, 'id' | 'username'> }
  | undefined {
  const found = db
    .select({
      session: { id: sessions.id, expiresAt: sessions.expiresAt },
      worker: { id: workers.id, username: workers.username },
    })
    .from(sessions)
    .innerJoin(workers, eq(workers.id, sessions.workerId))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();
  if (found && found.session.expiresAt <= new Date()) {
    endSession(db, found.session.id);
    return undefined;
  }
  return found;
}

export function endSession(db: Db, sessionId: number): void {
  db.delete(sessions).where(eq(sessions.id, sessionId)).run();
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
