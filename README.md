# inventory-api

Inventory management API for a small shop.

Signed-in workers can create and change products, record receipts and write-offs, and see stock levels and the movement history of each product.

## Stack

- Node.js 24+, TypeScript (ESM)
- Express 5
- Drizzle ORM with SQLite (`better-sqlite3`), stored in a single file
- Vitest + supertest

## Getting started

```sh
npm install
npm run dev
```

Then open <http://localhost:3000/health>. It responds with `200 {"status":"ok"}`.

## Configuration

Settings come from environment variables. Put them in a `.env` file in the project root if needed; the `dev` and `start` scripts load it when it exists.

## Scripts

| Command               | What it does                                                     |
| --------------------- | ---------------------------------------------------------------- |
| `npm run dev`         | Starts the server with `tsx` and restarts it on file changes.    |
| `npm run build`       | Compiles TypeScript to `dist/`.                                  |
| `npm start`           | Starts the compiled server from `dist/`.                         |
| `npm test`            | Runs all tests once.                                             |
| `npm run test:watch`  | Runs tests in watch mode.                                        |
| `npm run typecheck`   | Checks types without emitting files.                             |
| `npm run db:generate` | Generates a SQL migration from changes in `src/db/schema.ts`.    |
| `npm run worker:create -- <username>` | Creates a worker account. Asks for the password.  |

## Database and migrations

- Table definitions live in `src/db/schema.ts`.
- After you change the schema, run `npm run db:generate`. It writes SQL migration files to `drizzle/`. Commit them.
- The server applies pending migrations automatically on start.
- Tests use a fresh in-memory database with all migrations applied (`src/db/test-db.ts`).

## Authentication

See [ADR 0001](docs/adr/0001-opaque-session-tokens.md) and [ADR 0002](docs/adr/0002-no-self-registration.md) for the design decisions.

Only workers with an account can use the API. Every endpoint requires authentication except `GET /health` and `POST /auth/login`. New endpoints require it by default.

### Creating a worker

There is no public registration. Create a worker on the server:

```sh
npm run worker:create -- <username>
```

The script asks for the password twice and does not show it. The password must have at least 8 characters. Usernames are case-insensitive and unique; spaces around them are ignored.

### Sessions

1. Log in with `POST /auth/login` and get a session token.
2. Send the token with every request in the `Authorization: Bearer <token>` header.
3. A session lasts 12 hours from login. It is not extended by activity. Set `SESSION_TTL_HOURS` to change this (a positive number, at most 720, which is 30 days).
4. Log out with `POST /auth/logout`. It ends only the current session.

A worker can have several sessions at the same time, for example on different devices.

### `POST /auth/login`

Request body: `{"username": "...", "password": "..."}`.

- `200 {"token": "...", "expiresAt": "<ISO 8601>"}`: login succeeded.
- `400 {"error": "..."}`: a field is missing or is not a string, or the body is not valid JSON.
- `401 {"error":"Invalid credentials"}`: the username or the password is wrong.

### `POST /auth/logout`

Requires authentication. Ends the current session.

- `204` with no body.

### `GET /auth/me`

Requires authentication. Returns the current worker.

- `200 {"id": 1, "username": "..."}`.

### Unauthenticated requests

A request to any protected route without a valid session token returns `401 {"error":"Unauthorized"}`. This also applies to unknown routes, so they do not reveal which routes exist.

## API

### `GET /health`

Checks that the server is running and the database answers a query.

- `200 {"status":"ok"}`: everything works.
- `503 {"status":"error"}`: the database is unavailable.

### Products

Every product endpoint requires authentication. A product looks like this:

```json
{ "id": 1, "name": "Green tea", "sku": "TEA-1", "unit": "pcs", "stockLevel": 0 }
```

`stockLevel` is the quantity in the warehouse now. It is not stored: the API calculates it from the movements of the product (see [ADR 0003](docs/adr/0003-stock-level-from-immutable-movements.md)).

### `POST /products`

Creates a product. Request body: `{"name": "...", "sku": "...", "unit": "..."}`.

