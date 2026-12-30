import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { createTestDb } from '../../db/test-db.js';
import { createWorker } from '../auth/create-worker.js';

let app: Express;
let token: string;

beforeEach(async () => {
  const db = createTestDb();
  await createWorker(db, 'ivan', 'correct horse');
  app = createApp({ db, sessionTtlHours: 12 });
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'ivan', password: 'correct horse' });
  token = login.body.token;
});

function postProduct(body?: object) {
  return request(app).post('/products').auth(token, { type: 'bearer' }).send(body);
}

function getWithSession(path: string) {
  return request(app).get(path).auth(token, { type: 'bearer' });
}

function patchProduct(id: number | string, body?: object) {
  return request(app).patch(`/products/${id}`).auth(token, { type: 'bearer' }).send(body);
}

async function recordMovement(id: number, path: 'receipts' | 'write-offs', quantity: number) {
  const response = await request(app)
    .post(`/products/${id}/${path}`)
    .auth(token, { type: 'bearer' })
    .send({ quantity });
  expect(response.status).toBe(201);
}

describe('POST /products', () => {
  it('creates a product with a stock level of 0', async () => {
    const response = await postProduct({ name: 'Green tea', sku: 'TEA-1', unit: 'pcs' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      name: 'Green tea',
      sku: 'TEA-1',
      unit: 'pcs',
      stockLevel: 0,
    });
  });

  it('trims the name', async () => {
    const response = await postProduct({ name: '  Green tea ', sku: 'TEA-1', unit: 'pcs' });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe('Green tea');
  });

  it.each(['pcs', 'kg', 'g', 'l', 'ml', 'm'])('accepts the unit "%s"', async (unit) => {
    const response = await postProduct({ name: 'Green tea', sku: 'TEA-1', unit });

    expect(response.status).toBe(201);
    expect(response.body.unit).toBe(unit);
  });

  it('accepts a name of 200 characters and an SKU of 64', async () => {
    const name = 'n'.repeat(200);
    const sku = 'S'.repeat(64);

    const response = await postProduct({ name: ` ${name} `, sku: ` ${sku} `, unit: 'pcs' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ name, sku });
  });

  it.each([
    ['no name', { sku: 'TEA-1', unit: 'pcs' }],
    ['a non-string name', { name: 1, sku: 'TEA-1', unit: 'pcs' }],
    ['a blank name', { name: '  ', sku: 'TEA-1', unit: 'pcs' }],
    ['a name of 201 characters', { name: 'n'.repeat(201), sku: 'TEA-1', unit: 'pcs' }],
    ['no SKU', { name: 'Green tea', unit: 'pcs' }],
    ['a non-string SKU', { name: 'Green tea', sku: 1, unit: 'pcs' }],
    ['a blank SKU', { name: 'Green tea', sku: '  ', unit: 'pcs' }],
    ['an SKU of 65 characters', { name: 'Green tea', sku: 'S'.repeat(65), unit: 'pcs' }],
    ['no unit', { name: 'Green tea', sku: 'TEA-1' }],
    ['a non-string unit', { name: 'Green tea', sku: 'TEA-1', unit: ['pcs'] }],
    ['an unknown unit', { name: 'Green tea', sku: 'TEA-1', unit: 'box' }],
    ['no body', undefined],
  ])('returns 400 for %s', async (_case, body) => {
    const response = await postProduct(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it.each([
    ['name', { sku: 'TEA-1', unit: 'pcs' }],
    ['sku', { name: 'Green tea', unit: 'pcs' }],
    ['unit', { name: 'Green tea', sku: 'TEA-1' }],
  ])('says that a missing %s is required', async (field, body) => {
    const response = await postProduct(body);

    expect(response.body).toEqual({ error: `${field} is required` });
  });

  it('stores the SKU trimmed and in upper case', async () => {
    const response = await postProduct({ name: 'Green tea', sku: ' чай-1a ', unit: 'pcs' });

    expect(response.status).toBe(201);
    expect(response.body.sku).toBe('ЧАЙ-1A');
  });

  it('checks the length of the SKU after converting it to upper case', async () => {
    // The upper case of "ß" is "SS".
    const response = await postProduct({ name: 'Green tea', sku: 'ß'.repeat(33), unit: 'pcs' });

    expect(response.status).toBe(400);
  });

  it.each([
    ['the same SKU', 'TEA-1', 'TEA-1'],
    ['another letter case', 'TEA-1', 'tea-1'],
    ['another letter case in Cyrillic', 'АБ-1', 'аб-1'],
    ['spaces around it', 'TEA-1', ' TEA-1 '],
    ['another Unicode form of the same letter', '\u0419-1', '\u0418\u0306-1'],
  ])('returns 409 for a taken SKU: %s', async (_case, taken, sku) => {
    await postProduct({ name: 'Green tea', sku: taken, unit: 'pcs' });

    const response = await postProduct({ name: 'Black tea', sku, unit: 'kg' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expect.any(String) });
  });

  it('allows two products with the same name', async () => {
    const first = await postProduct({ name: 'Green tea', sku: 'TEA-1', unit: 'pcs' });

    const second = await postProduct({ name: 'Green tea', sku: 'TEA-2', unit: 'pcs' });

    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
  });
});

describe('GET /products', () => {
  it('returns an empty list when there are no products', async () => {
    const response = await getWithSession('/products');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ products: [] });
  });

  it('returns every product with its stock level', async () => {
    const tea = await postProduct({ name: 'Green tea', sku: 'TEA-1', unit: 'pcs' });

    const response = await getWithSession('/products');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      products: [{ id: tea.body.id, name: 'Green tea', sku: 'TEA-1', unit: 'pcs', stockLevel: 0 }],
    });
  });

  it.each([
    ['Latin', ['banana', 'Cherry', 'apple'], ['apple', 'banana', 'Cherry']],
    ['Cyrillic', ['яблуко', 'Банан', 'ікра', 'абрикос'], ['абрикос', 'Банан', 'ікра', 'яблуко']],
  ])('sorts by name without regard to letter case: %s', async (_case, names, sorted) => {
    for (const [index, name] of names.entries()) {
      await postProduct({ name, sku: `SKU-${index}`, unit: 'pcs' });
    }

    const response = await getWithSession('/products');

    expect(response.body.products.map((product: { name: string }) => product.name)).toEqual(sorted);
  });

  it('sorts products whose names differ only in letter case by SKU', async () => {
    await postProduct({ name: 'чай', sku: 'C', unit: 'pcs' });
    await postProduct({ name: 'Чай', sku: 'A', unit: 'pcs' });
    await postProduct({ name: 'ЧАЙ', sku: 'B', unit: 'pcs' });

    const response = await getWithSession('/products');

    expect(response.body.products.map((product: { sku: string }) => product.sku)).toEqual([
      'A',
      'B',
      'C',
    ]);
  });
});

