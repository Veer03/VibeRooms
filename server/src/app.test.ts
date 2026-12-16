import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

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
});
