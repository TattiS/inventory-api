import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('uses defaults when variables are not set', () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      databaseFile: './data/inventory.db',
      sessionTtlHours: 12,
    });
  });

  it('reads PORT, DATABASE_FILE and SESSION_TTL_HOURS', () => {
    expect(
      loadConfig({ PORT: '8080', DATABASE_FILE: './tmp/test.db', SESSION_TTL_HOURS: '7.5' }),
    ).toEqual({
      port: 8080,
      databaseFile: './tmp/test.db',
      sessionTtlHours: 7.5,
    });
  });

  it.each(['abc', '0', '70000', '30.5'])('rejects invalid PORT "%s"', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/Invalid PORT/);
  });

  it('accepts a SESSION_TTL_HOURS of 30 days', () => {
    expect(loadConfig({ SESSION_TTL_HOURS: '720' }).sessionTtlHours).toBe(720);
  });

  it.each(['abc', '0', '-1', 'Infinity', '720.5'])('rejects invalid SESSION_TTL_HOURS "%s"', (hours) => {
    expect(() => loadConfig({ SESSION_TTL_HOURS: hours })).toThrow(/Invalid SESSION_TTL_HOURS/);
  });
});
