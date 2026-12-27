import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createTestDb } from './db/test-db.js';

describe('createApp', () => {
  it('returns a JSON 404 for an unknown route', async () => {
    const app = createApp({ db: createTestDb() });

    const response = await request(app).get('/no-such-route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not Found' });
  });
});
