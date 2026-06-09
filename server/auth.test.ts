import { describe, it, expect } from 'bun:test';
import { checkAuth } from './auth';
import type { AppConfig } from './config';

function makeConfig(authToken: string | null): AppConfig {
  return { port: 47174, dbPath: ':memory:', staticDir: './dist', authToken };
}

function makeRequest(authHeader?: string): Request {
  const headers: Record<string, string> = {};
  if (authHeader !== undefined) headers['authorization'] = authHeader;
  return new Request('http://localhost/api/drawings', { headers });
}

describe('checkAuth', () => {
  it('should return null when authToken is null (auth disabled)', () => {
    const result = checkAuth(makeRequest(), makeConfig(null));
    expect(result).toBeNull();
  });

  it('should return null even with a bogus header when auth is disabled', () => {
    const result = checkAuth(makeRequest('Bearer anything'), makeConfig(null));
    expect(result).toBeNull();
  });

  it('should return 401 when token is set but the Authorization header is absent', async () => {
    const result = checkAuth(makeRequest(), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
    expect(result!.headers.get('content-type')).toBe('application/json');
    expect(await result!.json()).toEqual({ error: 'unauthorized' });
  });

  it('should return 401 when the header is present but not a Bearer scheme', () => {
    const result = checkAuth(makeRequest('s3cret'), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
  });

  it('should return 401 when the bearer token is wrong', async () => {
    const result = checkAuth(makeRequest('Bearer wrong'), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
    expect(await result!.json()).toEqual({ error: 'unauthorized' });
  });

  it('should return 401 when the token length differs (no timingSafeEqual throw)', () => {
    const result = checkAuth(makeRequest('Bearer short'), makeConfig('a-much-longer-token'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
  });

  it('should return null when the correct Bearer token is supplied', () => {
    const result = checkAuth(makeRequest('Bearer s3cret'), makeConfig('s3cret'));
    expect(result).toBeNull();
  });
});
