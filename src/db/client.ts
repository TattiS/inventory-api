import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

export function createDb(file: string) {
  if (file !== ':memory:') {
    mkdirSync(dirname(file), { recursive: true });
  }
  const client = new Database(file);
  client.pragma('foreign_keys = ON');
  return drizzle({ client, schema });
}

export type Db = ReturnType<typeof createDb>;
