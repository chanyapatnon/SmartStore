import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'] });
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Lazy-initialize Gemini SDK strictly server-side (avoids boot warnings when key is unset)
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

const MODEL_NAME = 'gemini-helium';

// Authoritative server-side catalog (prevents client-side price / stock / promo tampering)
const nowMs = Date.now();
const offsetIsoDate = (days: number) => new Date(nowMs + days * 86_400_000).toISOString().slice(0, 10);

interface ServerCatalogItem {
  id: string;
  sku: string;
  name: string;
  unitPrice: number;
  stock: number;
  promoCode?: string;
  promoDiscountPercent?: number;
  promoValidUntil?: string;
}

const SERVER_CATALOG = new Map<string, ServerCatalogItem>([
  [
    'prod-101',
    {
      id: 'prod-101',
      sku: 'SKU-101',
      name: 'AeroPure Mini เครื่องฟอกอากาศตั้งโต๊ะ',
      unitPrice: 2490,
      stock: 18,
      promoCode: 'AIR10',
      promoDiscountPercent: 10,
      promoValidUntil: offsetIsoDate(30),
    },
  ],
  [
    'prod-102',
    {
      id: 'prod-102',
      sku: 'SKU-102',
      name: 'Luma Pro โคมไฟตั้งโต๊ะสถาปนิก LED',
      unitPrice: 1690,
      stock: 24,
      promoCode: 'FLASH50',
      promoDiscountPercent: 10,
      promoValidUntil: offsetIsoDate(-5),
    },
  ],
  [
    'prod-103',
    {
      id: 'prod-103',
      sku: 'SKU-103',
      name: 'ThermoFlow แก้วเก็บอุณหภูมิ 600ml',
      unitPrice: 790,
      stock: 42,
    },
  ],
  [
    'prod-104',
    {
      id: 'prod-104',
      sku: 'SKU-104',
      name: 'SenseFit Smart เครื่องชั่งน้ำหนักดิจิทัล',
      unitPrice: 1290,
      stock: 9,
      promoCode: 'FIT5',
      promoDiscountPercent: 5,
      promoValidUntil: offsetIsoDate(14),
    },
  ],
]);

// Bounded in-memory webhook idempotency store (replace with Redis/PostgreSQL in production)
const MAX_IDEMPOTENCY_KEYS = 10_000;
const processedMessageIds = new Set<string>();
function rememberMessageId(messageId: string): void {
  if (processedMessageIds.size >= MAX_IDEMPOTENCY_KEYS) {
    const oldest = processedMessageIds.values().next().value;
    if (oldest) processedMessageIds.delete(oldest);
  }
  processedMessageIds.add(messageId);
}

// Utility: mask sensitive PII (Thai phone numbers, +66, National ID & email) before sending text to AI
function maskPii(text: string): string {
  return text
    .replace(/\b\d[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d\b/g, '[THAI_ID_MASKED]')
    .replace(/(?:\+66[-\s]?|\(?0\d{1,2}\)?[-\s]?)\d{3}[-\s]?\d{4}\b/g, '[PHONE_MASKED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_MASKED]');
}

interface ProductInput {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  stock: number;
  description: string;
  promoCode?: string;
  promoDiscountPercent?: number;
  promoValidUntil?: string;
  active: boolean;
  approvedBy: string;
}

interface FaqInput {
  id: string;
  question: string;
  answer: string;
  category: string;
  active: boolean;
  approvedBy: string;
}

interface MessageInput {
  direction: 'INBOUND' | 'OUTBOUND';
  text: string;
  timestamp: string;
}

interface OrderItemInput {
  productId: string;
  quantity: number;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'smart-store-ai', time: new Date().toISOString() });
});

