import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.ts';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProd) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: https:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
      ].join('; ')
    );
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type,Authorization,X-Line-Signature,X-Hub-Signature-256'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; max: number; label: string }) {
  const buckets = new Map<string, RateBucket>();
  const { windowMs, max, label } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    // Periodically prune expired entries to prevent unbounded memory growth
    if (buckets.size > 5_000) {
      for (const [key, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(key);
      }
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${label}:${clientIp}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));

    if (bucket.count > max) {
      const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `คำขอถี่เกินกำหนด กรุณารอ ${retryAfterSec} วินาทีแล้วลองใหม่อีกครั้ง`,
      });
      return;
    }
    next();
  };
}

/**
 * Optional HMAC signature verification for real LINE OA / Facebook Messenger webhooks.
 * Enforced automatically when LINE_CHANNEL_SECRET or META_APP_SECRET is set in env.
 */
export function verifyWebhookSignature(req: Request, res: Response, next: NextFunction): void {
  const channel = (req.body as { channel?: string } | undefined)?.channel;
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

  if (channel === 'LINE_OA' && config.lineChannelSecret) {
    const sig = req.get('x-line-signature') || '';
    const expected = crypto
      .createHmac('sha256', config.lineChannelSecret)
      .update(rawBody || Buffer.from(JSON.stringify(req.body || {})))
      .digest('base64');
    if (!safeCompare(sig, expected)) {
      res.status(401).json({ error: 'LINE webhook signature ไม่ถูกต้อง' });
      return;
    }
  }

  if (channel === 'FACEBOOK_MESSENGER' && config.metaAppSecret) {
    const sig = req.get('x-hub-signature-256') || '';
    const expected =
      'sha256=' +
      crypto
        .createHmac('sha256', config.metaAppSecret)
        .update(rawBody || Buffer.from(JSON.stringify(req.body || {})))
        .digest('hex');
    if (!safeCompare(sig, expected)) {
      res.status(401).json({ error: 'Meta webhook signature ไม่ถูกต้อง' });
      return;
    }
  }

  next();
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
