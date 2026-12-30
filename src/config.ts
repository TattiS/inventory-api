export interface Config {
  port: number;
  databaseFile: string;
  sessionTtlHours: number;
}

const DEFAULT_PORT = 3000;
const DEFAULT_DATABASE_FILE = './data/inventory.db';
const DEFAULT_SESSION_TTL_HOURS = 12;
const MAX_SESSION_TTL_HOURS = 30 * 24;

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT),
    databaseFile: env.DATABASE_FILE || DEFAULT_DATABASE_FILE,
    sessionTtlHours: parseSessionTtlHours(env.SESSION_TTL_HOURS),
  };
}

function parsePort(value: string | undefined): number {
  if (value === undefined || value === '') {
    return DEFAULT_PORT;
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: "${value}". Expected an integer from 1 to 65535.`);
  }
  return port;
}

function parseSessionTtlHours(value: string | undefined): number {
  if (value === undefined || value === '') {
    return DEFAULT_SESSION_TTL_HOURS;
  }
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_SESSION_TTL_HOURS) {
    throw new Error(
      `Invalid SESSION_TTL_HOURS: "${value}". Expected a positive number up to ${MAX_SESSION_TTL_HOURS}.`,
    );
  }
  return hours;
}