// Server-side AI Analysis & Grounded Suggested Reply (with guardrails)
app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  try {
    const { messages, products, faqs, channel } = req.body as {
      messages?: MessageInput[];
      products?: ProductInput[];
      faqs?: FaqInput[];
      channel?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'กรุณาระบุข้อความในบทสนทนาอย่างน้อย 1 ข้อความ' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY กรุณากำหนดในไฟล์ .env.local หรือ .env ก่อนใช้งาน AI Co-pilot',
      });
      return;
    }

    const safeProducts = Array.isArray(products) ? products.filter((p) => p && typeof p.sku === 'string') : [];
    const activeProducts = safeProducts.filter((p) => p.active);
    const safeFaqs = Array.isArray(faqs) ? faqs.filter((f) => f && typeof f.id === 'string' && f.active) : [];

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

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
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
            productInterestIds: {
              type: 'array',
              items: { type: 'string' },
            },
            missingInfo: {
              type: 'array',
              items: { type: 'string' },
            },
            leadSignal: {
              type: 'string',
              enum: ['LOW', 'MEDIUM', 'HIGH'],
            },
            confidence: { type: 'number' },
            reviewRequired: { type: 'boolean' },
            reviewReason: { type: 'string' },
            citedSources: {
              type: 'array',
              items: { type: 'string' },
            },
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

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      res.status(502).json({ error: 'ผลลัพธ์จาก AI ไม่ใช่รูปแบบ JSON ที่ถูกต้อง กรุณาลองวิเคราะห์อีกครั้ง' });
      return;
    }

    // Server-side Guardrail Post-Validation
    const validIds = new Set<string>([
      ...activeProducts.map((p) => p.sku),
      ...activeProducts.map((p) => p.id),
      ...safeFaqs.map((f) => f.id),
    ]);
    const citedSources: string[] = Array.isArray(parsed.citedSources) ? (parsed.citedSources as string[]) : [];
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

    const confidence = typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.5;
    if (confidence < 0.78) {
      guardrailFlags.push(`ความมั่นใจต่ำกว่าเกณฑ์ (${Math.round(confidence * 100)}% < 78%)`);
    }

    if (parsed.intent === 'PROMO_DISCOUNT' || parsed.intent === 'COMPLAINT' || parsed.intent === 'OUT_OF_SCOPE') {
      guardrailFlags.push(`หมวดข้อความเสี่ยง (${parsed.intent}) บังคับตรวจโดยพนักงาน`);
    }

    const reviewRequired = Boolean(parsed.reviewRequired) || guardrailFlags.length > 0 || citedSources.length === 0;
    if (citedSources.length === 0) {
      guardrailFlags.push('ไม่มีแหล่งอ้างอิงจาก Product/FAQ ที่อนุมัติ');
    }

    res.json({
      analysis: {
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
        modelUsed: MODEL_NAME,
      },
    });
  } catch (err) {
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
    res.status(500).json({ error: `เกิดข้อผิดพลาดในการวิเคราะห์ด้วย AI: ${message}` });
  }
});

