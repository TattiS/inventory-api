import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';
import { createWorker } from './create-worker.js';

describe('createWorker', () => {
  it('creates a worker who can then log in', async () => {
    const db = createTestDb();
    const app = createApp({ db, sessionTtlHours: 12 });

    await createWorker(db, 'ivan', 'correct horse');

    const response = await request(app)
      .post('/auth/login')
      .send({ username: 'ivan', password: 'correct horse' });
    expect(response.status).toBe(200);
  });

  it('stores the username in lower case', async () => {
    const worker = await createWorker(createTestDb(), 'IvaN', 'correct horse');

    expect(worker).toEqual({ id: expect.any(Number), username: 'ivan' });
  });

  it('ignores spaces around the username', async () => {
    const db = createTestDb();

    const worker = await createWorker(db, ' ivan ', 'correct horse');

    expect(worker.username).toBe('ivan');
    await expect(createWorker(db, 'ivan', 'another password')).rejects.toMatchObject({
      reason: 'username-taken',
    });
  });

  it('rejects a username that already exists in any case', async () => {
    const db = createTestDb();
    await createWorker(db, 'ivan', 'correct horse');

    await expect(createWorker(db, 'IVAN', 'another password')).rejects.toMatchObject({
      name: 'WorkerRejectedError',
      reason: 'username-taken',
    });
  });

  it('rejects a password shorter than 8 characters', async () => {
    const db = createTestDb();

    await expect(createWorker(db, 'ivan', '1234567')).rejects.toMatchObject({
      name: 'WorkerRejectedError',
      reason: 'password-too-short',
    });
    await expect(createWorker(db, 'ivan', '12345678')).resolves.toMatchObject({
      username: 'ivan',
    });
  });
});
