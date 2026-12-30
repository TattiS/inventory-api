import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';
import { createWorker } from './create-worker.js';

const UNAUTHORIZED = { error: 'Unauthorized' };

let app: Express;

beforeEach(async () => {
  const db = createTestDb();
  await createWorker(db, 'olena', 'battery staple');
  await createWorker(db, 'ivan', 'correct horse');
  app = createApp({ db, sessionTtlHours: 12 });
});

async function logIn(): Promise<string> {
  const response = await request(app)
    .post('/auth/login')
    .send({ username: 'ivan', password: 'correct horse' });
  expect(response.status).toBe(200);
  return response.body.token;
}

function getMe(token: string) {
  return request(app).get('/auth/me').auth(token, { type: 'bearer' });
}

describe('GET /auth/me', () => {
  it('returns the worker who logged in', async () => {
    const response = await getMe(await logIn());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: expect.any(Number), username: 'ivan' });
  });

  it('returns 401 without an Authorization header', async () => {
    const response = await request(app).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual(UNAUTHORIZED);
  });

  it('returns 401 for a valid token with another scheme', async () => {
    const token = await logIn();

    const response = await request(app).get('/auth/me').set('Authorization', `Basic ${token}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual(UNAUTHORIZED);
  });

  it.each(['Bearer', 'Bearer ', 'Bearer unknown-token'])(
    'returns 401 for the header "%s"',
    async (header) => {
      const response = await request(app).get('/auth/me').set('Authorization', header);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(UNAUTHORIZED);
    },
  );
});

describe('POST /auth/logout', () => {
  it('ends the current session at once and keeps the other sessions', async () => {
    const scanner = await logIn();
    const laptop = await logIn();

    const response = await request(app).post('/auth/logout').auth(scanner, { type: 'bearer' });

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    const afterLogout = await getMe(scanner);
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body).toEqual(UNAUTHORIZED);
    expect((await getMe(laptop)).status).toBe(200);
  });

  it('returns 401 without a valid session', async () => {
    const response = await request(app).post('/auth/logout');

    expect(response.status).toBe(401);
    expect(response.body).toEqual(UNAUTHORIZED);
  });
});

describe('session expiry', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-15T08:00:00.000Z');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends a session a fixed time after login, whatever the worker does', async () => {
    const token = await logIn();

    // These requests must not extend the session.
    vi.setSystemTime('2026-01-15T14:00:00.000Z');
    expect((await getMe(token)).status).toBe(200);
    vi.setSystemTime('2026-01-15T19:59:59.999Z');
    expect((await getMe(token)).status).toBe(200);

    vi.setSystemTime('2026-01-15T20:00:00.000Z');
    const response = await getMe(token);
    expect(response.status).toBe(401);
    expect(response.body).toEqual(UNAUTHORIZED);
  });

  // The next tests turn the clock back: an expired session that was only rejected would work
  // again, and a deleted one would not.

  it('deletes an expired session when a request uses it', async () => {
    const token = await logIn();
    vi.setSystemTime('2026-01-15T20:00:00.001Z');
    await getMe(token);

    vi.setSystemTime('2026-01-15T09:00:00.000Z');

    expect((await getMe(token)).status).toBe(401);
  });

  it('deletes the expired sessions of the worker at login and keeps the others', async () => {
    const expired = await logIn();
    vi.setSystemTime('2026-01-15T14:00:00.000Z');
    const active = await logIn();
    vi.setSystemTime('2026-01-15T21:00:00.000Z');
    await logIn();

    expect((await getMe(active)).status).toBe(200);
    vi.setSystemTime('2026-01-15T09:00:00.000Z');
    expect((await getMe(expired)).status).toBe(401);
  });
});
