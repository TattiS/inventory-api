import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';
import { createWorker } from './create-worker.js';

async function createAppWithWorker() {
  const db = createTestDb();
  await createWorker(db, 'ivan', 'correct horse');
  return createApp({ db, sessionTtlHours: 12 });
}

describe('POST /auth/login', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns a session token and its expiry time', async () => {
    const app = await createAppWithWorker();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-15T08:00:00.000Z');

    const response = await request(app)
      .post('/auth/login')
      .send({ username: 'ivan', password: 'correct horse' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      // 32 bytes in base64url are 43 characters.
      token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expiresAt: '2026-01-15T20:00:00.000Z',
    });
  });

  it('ignores spaces around the username', async () => {
    const app = await createAppWithWorker();

    const response = await request(app)
      .post('/auth/login')
      .send({ username: ' ivan ', password: 'correct horse' });

    expect(response.status).toBe(200);
  });

  it('ignores the case of the username', async () => {
    const app = await createAppWithWorker();

    const response = await request(app)
      .post('/auth/login')
      .send({ username: 'IVAN', password: 'correct horse' });

    expect(response.status).toBe(200);
  });

  it.each([
    ['a wrong password', { username: 'ivan', password: 'wrong password' }],
    ['an unknown username', { username: 'petro', password: 'correct horse' }],
  ])('returns the same 401 for %s', async (_case, credentials) => {
    const app = await createAppWithWorker();

    const response = await request(app).post('/auth/login').send(credentials);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Invalid credentials' });
  });

  it.each([
    ['no username', { password: 'correct horse' }],
    ['no password', { username: 'ivan' }],
    ['a non-string username', { username: 1, password: 'correct horse' }],
    ['a non-string password', { username: 'ivan', password: ['correct horse'] }],
    ['no body', undefined],
  ])('returns 400 for %s', async (_case, body) => {
    const app = await createAppWithWorker();

    const response = await request(app).post('/auth/login').send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it('returns 400 for malformed JSON and does not log the body', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = await createAppWithWorker();

    const response = await request(app)
      .post('/auth/login')
      .type('json')
      .send('{"username":"ivan","password":"correct horse"');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