// Server-side Deterministic Pricing & Order Validation Engine (Level 1 System Gate)
// Completely separated from AI — rules only!
app.post('/api/orders/validate', (req: Request, res: Response) => {
  const { items, products, promoCode, shippingName, shippingPhone, shippingAddress, paymentProofRef } = req.body as {
    items?: OrderItemInput[];
    products?: ProductInput[];
    promoCode?: string;
    shippingName?: string;
    shippingPhone?: string;
    shippingAddress?: string;
    paymentProofRef?: string;
  };

  const errors: string[] = [];
  const warnings: string[] = [];
  const safeProducts = Array.isArray(products) ? products : [];
  const safeItems = Array.isArray(items) ? items : [];
  const todayIso = new Date().toISOString().slice(0, 10);

  if (safeItems.length === 0) {
    errors.push('ต้องมีรายการสินค้าอย่างน้อย 1 รายการ');
  }

  const clientProductMap = new Map<string, ProductInput>();
  for (const p of safeProducts) {
    if (p && typeof p.id === 'string') clientProductMap.set(p.id, p);
  }

  // Aggregate quantities across duplicate rows for the same productId before checking stock
  const aggregatedQty = new Map<string, number>();
  for (const item of safeItems) {
    if (!item || typeof item.productId !== 'string') continue;
    const qty = Number(item.quantity);
    if (Number.isInteger(qty) && qty > 0) {
      aggregatedQty.set(item.productId, (aggregatedQty.get(item.productId) || 0) + qty);
    }
  }

  let subtotal = 0;
  let eligiblePromoDiscount = 0;
  const validatedItems: Array<{
    productId: string;
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }> = [];

  const normalizedPromo = (promoCode || '').trim().toUpperCase();
  let promoMatched = false;
  let promoExpired = false;
  const stockCheckedIds = new Set<string>();
  const priceMismatchWarned = new Set<string>();

  for (const item of safeItems) {
    const qty = Number(item.quantity);
    const serverProduct = SERVER_CATALOG.get(item.productId);
    const clientProduct = clientProductMap.get(item.productId);
    if (!serverProduct) {
      errors.push(`ไม่พบรหัสสินค้า ${String(item.productId)} ในแค็ตตาล็อกที่อนุมัติของเซิร์ฟเวอร์`);
      continue;
    }
    // Client may only deactivate a product (MVP Knowledge Base toggle), never raise price/stock
    const isActive = clientProduct ? Boolean(clientProduct.active) : true;
    if (!isActive) {
      errors.push(`สินค้า ${serverProduct.sku} (${serverProduct.name}) ปิดการขายชั่วคราว`);
    }
    if (
      clientProduct &&
      typeof clientProduct.unitPrice === 'number' &&
      clientProduct.unitPrice !== serverProduct.unitPrice &&
      !priceMismatchWarned.has(serverProduct.id)
    ) {
      priceMismatchWarned.add(serverProduct.id);
      warnings.push(
        `ราคาสินค้า ${serverProduct.sku} ถูกบังคับใช้ตามฐานข้อมูลเซิร์ฟเวอร์ (฿${serverProduct.unitPrice.toLocaleString('th-TH')}) แทนค่าที่ส่งมาจากไคลเอนต์ (฿${clientProduct.unitPrice.toLocaleString('th-TH')})`
      );
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      errors.push(`จำนวนสินค้า ${serverProduct.sku} ต้องเป็นจำนวนเต็มมากกว่า 0`);
      continue;
    }

    const totalQty = aggregatedQty.get(serverProduct.id) || qty;
    if (totalQty > serverProduct.stock && !stockCheckedIds.has(serverProduct.id)) {
      stockCheckedIds.add(serverProduct.id);
      errors.push(
        `สินค้า ${serverProduct.sku} คงเหลือ ${serverProduct.stock} ชิ้น ไม่เพียงพอสำหรับจำนวนรวม ${totalQty} ชิ้น`
      );
    }

    const lineTotal = serverProduct.unitPrice * qty;
    subtotal += lineTotal;
    validatedItems.push({
      productId: serverProduct.id,
      sku: serverProduct.sku,
      name: serverProduct.name,
      quantity: qty,
      unitPrice: serverProduct.unitPrice,
      lineTotal,
    });

    if (normalizedPromo && serverProduct.promoCode && serverProduct.promoCode.toUpperCase() === normalizedPromo) {
      promoMatched = true;
      if (serverProduct.promoValidUntil && serverProduct.promoValidUntil < todayIso) {
        promoExpired = true;
        errors.push(`โค้ดโปรโมชัน ${normalizedPromo} หมดอายุแล้วเมื่อ ${serverProduct.promoValidUntil}`);
      } else {
        const pct = Math.min(10, Math.max(0, Number(serverProduct.promoDiscountPercent) || 0)); // Hard rule: cap 10%
        eligiblePromoDiscount += Math.round((lineTotal * pct) / 100);
      }
    }
  }

  if (normalizedPromo && !promoMatched) {
    errors.push(`ไม่พบโค้ดโปรโมชัน ${normalizedPromo} ที่ตรงกับสินค้าในคำสั่งซื้อ`);
  }

  // Hard business rule: Shipping free at subtotal >= 2,000 THB, otherwise 60 THB
  const shippingFee = subtotal === 0 ? 0 : subtotal - eligiblePromoDiscount >= 2000 ? 0 : 60;
  const grandTotal = Math.max(0, subtotal - eligiblePromoDiscount + shippingFee);
  // VAT 7% extracted from inclusive retail price for tax invoice transparency
  const vatIncluded = Math.round(((grandTotal * 7) / 107) * 100) / 100;

  if (!shippingName || String(shippingName).trim().length < 2) {
    errors.push('ยังไม่ได้ระบุชื่อผู้รับสินค้า');
  }
  const cleanPhone = String(shippingPhone || '').replace(/[-\s]/g, '');
  if (!/^0\d{8,9}$/.test(cleanPhone)) {
    errors.push('เบอร์โทรศัพท์ผู้รับไม่ถูกต้อง (ต้องขึ้นต้นด้วย 0 และมี 9–10 หลัก)');
  }
  if (!shippingAddress || String(shippingAddress).trim().length < 10) {
    errors.push('กรุณาระบุที่อยู่จัดส่งให้ครบถ้วน (อย่างน้อย 10 ตัวอักษร)');
  }
  if (!paymentProofRef || String(paymentProofRef).trim().length < 4) {
    warnings.push('ยังไม่ได้ระบุเลขอ้างอิงหลักฐานการโอนเงิน (ต้องตรวจก่อนอนุมัติ Level 2)');
  }

  res.json({
    valid: errors.length === 0,
    gateLevel: 'LEVEL_1_SYSTEM_VALIDATION',
    errors,
    warnings,
    calculated: {
      items: validatedItems,
      subtotal,
      discountAmount: eligiblePromoDiscount,
      shippingFee,
      vatIncluded,
      grandTotal,
      appliedPromoCode: promoMatched && !promoExpired && errors.length === 0 ? normalizedPromo : '',
    },
    validatedAt: new Date().toISOString(),
  });
});

// Common Message Schema Webhook Simulator (LINE OA / FB Messenger ready)
app.post('/api/webhook/message', (req: Request, res: Response) => {
  const { channel, channelUserId, customerName, messageId, text, timestamp } = req.body as {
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
  if (processedMessageIds.has(normalizedMsgId)) {
    res.status(409).json({
      accepted: false,
      status: 'DUPLICATE_BLOCKED',
      error: `บล็อกข้อความซ้ำฝั่งเซิร์ฟเวอร์ด้วย Idempotency Key (${normalizedMsgId})`,
      messageId: normalizedMsgId,
    });
    return;
  }
  rememberMessageId(normalizedMsgId);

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

async function start() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMART STORE AI server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
