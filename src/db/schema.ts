import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const workers = sqliteTable('workers', {
  id: integer('id').primaryKey(),
  /** Always stored in lower case. */
  username: text('username').notNull().unique(),
  /** Includes the salt and the scrypt parameters. */
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey(),
  workerId: integer('worker_id')
    .notNull()
    .references(() => workers.id, { onDelete: 'cascade' }),
  /** SHA-256 of the session token. The plain token is never stored. */
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
});

export const UNITS = ['pcs', 'kg', 'g', 'l', 'ml', 'm'] as const;

export const products = sqliteTable('products', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  /** Always stored trimmed and in upper case. */
  sku: text('sku').notNull().unique(),
  unit: text('unit', { enum: UNITS }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export type Worker = typeof workers.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Product = typeof products.$inferSelect;
