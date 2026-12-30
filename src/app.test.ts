import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createTestDb } from './db/test-db.js';
import { createWorker } from './modules/auth/create-worker.js';

describe('createApp', () => {
  it('returns a JSON 401 for an unknown route without a session', async () => {
    const app = createApp({ db: createTestDb(), sessionTtlHours: 12 });

    const response = await request(app).get('/no-such-route');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Unauthorized' });
  });

  it('returns a JSON 404 for an unknown route with a session', async () => {
    const db = createTestDb();
    await createWorker(db, 'ivan', 'correct horse');
    const app = createApp({ db, sessionTtlHours: 12 });
    const login = await request(app)
      .post('/auth/login')
      .send({ username: 'ivan', password: 'correct horse' });

    const response = await request(app)
      .get('/no-such-route')
      .auth(login.body.token, { type: 'bearer' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not Found' });
  });
});
