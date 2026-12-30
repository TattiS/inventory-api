import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';
import { createWorker } from '../auth/create-worker.js';

let app: Express;
let ivan: string;

beforeEach(async () => {
  const db = createTestDb();
  await createWorker(db, 'olena', 'battery staple');
  await createWorker(db, 'ivan', 'correct horse');
  app = createApp({ db, sessionTtlHours: 12 });
  ivan = await logIn('ivan', 'correct horse');
});

afterEach(() => {
  vi.useRealTimers();
});

async function logIn(username: string, password: string): Promise<string> {
  const response = await request(app).post('/auth/login').send({ username, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

function get(path: string) {
  return request(app).get(path).auth(ivan, { type: 'bearer' });
}

async function createProduct(sku: string, unit: string): Promise<number> {
  const response = await request(app)
    .post('/products')
    .auth(ivan, { type: 'bearer' })
    .send({ name: 'Green tea', sku, unit });
  expect(response.status).toBe(201);
  return response.body.id;
}

function postReceipt(productId: number | string, body?: object, token = ivan) {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .auth(token, { type: 'bearer' })
    .send(body);
}

function postWriteOff(productId: number | string, body?: object) {
  return request(app)
    .post(`/products/${productId}/write-offs`)
    .auth(ivan, { type: 'bearer' })
    .send(body);
}

describe('POST /products/:id/receipts', () => {
  it('records a receipt with the server time and the worker of the session', async () => {
    const id = await createProduct('TEA-1', 'kg');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-15T08:00:00.000Z');

    const response = await postReceipt(id, {
      quantity: 1.5,
      note: ' shelf A ',
      type: 'write-off',
      createdAt: '2020-01-01T00:00:00.000Z',
      worker: { id: 1, username: 'olena' },
      workerId: 1,
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      type: 'receipt',
      quantity: 1.5,
      note: 'shelf A',
      createdAt: '2026-01-15T08:00:00.000Z',
      worker: { id: expect.any(Number), username: 'ivan' },
    });
  });

  it('raises the stock level of that product only, without rounding errors', async () => {
    const tea = await createProduct('TEA-1', 'kg');
    const other = await createProduct('TEA-2', 'kg');

    await postReceipt(tea, { quantity: 0.1 });
    await postReceipt(tea, { quantity: 0.2 });
    await postReceipt(other, { quantity: 7 });

    expect((await get(`/products/${tea}`)).body.stockLevel).toBe(0.3);
    const list = await get('/products');
    expect(
      list.body.products.map((product: { stockLevel: number }) => product.stockLevel),
    ).toEqual([0.3, 7]);
  });

  it.each([
    ['kg', 0.001],
    ['kg', 1.005],
    ['kg', 999_999.999],
    ['kg', 1_000_000],
    ['pcs', 1],
    ['pcs', 1_000_000],
  ])('accepts in %s the quantity %d', async (unit, quantity) => {
    const id = await createProduct('TEA-1', unit);

    const response = await postReceipt(id, { quantity });

    expect(response.status).toBe(201);
    expect(response.body.quantity).toBe(quantity);
    expect((await get(`/products/${id}`)).body.stockLevel).toBe(quantity);
  });

  it.each([
    ['no body', 'kg', undefined],
    ['no quantity', 'kg', { note: 'shelf A' }],
    ['a quantity sent as a string', 'kg', { quantity: '5' }],
    ['a quantity of null', 'kg', { quantity: null }],
    ['a zero quantity', 'kg', { quantity: 0 }],
    ['a negative quantity', 'kg', { quantity: -1 }],
    ['a quantity just above the limit', 'kg', { quantity: 1_000_000.001 }],
    ['a quantity with 4 decimal places', 'kg', { quantity: 1.0005 }],
    ['a quantity that would round to 0', 'kg', { quantity: 0.0004 }],
    ['a fractional quantity of pieces', 'pcs', { quantity: 1.5 }],
    ['a non-string note', 'kg', { quantity: 1, note: 5 }],
    ['a note of 501 characters', 'kg', { quantity: 1, note: 'n'.repeat(501) }],
  ])('returns 400 and records nothing for %s', async (_case, unit, body) => {
    const id = await createProduct('TEA-1', unit);

    const response = await postReceipt(id, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect((await get(`/products/${id}`)).body.stockLevel).toBe(0);
  });

  it('accepts a note of 500 characters', async () => {
    const id = await createProduct('TEA-1', 'pcs');
    const note = 'n'.repeat(500);

    const response = await postReceipt(id, { quantity: 1, note: ` ${note} ` });

    expect(response.status).toBe(201);
    expect(response.body.note).toBe(note);
  });

  it.each([
    ['a missing', undefined],
    ['an empty', ''],
    ['a blank', '  '],
    ['a null', null],
  ])('shows %s note as null', async (_case, note) => {
    const id = await createProduct('TEA-1', 'pcs');

    const response = await postReceipt(id, { quantity: 1, note });

    expect(response.status).toBe(201);
    expect(response.body.note).toBeNull();
  });

  it.each(['2', '0', 'abc', '%'])('returns 404 for the product id "%s"', async (id) => {
    await createProduct('TEA-1', 'pcs');

    const response = await postReceipt(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Product not found' });
  });
});

describe('POST /products/:id/write-offs', () => {
  it('records a write-off with the server time and the worker of the session', async () => {
    const id = await createProduct('TEA-1', 'kg');
    await postReceipt(id, { quantity: 5 });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-15T08:00:00.000Z');

    const response = await postWriteOff(id, {
      quantity: 1.5,
      note: ' sold ',
      type: 'receipt',
      createdAt: '2020-01-01T00:00:00.000Z',
      worker: { id: 1, username: 'olena' },
      workerId: 1,
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      type: 'write-off',
      quantity: 1.5,
      note: 'sold',
      createdAt: '2026-01-15T08:00:00.000Z',
      worker: { id: expect.any(Number), username: 'ivan' },
    });
    expect((await get(`/products/${id}`)).body.stockLevel).toBe(3.5);
  });

  it('leaves 0 after a write-off of the exact fractional stock level', async () => {
    const id = await createProduct('TEA-1', 'kg');
    await postReceipt(id, { quantity: 0.1 });
    await postReceipt(id, { quantity: 0.2 });

    const response = await postWriteOff(id, { quantity: 0.3 });

    expect(response.status).toBe(201);
    expect((await get(`/products/${id}`)).body.stockLevel).toBe(0);
  });

  it.each([
    ['without any receipts', [], 0.001, 0],
    ['by one thousandth', [0.1, 0.2], 0.301, 0.3],
    ['by a whole number', [5], 6, 5],
  ])(
    'rejects a write-off larger than the stock level %s',
    async (_case, receipts, quantity, stockLevel) => {
      const id = await createProduct('TEA-1', 'kg');
      for (const received of receipts) {
        await postReceipt(id, { quantity: received });
      }
      const history = (await get(`/products/${id}/movements`)).body;

      const response = await postWriteOff(id, { quantity });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: 'Insufficient stock', stockLevel });
      expect((await get(`/products/${id}`)).body.stockLevel).toBe(stockLevel);
      expect((await get(`/products/${id}/movements`)).body).toEqual(history);
    },
  );

  it('does not count the stock level of other products', async () => {
    const tea = await createProduct('TEA-1', 'pcs');
    const other = await createProduct('TEA-2', 'pcs');
    await postReceipt(other, { quantity: 10 });

    const response = await postWriteOff(tea, { quantity: 1 });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'Insufficient stock', stockLevel: 0 });
  });

  it('corrects a mistake in a receipt and in a write-off with an opposite movement', async () => {
    const id = await createProduct('TEA-1', 'pcs');
    await postReceipt(id, { quantity: 50 });
    await postWriteOff(id, { quantity: 45, note: 'received 5, not 50' });
    await postWriteOff(id, { quantity: 3 });
    await postReceipt(id, { quantity: 2, note: 'sold 1, not 3' });

    expect((await get(`/products/${id}`)).body.stockLevel).toBe(4);
    const history = await get(`/products/${id}/movements`);
    expect(
      history.body.movements.map((movement: { type: string; quantity: number }) => [
        movement.type,
        movement.quantity,
      ]),
    ).toEqual([
      ['receipt', 2],
      ['write-off', 3],
      ['write-off', 45],
      ['receipt', 50],
    ]);
  });

  // The stock level is high enough, so only the input rules can reject these.
  it.each([
    ['no body', 'kg', undefined],
    ['a quantity sent as a string', 'kg', { quantity: '5' }],
    ['a zero quantity', 'kg', { quantity: 0 }],
    ['a negative quantity', 'kg', { quantity: -1 }],
    ['a quantity just above the limit', 'kg', { quantity: 1_000_000.001 }],
    ['a quantity with 4 decimal places', 'kg', { quantity: 1.0005 }],
    ['a fractional quantity of pieces', 'pcs', { quantity: 1.5 }],
    ['a note of 501 characters', 'kg', { quantity: 1, note: 'n'.repeat(501) }],
  ])('returns 400 and records nothing for %s', async (_case, unit, body) => {
    const id = await createProduct('TEA-1', unit);
    await postReceipt(id, { quantity: 1_000_000 });
    await postReceipt(id, { quantity: 1_000_000 });

    const response = await postWriteOff(id, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect((await get(`/products/${id}`)).body.stockLevel).toBe(2_000_000);
  });

  it('shows an empty note as null', async () => {
    const id = await createProduct('TEA-1', 'pcs');
    await postReceipt(id, { quantity: 1 });

    const response = await postWriteOff(id, { quantity: 1, note: '  ' });

    expect(response.status).toBe(201);
    expect(response.body.note).toBeNull();
  });

  it.each(['2', '0', 'abc', '%'])('returns 404 for the product id "%s"', async (id) => {
    await createProduct('TEA-1', 'pcs');

    const response = await postWriteOff(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Product not found' });
  });
});

describe('GET /products/:id/movements', () => {
  it('returns an empty list for a product without movements', async () => {
    const tea = await createProduct('TEA-1', 'pcs');
    const other = await createProduct('TEA-2', 'pcs');
    await postReceipt(other, { quantity: 1 });

    const response = await get(`/products/${tea}/movements`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ movements: [] });
  });

  it('shows each movement with the worker who recorded it', async () => {
    const id = await createProduct('TEA-1', 'kg');
    const olena = await logIn('olena', 'battery staple');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-15T08:00:00.000Z');
    const first = await postReceipt(id, { quantity: 1.005, note: 'shelf A' });
    vi.setSystemTime('2026-01-15T09:00:00.000Z');
    const second = await postReceipt(id, { quantity: 2 }, olena);

    const response = await get(`/products/${id}/movements`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      movements: [
        {
          id: second.body.id,
          type: 'receipt',
          quantity: 2,
          note: null,
          createdAt: '2026-01-15T09:00:00.000Z',
          worker: { id: expect.any(Number), username: 'olena' },
        },
        {
          id: first.body.id,
          type: 'receipt',
          quantity: 1.005,
          note: 'shelf A',
          createdAt: '2026-01-15T08:00:00.000Z',
          worker: { id: expect.any(Number), username: 'ivan' },
        },
      ],
    });
  });

  it('sorts by time, newest first, then by id, highest first', async () => {
    const id = await createProduct('TEA-1', 'pcs');
    vi.useFakeTimers({ toFake: ['Date'] });
    // The clock goes back, so the order by time differs from the order by id.
    const times = ['10:00', '09:00', '10:00', '11:00', '09:00'];
    for (const [index, time] of times.entries()) {
      vi.setSystemTime(`2026-01-15T${time}:00.000Z`);
      await postReceipt(id, { quantity: index + 1 });
    }

    const response = await get(`/products/${id}/movements`);

    expect(
      response.body.movements.map((movement: { quantity: number }) => movement.quantity),
    ).toEqual([4, 3, 1, 5, 2]);
  });

  it.each(['2', '0', 'abc', '%'])('returns 404 for the product id "%s"', async (id) => {
    await createProduct('TEA-1', 'pcs');

    const response = await get(`/products/${id}/movements`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Product not found' });
  });
});

describe('movements without a valid session', () => {
  it.each([
    ['post', 'receipts'],
    ['post', 'write-offs'],
    ['get', 'movements'],
  ] as const)('returns 401 for %s %s', async (method, path) => {
    const id = await createProduct('TEA-1', 'pcs');

    const response = await request(app)[method](`/products/${id}/${path}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Unauthorized' });
  });
});
