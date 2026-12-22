import express from 'express';
import cors from 'cors';
import { config, isOriginAllowed, parseClientOrigins, resolveTrustProxy } from './config.js';
import { createRoomsRouter } from './http/roomsRoutes.js';
import { createSearchRouter } from './http/searchRoutes.js';
import { roomRegistry, type RoomRegistry } from './rooms/RoomRegistry.js';

function clientErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as { type?: unknown; status?: unknown; statusCode?: unknown };
  if (candidate.type === 'entity.too.large' || candidate.status === 413 || candidate.statusCode === 413) {
    return 413;
  }
  if (candidate.type === 'entity.parse.failed') return 400;
  if (err instanceof SyntaxError && 'body' in err) return 400;
  if (typeof candidate.status === 'number' && candidate.status >= 400 && candidate.status < 500) {
    return candidate.status;
  }
  return null;
}

export function createApp(registry: RoomRegistry = roomRegistry) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxy(config));
  const allowedOrigins = parseClientOrigins(config.CLIENT_ORIGIN);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, isOriginAllowed(origin, allowedOrigins));
      },
      credentials: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'viberooms-server',
      time: new Date().toISOString(),
    });
  });

  app.use('/api/rooms', createRoomsRouter(registry));
  app.use('/api/search', createSearchRouter());

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Central error handler keeps malformed JSON and unexpected errors as JSON.
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = clientErrorStatus(err);
    if (status !== null) {
      res.status(status).json({
        error: status === 413 ? 'Request body too large' : status === 400 ? 'Invalid JSON body' : 'Bad request',
      });
      return;
    }
    console.error('[server] request error', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
