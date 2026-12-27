import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('uses defaults when variables are not set', () => {
    expect(loadConfig({})).toEqual({ port: 3000, databaseFile: './data/inventory.db' });
  });

  it('reads PORT and DATABASE_FILE', () => {
    expect(loadConfig({ PORT: '8080', DATABASE_FILE: './tmp/test.db' })).toEqual({
      port: 8080,
      databaseFile: './tmp/test.db',
    });
  });

  it.each(['abc', '0', '70000', '30.5'])('rejects invalid PORT "%s"', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/Invalid PORT/);
  });
});
