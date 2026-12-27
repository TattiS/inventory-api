# inventory-api

Inventory management API for a small shop.

The project is currently a skeleton: an Express server, a SQLite database through Drizzle, automated tests and a `GET /health` endpoint. It has no business logic yet.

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

## Database and migrations

- Table definitions live in `src/db/schema.ts`.
- After you change the schema, run `npm run db:generate`. It writes SQL migration files to `drizzle/`. Commit them.
- The server applies pending migrations automatically on start.
- Tests use a fresh in-memory database with all migrations applied (`src/db/test-db.ts`).

## API

### `GET /health`

Checks that the server is running and the database answers a query.

- `200 {"status":"ok"}`: everything works.
- `503 {"status":"error"}`: the database is unavailable.

Unknown routes return `404 {"error":"Not Found"}`. Unhandled errors return `500 {"error":"Internal Server Error"}`.

## Project structure

```
src/
  app.ts            createApp({ db }): builds the Express app
  server.ts         entry point: config, database, migrations, listen
  config.ts         reads environment variables
  db/
    client.ts       opens the SQLite database
    migrate.ts      applies migrations from drizzle/
    schema.ts       Drizzle table definitions
    test-db.ts      in-memory database for tests
  modules/
    <feature>/      one folder per feature; tests sit next to the code
drizzle/            generated SQL migrations
```
