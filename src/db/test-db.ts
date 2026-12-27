import { createDb, type Db } from './client.js';
import { runMigrations } from './migrate.js';

/** Fresh in-memory database with all migrations applied. For tests only. */
export function createTestDb(): Db {
  const db = createDb(':memory:');
  runMigrations(db);
  return db;
}
