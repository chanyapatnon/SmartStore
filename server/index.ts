import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { config, hasConfiguredGeminiKey } from './config.ts';
import { apiNotFoundHandler, globalErrorHandler } from './middleware/errorHandler.ts';
import {
  corsMiddleware,
  createRateLimiter,
  securityHeaders,
  verifyWebhookSignature,
} from './middleware/security.ts';
import { validateOrderAgainstCatalog, type ValidateOrderRequest } from './services/catalog.ts';
import {
  AiServiceError,
  analyzeConversationWithAi,
  type FaqInput,
  type MessageInput,
} from './services/gemini.ts';
import type { ProductInput } from './services/catalog.ts';
import { webhookIdempotencyStore } from './services/idempotency.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(globalErrorHandler);

  const apiLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitApiMax,
    label: 'api',
  });
  const aiLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitAiMax,
    label: 'ai',
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'smart-store-ai',
      env: config.nodeEnv,
      aiConfigured: hasConfiguredGeminiKey(),
      model: config.geminiModel,
      time: new Date().toISOString(),
    });
  });

  // Server-side AI Analysis & Grounded Suggested Reply (with guardrails)
  app.post('/api/ai/analyze', aiLimiter, async (req: Request, res: Response) => {
    try {
      const { messages, products, faqs, channel } = (req.body || {}) as {
        messages?: MessageInput[];
        products?: ProductInput[];
        faqs?: FaqInput[];
        channel?: string;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'กรุณาระบุข้อความในบทสนทนาอย่างน้อย 1 ข้อความ' });
        return;
      }

      const analysis = await analyzeConversationWithAi({ messages, products, faqs, channel });
      res.json({ analysis });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('AI analysis error:', err);
      const message = err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ข้อความได้';
      if (
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED') ||
        message.includes('Could not load the default credentials') ||
        message.includes('403')
      ) {
        res.status(403).json({
          error: 'กรุณาตรวจสอบการตั้งค่า GEMINI_API_KEY ในไฟล์ .env.local หรือ .env ของระบบ',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({ error: 'โควตาการเรียก AI ชั่วคราวเต็ม กรุณาลองใหม่อีกครั้ง' });
        return;
      }
      res.status(500).json({
        error: config.isProd
          ? 'เกิดข้อผิดพลาดในการวิเคราะห์ด้วย AI กรุณาลองใหม่อีกครั้ง'
          : `เกิดข้อผิดพลาดในการวิเคราะห์ด้วย AI: ${message}`,
      });
    }
  });

  // Server-side Deterministic Pricing & Order Validation Engine (Level 1 System Gate)
  app.post('/api/orders/validate', (req: Request, res: Response) => {
    const result = validateOrderAgainstCatalog((req.body || {}) as ValidateOrderRequest);
    res.json(result);
  });

  // Common Message Schema Webhook Endpoint (LINE OA / FB Messenger ready)
  app.post('/api/webhook/message', verifyWebhookSignature, (req: Request, res: Response) => {
    const { channel, channelUserId, customerName, messageId, text, timestamp } = (req.body || {}) as {
      channel?: string;
      channelUserId?: string;
      customerName?: string;
      messageId?: string;
      text?: string;
      timestamp?: string;
    };

    const allowedChannels = ['LINE_OA', 'FACEBOOK_MESSENGER', 'WEB_CHAT'];
    if (!channel || !allowedChannels.includes(channel)) {
      res.status(400).json({ error: 'ช่องทางไม่รองรับ (รองรับ LINE_OA, FACEBOOK_MESSENGER, WEB_CHAT)' });
      return;
    }
    if (!messageId || !/^[a-zA-Z0-9_-]{3,80}$/.test(String(messageId))) {
      res.status(400).json({ error: 'messageId ไม่ถูกต้อง (ใช้ตัวอักษร/ตัวเลข/-/_ ความยาว 3–80 ตัว)' });
      return;
    }
    if (!text || String(text).trim().length === 0 || String(text).length > 2000) {
      res.status(400).json({ error: 'ข้อความต้องไม่ว่างและไม่เกิน 2,000 ตัวอักษร' });
      return;
    }

    const normalizedMsgId = String(messageId);
    if (!webhookIdempotencyStore.checkAndRemember(normalizedMsgId)) {
      res.status(409).json({
        accepted: false,
        status: 'DUPLICATE_BLOCKED',
        error: `บล็อกข้อความซ้ำฝั่งเซิร์ฟเวอร์ด้วย Idempotency Key (${normalizedMsgId})`,
        messageId: normalizedMsgId,
      });
      return;
    }

    res.json({
      accepted: true,
      normalizedEvent: {
        eventId: `EVT-${normalizedMsgId}`,
        messageId: normalizedMsgId,
        channel,
        channelUserId: String(channelUserId || `USR-${Date.now()}`).slice(0, 64),
        customerName: String(customerName || 'ลูกค้าใหม่').trim().slice(0, 100),
        text: String(text).trim(),
        timestamp: timestamp || new Date().toISOString(),
        schemaVersion: 'common-v1',
      },
    });
  });

  // Return 404 JSON for unknown /api/* routes instead of SPA index.html
  app.use('/api', apiNotFoundHandler);

  return app;
}

export async function startServer() {
  const app = createApp();

  if (config.isProd) {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use(globalErrorHandler);

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `SMART STORE AI server running on http://0.0.0.0:${config.port} (${config.nodeEnv})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}
