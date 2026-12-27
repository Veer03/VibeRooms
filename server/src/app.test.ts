import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { isExtensionOrigin, loadConfig, parseClientOrigins, resolveTrustProxy } from './config.js';

describe('GET /health', () => {
  it('returns ok with service metadata', async () => {
    const app = createApp();
    const res = await request(app).get('/health').expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('viberooms-server');
    expect(typeof res.body.time).toBe('string');
  });

  it('returns 404 for unknown routes', async () => {
    const app = createApp();
    const res = await request(app).get('/nope').expect(404);
    expect(res.body.error).toBe('Not found');
  });

  it('sends security headers and hides x-powered-by', async () => {
    const app = createApp();
    const res = await request(app).get('/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns JSON 400 for malformed JSON instead of a 500', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/rooms')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400);
    expect(res.body.error).toBe('Invalid JSON body');
  });

  it('returns JSON 413 for oversized bodies', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/rooms')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ name: 'x'.repeat(70 * 1024) }))
      .expect(413);
    expect(res.body.error).toBe('Request body too large');
  });

  it('only sets CORS headers for configured client origins', async () => {
    const app = createApp();
    const allowed = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blocked = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example')
      .expect(200);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows Chrome and Firefox extension origins for the VibeRooms Sync extension', async () => {
    const app = createApp();
    for (const origin of [
      'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
      'moz-extension://1234abcd-5678-90ef-abcd-1234567890ef',
    ]) {
      const res = await request(app).get('/health').set('Origin', origin).expect(200);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }
    expect(isExtensionOrigin('https://chrome-extension.example')).toBe(false);
    expect(isExtensionOrigin('chrome-extension://not valid')).toBe(false);
  });
});

describe('loadConfig', () => {
  it('applies defaults and treats empty optional secrets as undefined', () => {
    const cfg = loadConfig({ YOUTUBE_API_KEY: '   ' } as NodeJS.ProcessEnv);
    expect(cfg.PORT).toBe(4000);
    expect(cfg.CLIENT_ORIGIN).toBe('http://localhost:5173');
    expect(cfg.YOUTUBE_API_KEY).toBeUndefined();
  });

  it('rejects an invalid port', () => {
    expect(() => loadConfig({ PORT: 'not-a-port' } as NodeJS.ProcessEnv)).toThrow(/Invalid environment/);
  });

  it('parses comma-separated client origins', () => {
    expect(parseClientOrigins('https://a.vercel.app, https://b.vercel.app/ ,')).toEqual([
      'https://a.vercel.app',
      'https://b.vercel.app',
    ]);
  });

  it('defaults trust proxy to one hop in production and false in dev', () => {
    expect(resolveTrustProxy(loadConfig({} as NodeJS.ProcessEnv))).toBe(false);
    expect(resolveTrustProxy(loadConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv))).toBe(1);
    expect(resolveTrustProxy(loadConfig({ TRUST_PROXY: '2' } as NodeJS.ProcessEnv))).toBe(2);
    expect(resolveTrustProxy(loadConfig({ TRUST_PROXY: 'false' } as NodeJS.ProcessEnv))).toBe(false);
  });
});
