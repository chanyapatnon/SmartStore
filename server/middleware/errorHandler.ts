import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.ts';

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' });
}

export function globalErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const isJsonSyntaxError =
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400;

  if (isJsonSyntaxError) {
    res.status(400).json({ error: 'รูปแบบ JSON ในคำขอไม่ถูกต้อง' });
    return;
  }

  const requestId = crypto.randomUUID().slice(0, 8).toUpperCase();
  console.error(`[ERROR ${requestId}]`, err);

  const message = config.isProd
    ? `เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์ (Ref: ${requestId})`
    : err instanceof Error
    ? err.message
    : 'Internal Server Error';

  res.status(500).json({ error: message, requestId });
}
