import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';

describe('GET /health', () => {
  it('returns 200 when the database is reachable', async () => {
    const app = createApp({ db: createTestDb(), sessionTtlHours: 12 });

    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns 503 when the database is unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = createTestDb();
    db.$client.close();
    const app = createApp({ db, sessionTtlHours: 12 });

    const response = await request(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'error' });
  });
});
