import type { Db } from '../../db/client.js';
import { workers, type Worker } from '../../db/schema.js';
import { hashPassword } from './password.js';

const MIN_PASSWORD_LENGTH = 8;

export type WorkerRejectionReason = 'username-taken' | 'password-too-short';

/** The input breaks a rule for worker accounts. The message is safe to show. */
export class WorkerRejectedError extends Error {
  override name = 'WorkerRejectedError';

  constructor(
    readonly reason: WorkerRejectionReason,
    message: string,
  ) {
    super(message);
  }
}

export async function createWorker(
  db: Db,
  username: string,
  password: string,
): Promise<Pick<Worker, 'id' | 'username'>> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new WorkerRejectedError(
      'password-too-short',
      `The password must have at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  const normalizedUsername = normalizeUsername(username);
  const passwordHash = await hashPassword(password);
  const [worker] = db
    .insert(workers)
    .values({ username: normalizedUsername, passwordHash, createdAt: new Date() })
    .onConflictDoNothing({ target: workers.username })
    .returning({ id: workers.id, username: workers.username })
    .all();
  if (!worker) {
    throw new WorkerRejectedError(
      'username-taken',
      `A worker with the username "${normalizedUsername}" already exists.`,
    );
  }
  return worker;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}
