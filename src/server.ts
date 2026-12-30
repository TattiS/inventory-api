import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';

const config = loadConfig(process.env);
const db = createDb(config.databaseFile);
runMigrations(db);

const app = createApp({ db, sessionTtlHours: config.sessionTtlHours });

app.listen(config.port, (error) => {
  if (error) {
    throw error;
  }
  console.log(`Server listening on http://localhost:${config.port}`);
});
