import dotenv from 'dotenv';

dotenv.config({ path: ['.env.local', '.env'] });

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 25_000,
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  lineChannelSecret: (process.env.LINE_CHANNEL_SECRET || '').trim(),
  metaAppSecret: (process.env.META_APP_SECRET || '').trim(),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  rateLimitApiMax: Number(process.env.RATE_LIMIT_API_MAX) || 120,
  rateLimitAiMax: Number(process.env.RATE_LIMIT_AI_MAX) || 20,
};

export function hasConfiguredGeminiKey(): boolean {
  return Boolean(config.geminiApiKey && config.geminiApiKey !== 'MY_GEMINI_API_KEY');
}