describe('GET /products/:id', () => {
  it('returns the product with its stock level', async () => {
    await postProduct({ name: 'Black tea', sku: 'TEA-2', unit: 'kg' });
    const { body: tea } = await postProduct({ name: 'Green tea', sku: 'TEA-1', unit: 'pcs' });

    const response = await getWithSession(`/products/${tea.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: tea.id,
      name: 'Green tea',
      sku: 'TEA-1',
      unit: 'pcs',
      stockLevel: 0,
    });
  });

  it.each(['2', '0', '-1', '1.0', '01', '1e0', 'abc', '99999999999999999999', '%20', '%'])(
    'returns 404 for the id "%s"',
    async (id) => {
      await postProduct({ name: 'Green tea', sku: 'TEA-1', unit: 'pcs' });

      const response = await getWithSession(`/products/${id}`);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: expect.any(String) });
    },
  );
});

describe('PATCH /products/:id', () => {
  const GREEN_TEA = { name: 'Green tea', sku: 'TEA-1', unit: 'pcs' };

  it.each([
    ['the name', { name: ' Black tea ' }, { ...GREEN_TEA, name: 'Black tea' }],
    ['the SKU', { sku: ' чай-1 ' }, { ...GREEN_TEA, sku: 'ЧАЙ-1' }],
    ['the unit', { unit: 'kg' }, { ...GREEN_TEA, unit: 'kg' }],
    [
      'all fields at once',
      { name: 'Coffee', sku: 'COF-1', unit: 'g' },
      { name: 'Coffee', sku: 'COF-1', unit: 'g' },
    ],
  ])('changes %s and keeps the rest', async (_case, changes, expected) => {
    const { id } = (await postProduct(GREEN_TEA)).body;
    const other = (await postProduct({ ...GREEN_TEA, sku: 'TEA-2' })).body;

    const response = await patchProduct(id, changes);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id, ...expected, stockLevel: 0 });
    expect((await getWithSession(`/products/${id}`)).body).toEqual(response.body);
    expect((await getWithSession(`/products/${other.id}`)).body).toEqual(other);
  });

  it('keeps the history and the stock level after a change of name and SKU', async () => {
    const { id } = (await postProduct(GREEN_TEA)).body;
    await recordMovement(id, 'receipts', 5);
    await recordMovement(id, 'write-offs', 2);
    const history = (await getWithSession(`/products/${id}/movements`)).body;

    const response = await patchProduct(id, { name: 'Black tea', sku: 'TEA-9' });

    expect(response.status).toBe(200);
    expect(response.body.stockLevel).toBe(3);
    expect(history.movements).toHaveLength(2);
    expect((await getWithSession(`/products/${id}/movements`)).body).toEqual(history);
  });

  it.each([
    ['no body', undefined],
    ['none of the fields', { stockLevel: 5 }],
    ['a null name', { name: null }],
    ['a blank name', { name: '  ' }],
    ['a name of 201 characters', { name: 'n'.repeat(201) }],
    ['a non-string SKU', { sku: 1 }],
    ['a blank SKU', { sku: '  ' }],
    ['an SKU of 65 characters', { sku: 'S'.repeat(65) }],
    ['an unknown unit', { unit: 'box' }],
    ['an invalid unit with a valid name', { name: 'Black tea', unit: 'box' }],
  ])('returns 400 and changes nothing for %s', async (_case, body) => {
    const { body: product } = await postProduct(GREEN_TEA);

    const response = await patchProduct(product.id, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect((await getWithSession(`/products/${product.id}`)).body).toEqual(product);
  });

  it.each([
    [{ name: null }, 'name must be a string of 1 to 200 characters'],
    [{ sku: '  ' }, 'sku must be a string of 1 to 64 characters'],
    [{ unit: 'box' }, 'unit must be one of: pcs, kg, g, l, ml, m'],
  ])('explains the rule for %j and does not call the field required', async (body, error) => {
    const { id } = (await postProduct(GREEN_TEA)).body;

    const response = await patchProduct(id, body);

    expect(response.body).toEqual({ error });
  });

  it.each([
    ['the same SKU', 'TEA-2', 'TEA-2'],
    ['another letter case', 'TEA-2', ' tea-2 '],
    ['another letter case in Cyrillic', 'АБ-2', 'аб-2'],
  ])('returns 409 and changes nothing for a taken SKU: %s', async (_case, taken, sku) => {
    const { body: product } = await postProduct(GREEN_TEA);
    await postProduct({ ...GREEN_TEA, sku: taken });

    const response = await patchProduct(product.id, { name: 'Black tea', sku, unit: 'kg' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect((await getWithSession(`/products/${product.id}`)).body).toEqual(product);
  });

  it('accepts the current SKU of the product', async () => {
    const { id } = (await postProduct(GREEN_TEA)).body;

    const response = await patchProduct(id, { name: 'Black tea', sku: 'tea-1' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'Black tea', sku: 'TEA-1' });
  });

  it('returns 409 and changes nothing for another unit after the first movement', async () => {
    const { id } = (await postProduct(GREEN_TEA)).body;
    await recordMovement(id, 'receipts', 5);
    // Back to a stock level of 0: the movements still fix the unit.
    await recordMovement(id, 'write-offs', 5);

    const response = await patchProduct(id, { name: 'Black tea', sku: 'TEA-9', unit: 'kg' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expect.any(String) });
    expect((await getWithSession(`/products/${id}`)).body).toEqual({
      id,
      ...GREEN_TEA,
      stockLevel: 0,
    });
  });

  it('accepts the current unit after the first movement', async () => {
    const { id } = (await postProduct(GREEN_TEA)).body;
    await recordMovement(id, 'receipts', 5);

    const response = await patchProduct(id, { name: 'Black tea', unit: 'pcs' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'Black tea', unit: 'pcs', stockLevel: 5 });
  });

  it('allows another unit when only other products have movements', async () => {
    const { id } = (await postProduct(GREEN_TEA)).body;
    const other = (await postProduct({ ...GREEN_TEA, sku: 'TEA-2' })).body;
    await recordMovement(other.id, 'receipts', 5);

    const response = await patchProduct(id, { unit: 'kg' });

    expect(response.status).toBe(200);
    expect(response.body.unit).toBe('kg');
  });

  it.each(['2', '0', 'abc', '%'])('returns 404 for the id "%s"', async (id) => {
    await postProduct(GREEN_TEA);

    const response = await patchProduct(id, { name: 'Black tea' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Product not found' });
  });
});

describe('without a valid session', () => {
  it.each([
    ['post', '/products'],
    ['get', '/products'],
    ['get', '/products/1'],
    ['patch', '/products/1'],
  ] as const)('returns 401 for %s %s', async (method, path) => {
    const response = await request(app)[method](path);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Unauthorized' });
  });
});
