import { describe, it, expect } from 'bun:test';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('should return all defaults when env is empty', () => {
    const config = loadConfig({});
    expect(config).toEqual({
      port: 47174,
      dbPath: './data/gcb.sqlite',
      staticDir: './dist',
      authToken: null,
    });
  });

  it('should read provided values for every variable', () => {
    const config = loadConfig({
      GCB_PORT: '3000',
      GCB_DB_PATH: '/var/lib/gcb/data.sqlite',
      GCB_STATIC_DIR: '/srv/gcb/dist',
      GCB_AUTH_TOKEN: 's3cret',
    });
    expect(config).toEqual({
      port: 3000,
      dbPath: '/var/lib/gcb/data.sqlite',
      staticDir: '/srv/gcb/dist',
      authToken: 's3cret',
    });
  });

  it('should accept the lowest and highest valid ports', () => {
    expect(loadConfig({ GCB_PORT: '1' }).port).toBe(1);
    expect(loadConfig({ GCB_PORT: '65535' }).port).toBe(65535);
  });

  it('should throw when GCB_PORT is non-numeric', () => {
    expect(() => loadConfig({ GCB_PORT: 'abc' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is a partially-numeric string', () => {
    expect(() => loadConfig({ GCB_PORT: '80abc' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is not an integer', () => {
    expect(() => loadConfig({ GCB_PORT: '80.5' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is below 1', () => {
    expect(() => loadConfig({ GCB_PORT: '0' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is above 65535', () => {
    expect(() => loadConfig({ GCB_PORT: '65536' })).toThrow(/GCB_PORT/);
  });

  it('should include the offending value in the port error message', () => {
    expect(() => loadConfig({ GCB_PORT: '99999' })).toThrow(/99999/);
  });

  it('should default authToken to null when GCB_AUTH_TOKEN is unset', () => {
    expect(loadConfig({}).authToken).toBeNull();
  });

  it('should treat an empty or whitespace-only GCB_AUTH_TOKEN as null', () => {
    expect(loadConfig({ GCB_AUTH_TOKEN: '' }).authToken).toBeNull();
    expect(loadConfig({ GCB_AUTH_TOKEN: '   ' }).authToken).toBeNull();
  });

  it('should trim a set GCB_AUTH_TOKEN', () => {
    expect(loadConfig({ GCB_AUTH_TOKEN: '  tok  ' }).authToken).toBe('tok');
  });

  it('should fall back to default paths when given empty strings', () => {
    const config = loadConfig({ GCB_DB_PATH: '', GCB_STATIC_DIR: '' });
    expect(config.dbPath).toBe('./data/gcb.sqlite');
    expect(config.staticDir).toBe('./dist');
  });
});
