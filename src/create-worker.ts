import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { createWorker, WorkerRejectedError } from './modules/auth/create-worker.js';

try {
  await main(process.argv.slice(2));
} catch (error) {
  // An expected rejection needs only its message; anything else is a fault worth a stack trace.
  console.error(error instanceof WorkerRejectedError ? error.message : error);
  process.exitCode = 1;
}

async function main(args: string[]): Promise<void> {
  const [username] = args;
  if (args.length !== 1 || username.trim() === '') {
    fail('Usage: npm run worker:create -- <username>');
    return;
  }

  const config = loadConfig(process.env);
  const db = createDb(config.databaseFile);
  runMigrations(db);

  const answers = await askHidden(['Password: ', 'Repeat the password: ']);
  if (!answers) {
    fail('Cancelled. No worker was created.');
    return;
  }
  const [password, repeated] = answers;
  if (password !== repeated) {
    fail('The passwords do not match. No worker was created.');
    return;
  }

  const worker = await createWorker(db, username, password);
  console.log(`Worker "${worker.username}" created.`);
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

/** Asks the questions without echoing the answers. Returns undefined if the input ends early. */
async function askHidden(questions: string[]): Promise<string[] | undefined> {
  if (!process.stdin.isTTY) {
    console.error('Warning: the input is not a terminal, so the password may be visible.');
  }
  // In terminal mode readline echoes the input itself, to its output. This output drops it.
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const readline = createInterface({
    input: process.stdin,
    output: muted,
    terminal: process.stdin.isTTY,
    historySize: 0,
  });
  try {
    const lines = readline[Symbol.asyncIterator]();
    const answers: string[] = [];
    for (const question of questions) {
      process.stdout.write(question);
      const line = await lines.next();
      process.stdout.write('\n');
      if (line.done) {
        return undefined;
      }
      answers.push(line.value);
    }
    return answers;
  } finally {
    readline.close();
  }
}
