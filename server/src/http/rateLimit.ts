import type { NextFunction, Request, Response } from 'express';

export type RateLimitOptions = {
  max: number;
  windowMs: number;
  message?: string;
};

/**
 * Small in-memory per-IP rate limiter. Each router gets its own buckets, and
 * stale entries are pruned opportunistically so it cannot grow forever.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, number[]>();

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();
    const recent = (buckets.get(key) ?? []).filter((time) => now - time < options.windowMs);
    if (recent.length >= options.max) {
      buckets.set(key, recent);
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({ error: options.message ?? 'Too many requests. Please slow down.' });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);

    if (buckets.size > 1_000) {
      for (const [ip, times] of buckets) {
        if (times.every((time) => now - time >= options.windowMs)) buckets.delete(ip);
      }
    }
    next();
  };
}