- `name`: 1 to 200 characters. Several products can have the same name.
- `sku`: 1 to 64 characters, unique. It is stored in upper case, so letter case does not matter.
- `unit`: one of `pcs`, `kg`, `g`, `l`, `ml`, `m`.

Spaces around `name` and `sku` are removed.

Responses:

- `201` with the product.
- `400 {"error":"..."}`: a field is missing or invalid, or the body is not valid JSON.
- `409 {"error":"..."}`: another product has this SKU.

### `GET /products`

Returns all products, sorted by name without regard to letter case, then by SKU.

- `200 {"products":[...]}`. The list is empty when there are no products.

### `GET /products/:id`

- `200` with the product.
- `404 {"error":"Product not found"}`: the id is unknown or invalid.

### `PATCH /products/:id`

Changes a product. The request body has one or more of `name`, `sku` and `unit`, with the same rules as for `POST /products`. The movement history and the stock level stay the same.

The unit can change only while the product has no movements, because another unit would change the meaning of the recorded quantities.

- `200` with the changed product.
- `400 {"error":"..."}`: a field is invalid, there is nothing to change, or the body is not valid JSON.
- `404 {"error":"Product not found"}`: the id is unknown or invalid.
- `409 {"error":"..."}`: another product has this SKU, or the unit is different and the product already has movements. The current SKU or unit of the product is not a conflict.

A rejected request changes nothing.

### Movements

Every movement endpoint requires authentication. Movements cannot be changed or deleted: to correct a mistake, record an opposite movement and explain it in the note. A movement looks like this:

```json
{
  "id": 1,
  "type": "receipt",
  "quantity": 1.5,
  "note": "Shelf A",
  "createdAt": "2026-01-15T08:00:00.000Z",
  "worker": { "id": 1, "username": "ivan" }
}
```

`type` is `receipt` or `write-off`. `worker` is the worker of the session that recorded the movement. `createdAt` is the server time. A request cannot set either of them.

### `POST /products/:id/receipts`

Records a quantity that entered the warehouse. The stock level grows by this quantity. Request body: `{"quantity": 1.5, "note": "..."}`.

- `quantity`: a number (not a string) greater than 0 and at most 1,000,000, with at most 3 decimal places. For a product counted in `pcs` it must be a whole number.
- `note`: optional, at most 500 characters. Spaces around it are removed. A missing or empty note is shown as `null`.

Responses:

- `201` with the movement.
- `400 {"error":"..."}`: a field is missing or invalid, or the body is not valid JSON. Nothing is recorded.
- `404 {"error":"Product not found"}`: the product id is unknown or invalid.

### `POST /products/:id/write-offs`

Records a quantity that left the warehouse for any reason, including a sale. The stock level falls by this quantity and can reach 0, but it is never negative. The request body and its rules are the same as for a receipt.

- `201` with the movement.
- `400 {"error":"..."}`: a field is missing or invalid, or the body is not valid JSON. Nothing is recorded.
- `404 {"error":"Product not found"}`: the product id is unknown or invalid.
- `409 {"error":"Insufficient stock","stockLevel":5}`: the quantity is larger than the current stock level, which the response shows. Nothing is recorded.

### `GET /products/:id/movements`

Returns all movements of the product, newest first. Movements with the same time are sorted by id, highest first.

- `200 {"movements":[...]}`. The list is empty when the product has no movements.
- `404 {"error":"Product not found"}`: the product id is unknown or invalid.

### Other responses

With a valid session, unknown routes return `404 {"error":"Not Found"}`. Unhandled errors return `500 {"error":"Internal Server Error"}`.

## Project structure

```
src/
  app.ts            createApp({ db, sessionTtlHours }): builds the Express app
  server.ts         entry point: config, database, migrations, listen
  create-worker.ts  entry point of `npm run worker:create`
  config.ts         reads environment variables
  db/
    client.ts       opens the SQLite database
    migrate.ts      applies migrations from drizzle/
    schema.ts       Drizzle table definitions
    test-db.ts      in-memory database for tests
  modules/
    auth/           login, logout, current worker, session check for all other routes
    stock/          products, receipts, write-offs, movement history
    <feature>/      one folder per feature; tests sit next to the code
drizzle/            generated SQL migrations
```
