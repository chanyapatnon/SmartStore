import { GoogleGenAI } from '@google/genai';
import { maskPii } from '../../shared/pricing.ts';
import { config, hasConfiguredGeminiKey } from '../config.ts';
import type { ProductInput } from './catalog.ts';

export interface FaqInput {
  id: string;
  question: string;
  answer: string;
  category: string;
  active: boolean;
  approvedBy: string;
}

export interface MessageInput {
  direction: 'INBOUND' | 'OUTBOUND';
  text: string;
  timestamp: string;
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!hasConfiguredGeminiKey()) {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: config.geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'smart-store-ai' } },
    });
  }
  return geminiClient;
}

export class AiServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function analyzeConversationWithAi(params: {
  messages: MessageInput[];
  products?: ProductInput[];
  faqs?: FaqInput[];
  channel?: string;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AiServiceError(
      503,
      'ยังไม่ได้ตั้งค่า GEMINI_API_KEY กรุณากำหนดในไฟล์ .env.local หรือ .env ก่อนใช้งาน AI Co-pilot'
    );
  }

  const { messages, products, faqs, channel } = params;
  const safeProducts = Array.isArray(products)
    ? products.filter((p) => p && typeof p.sku === 'string')
    : [];
  const activeProducts = safeProducts.filter((p) => p.active);
  const safeFaqs = Array.isArray(faqs)
    ? faqs.filter((f) => f && typeof f.id === 'string' && f.active)
    : [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const activeCatalog = activeProducts.map((p) => {
    const promoExpired = p.promoValidUntil ? p.promoValidUntil < todayIso : false;
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      unitPriceThb: p.unitPrice,
      stock: p.stock,
      active: p.active,
      description: p.description,
      promoCode: p.promoCode || null,
      promoDiscountPercent: p.promoDiscountPercent || 0,
      promoValidUntil: p.promoValidUntil || null,
      promoStatus: p.promoCode ? (promoExpired ? 'EXPIRED' : 'ACTIVE') : 'NONE',
    };
  });

  const sanitizedThread = messages
    .slice(-15)
    .map((m) => `${m.direction === 'INBOUND' ? 'ลูกค้า' : 'พนักงาน'}: ${maskPii(String(m.text || ''))}`)
    .join('\n');

  const systemInstruction = [
    'คุณคือ AI Co-pilot สำหรับระบบ SMART STORE AI (หน้าร้านอัจฉริยะ)',
    `วันนี้คือวันที่ ${todayIso} | ช่องทาง: ${String(channel || 'WEB_CHAT')}`,
    'กฎเหล็ก (Guardrails) ต้องปฏิบัติอย่างเคร่งครัด:',
    '1. ห้ามสร้างราคา ส่วนลด หรือโปรโมชันใหม่เองเด็ดขาด ให้ใช้ข้อมูลจาก APPROVED_CATALOG และ APPROVED_FAQS เท่านั้น',
    '2. โปรโมชันที่ promoStatus = "EXPIRED" ห้ามนำไปเสนอลดราคา ต้องระบุว่าหมดอายุแล้วและตั้ง reviewRequired = true',
    '3. หากลูกค้าขอส่วนลดนอกเหนือจากระบบ, ถามนอกฐานความรู้, ร้องเรียน, หรือมีความไม่แน่นอน ให้ตั้ง reviewRequired = true และแจ้งว่าต้องให้พนักงาน/ผู้ดูแลตรวจสอบ',
    '4. ห้ามอนุมัติคำสั่งซื้อหรือยืนยันการจัดส่งเอง',
    '5. ใน suggestedReply ให้เขียนคำตอบภาษาไทยที่สุภาพ กระชับ ชัดเจน และพร้อมให้พนักงานตรวจก่อนส่ง',
    '6. ระบุ citedSources เป็นรหัส SKU หรือ FAQ ID ที่ใช้อ้างอิงจริงเท่านั้น (เช่น SKU-101, FAQ-01)',
    '7. ระบุ missingInfo เป็นข้อมูลที่ยังขาดสำหรับการปิดการขาย/สร้าง Order (เช่น จำนวน, รุ่น/สี, ชื่อผู้รับ, เบอร์โทรศัพท์, ที่อยู่จัดส่ง, หลักฐานการโอนเงิน)',
  ].join('\n');

  const userPrompt = JSON.stringify(
    {
      conversation: sanitizedThread,
      APPROVED_CATALOG: activeCatalog,
      APPROVED_FAQS: safeFaqs.map((f) => ({
        id: f.id,
        category: f.category,
        question: f.question,
        answer: f.answer,
      })),
    },
    null,
    2
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new AiServiceError(504, 'การเรียก AI ใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้ง'));
    }, config.aiTimeoutMs);
  });

  const interactionPromise = ai.interactions.create({
    model: config.geminiModel,
    system_instruction: systemInstruction,
    input: userPrompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          intent: {
            type: 'string',
            enum: [
              'PRICE_INQUIRY',
              'PRODUCT_SPEC',
              'PROMO_DISCOUNT',
              'ORDER_INTENT',
              'SHIPPING_POLICY',
              'COMPLAINT',
              'OUT_OF_SCOPE',
            ],
          },
          summary: { type: 'string' },
          productInterestIds: { type: 'array', items: { type: 'string' } },
          missingInfo: { type: 'array', items: { type: 'string' } },
          leadSignal: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          confidence: { type: 'number' },
          reviewRequired: { type: 'boolean' },
          reviewReason: { type: 'string' },
          citedSources: { type: 'array', items: { type: 'string' } },
          suggestedReply: { type: 'string' },
        },
        required: [
          'intent',
          'summary',
          'productInterestIds',
          'missingInfo',
          'leadSignal',
          'confidence',
          'reviewRequired',
          'reviewReason',
          'citedSources',
          'suggestedReply',
        ],
      },
    },
  });

  let interaction: Awaited<typeof interactionPromise>;
  try {
    interaction = await Promise.race([interactionPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  const rawText = interaction.output_text?.trim() || '{}';
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new AiServiceError(502, 'ผลลัพธ์จาก AI ไม่ใช่รูปแบบ JSON ที่ถูกต้อง กรุณาลองวิเคราะห์อีกครั้ง');
  }

  // Server-side Guardrail Post-Validation
  const validIds = new Set<string>([
    ...activeProducts.map((p) => p.sku),
    ...activeProducts.map((p) => p.id),
    ...safeFaqs.map((f) => f.id),
  ]);
  const citedSources: string[] = Array.isArray(parsed.citedSources)
    ? (parsed.citedSources as string[])
    : [];
  const guardrailFlags: string[] = [];

  const unknownCitations = citedSources.filter((c) => !validIds.has(c));
  if (unknownCitations.length > 0) {
    guardrailFlags.push(`พบการอ้างอิงนอกฐานข้อมูลที่เปิดใช้งาน: ${unknownCitations.join(', ')}`);
  }

  const allInboundText = messages
    .filter((m) => m.direction === 'INBOUND')
    .slice(-15)
    .map((m) => String(m.text || ''))
    .join('\n')
    .toUpperCase();
  const expiredPromosMentioned = safeProducts.filter(
    (p) =>
      p.promoCode &&
      p.promoValidUntil &&
      p.promoValidUntil < todayIso &&
      allInboundText.includes(p.promoCode.toUpperCase())
  );
  if (expiredPromosMentioned.length > 0) {
    guardrailFlags.push(
      `ตรวจพบโค้ดโปรโมชันหมดอายุ: ${expiredPromosMentioned.map((p) => p.promoCode).join(', ')}`
    );
  }

  const confidence =
    typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.5;
  if (confidence < 0.78) {
    guardrailFlags.push(`ความมั่นใจต่ำกว่าเกณฑ์ (${Math.round(confidence * 100)}% < 78%)`);
  }

  if (
    parsed.intent === 'PROMO_DISCOUNT' ||
    parsed.intent === 'COMPLAINT' ||
    parsed.intent === 'OUT_OF_SCOPE'
  ) {
    guardrailFlags.push(`หมวดข้อความเสี่ยง (${parsed.intent}) บังคับตรวจโดยพนักงาน`);
  }

  const reviewRequired =
    Boolean(parsed.reviewRequired) || guardrailFlags.length > 0 || citedSources.length === 0;
  if (citedSources.length === 0) {
    guardrailFlags.push('ไม่มีแหล่งอ้างอิงจาก Product/FAQ ที่อนุมัติ');
  }

  return {
    intent: parsed.intent || 'OUT_OF_SCOPE',
    summary: String(parsed.summary || ''),
    productInterestIds: Array.isArray(parsed.productInterestIds) ? parsed.productInterestIds : [],
    missingInfo: Array.isArray(parsed.missingInfo) ? parsed.missingInfo : [],
    leadSignal: parsed.leadSignal || 'LOW',
    confidence,
    reviewRequired,
    reviewReason: String(parsed.reviewReason || guardrailFlags.join(' | ') || ''),
    citedSources: citedSources.filter((c) => validIds.has(c)),
    suggestedReply: String(parsed.suggestedReply || ''),
    guardrailFlags,
    analyzedAt: new Date().toISOString(),
    modelUsed: config.geminiModel,
  };
}
