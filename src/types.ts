export type Channel = 'LINE_OA' | 'FACEBOOK_MESSENGER' | 'WEB_CHAT';

export type UserRole = 'SALES_AGENT' | 'APPROVER' | 'DELIVERY_OWNER' | 'ADMIN';

export type LeadStatus =
  | 'NEW_LEAD'
  | 'RESPONDED'
  | 'INTERESTED'
  | 'NEGOTIATING'
  | 'FOLLOW_UP_DUE'
  | 'CONVERTED'
  | 'LOST';

export type OrderStatus =
  | 'DRAFT'
  | 'PENDING_VALIDATION'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'APPROVED'
  | 'READY_FOR_DELIVERY'
  | 'HANDED_OVER'
  | 'DELIVERED'
  | 'CANCELLED';

export type AiIntent =
  | 'PRICE_INQUIRY'
  | 'PRODUCT_SPEC'
  | 'PROMO_DISCOUNT'
  | 'ORDER_INTENT'
  | 'SHIPPING_POLICY'
  | 'COMPLAINT'
  | 'OUT_OF_SCOPE';

export type HandoverStatus = 'PENDING_ACCEPT' | 'ACCEPTED' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  stock: number;
  description: string;
  imageUrl: string;
  promoCode?: string;
  promoDiscountPercent?: number;
  promoValidUntil?: string; // YYYY-MM-DD
  active: boolean;
  approvedBy: string;
  updatedAt: string;
}

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  active: boolean;
  approvedBy: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  channel: Channel;
  channelUserId: string;
  name: string;
  phone: string;
  address: string;
  consentStatus: 'GRANTED' | 'PENDING' | 'WITHDRAWN';
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  customerId: string;
  channel: Channel;
  ownerId: string;
  startedAt: string;
  lastMessageAt: string;
  firstResponseSeconds?: number;
  unreadCount: number;
  needsReview: boolean;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  direction: 'INBOUND' | 'OUTBOUND';
  text: string;
  timestamp: string;
  processingStatus: 'PROCESSED' | 'DUPLICATE_IGNORED' | 'FAILED';
  sentBy?: string;
  usedAiDraft?: boolean;
  aiDraftEdited?: boolean;
}

export interface AiAnalysis {
  id: string;
  conversationId: string;
  messageId: string;
  intent: AiIntent;
  summary: string;
  productInterestIds: string[];
  missingInfo: string[];
  leadSignal: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number;
  reviewRequired: boolean;
  reviewReason: string;
  citedSources: string[];
  suggestedReply: string;
  guardrailFlags: string[];
  analyzedAt: string;
  modelUsed: string;
}

export interface LeadRecord {
  id: string;
  customerId: string;
  conversationId: string;
  status: LeadStatus;
  ownerId: string;
  nextFollowupAt?: string;
  lostReason?: string;
  estimatedValue: number;
  followupCompleted: boolean;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  validatedAt: string;
}

export interface OrderRecord {
  id: string;
  customerId: string;
  conversationId?: string;
  leadId?: string;
  items: OrderItem[];
  promoCode: string;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  vatIncluded: number;
  grandTotal: number;
  shippingName: string;
  shippingPhone: string;
  shippingAddress: string;
  paymentProofRef: string;
  paymentStatus: 'UNPAID' | 'PENDING_VERIFY' | 'VERIFIED' | 'REFUNDED';
  status: OrderStatus;
  systemValidation?: ValidationResult;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRecord {
  id: string;
  orderId: string;
  reviewerName: string;
  reviewerRole: UserRole;
  decision: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUESTED';
  reason: string;
  timestamp: string;
}

export interface DeliveryHandover {
  id: string;
  orderId: string;
  carrier: string;
  trackingNo: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  status: HandoverStatus;
  handedOverBy: string;
  handedOverAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  role: UserRole;
  action: string;
  entityType:
    | 'CUSTOMER'
    | 'CONVERSATION'
    | 'MESSAGE'
    | 'AI_ANALYSIS'
    | 'LEAD'
    | 'ORDER'
    | 'APPROVAL'
    | 'HANDOVER'
    | 'PRODUCT'
    | 'FAQ'
    | 'WEBHOOK';
  entityId: string;
  oldValue: string;
  newValue: string;
  reason?: string;
  timestamp: string;
}

export interface WebhookEventLog {
  id: string;
  eventId: string;
  messageId: string;
  channel: Channel;
  customerName: string;
  preview: string;
  status: 'ACCEPTED' | 'DUPLICATE_BLOCKED' | 'FAILED_DLQ';
  detail: string;
  receivedAt: string;
}

export interface StoreState {
  products: Product[];
  faqs: FaqItem[];
  customers: Customer[];
  conversations: Conversation[];
  messages: ChatMessage[];
  aiAnalyses: AiAnalysis[];
  leads: LeadRecord[];
  orders: OrderRecord[];
  approvals: ApprovalRecord[];
  handovers: DeliveryHandover[];
  auditLogs: AuditLogEntry[];
  webhookLogs: WebhookEventLog[];
}

export type ActiveTab = 'inbox' | 'pipeline' | 'orders' | 'knowledge' | 'dashboard' | 'audit';

export const ROLE_LABELS: Record<UserRole, { name: string; actor: string; desc: string }> = {
  SALES_AGENT: {
    name: 'พนักงานขาย (Sales Agent)',
    actor: 'แพรวพลอย (Sales)',
    desc: 'ตอบแชท, ตรวจร่าง AI, จัดการ Lead, สร้างร่าง Order',
  },
  APPROVER: {
    name: 'ผู้อนุมัติ (Approver)',
    actor: 'ธนากร (Manager)',
    desc: 'อนุมัติ/ปฏิเสธ Order Level 2, ตรวจสลิป, จัดการ KB',
  },
  DELIVERY_OWNER: {
    name: 'ฝ่ายจัดส่ง (Delivery Owner)',
    actor: 'กิตติศักดิ์ (Delivery)',
    desc: 'รับมอบ Order ที่อนุมัติแล้ว, สร้าง Handover ID และ Tracking',
  },
  ADMIN: {
    name: 'ผู้ดูแลระบบ (Admin)',
    actor: 'ชัญญาภัทร (Admin)',
    desc: 'เข้าถึงทุกโมดูล, อนุมัติคำสั่งซื้อ, แก้ไขฐานความรู้ และ Audit',
  },
};

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; color: string }> = {
  NEW_LEAD: { label: 'New Lead · ลูกค้าใหม่', color: 'text-slate-700' },
  RESPONDED: { label: 'Responded · ตอบแล้ว', color: 'text-sky-700' },
  INTERESTED: { label: 'Interested · สนใจสินค้า', color: 'text-[#0F5132]' },
  NEGOTIATING: { label: 'Negotiating · เจรจา/ถามราคา', color: 'text-amber-700' },
  FOLLOW_UP_DUE: { label: 'Follow-up Due · ถึงกำหนดติดตาม', color: 'text-red-700' },
  CONVERTED: { label: 'Converted · เกิดคำสั่งซื้อ', color: 'text-emerald-700' },
  LOST: { label: 'Lost · ปิดโอกาสขาย', color: 'text-slate-500' },
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; color: string }> = {
  DRAFT: { label: 'Draft', color: 'text-slate-600' },
  PENDING_VALIDATION: { label: 'Pending Validation', color: 'text-slate-700' },
  PENDING_APPROVAL: { label: 'Pending Approval', color: 'text-amber-700' },
  REJECTED: { label: 'Correction Required', color: 'text-red-700' },
  APPROVED: { label: 'Approved', color: 'text-emerald-700' },
  READY_FOR_DELIVERY: { label: 'Ready for Delivery', color: 'text-sky-700' },
  HANDED_OVER: { label: 'Handed Over', color: 'text-[#0F5132]' },
  DELIVERED: { label: 'Delivered', color: 'text-emerald-800' },
  CANCELLED: { label: 'Cancelled', color: 'text-slate-400' },
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  LINE_OA: 'LINE OA',
  FACEBOOK_MESSENGER: 'FB Messenger',
  WEB_CHAT: 'Web Chat',
};

export const INTENT_LABEL: Record<AiIntent, string> = {
  PRICE_INQUIRY: 'สอบถามราคา',
  PRODUCT_SPEC: 'สเปกสินค้า',
  PROMO_DISCOUNT: 'ขอส่วนลด / โปรโมชัน',
  ORDER_INTENT: 'ต้องการสั่งซื้อ',
  SHIPPING_POLICY: 'เงื่อนไขจัดส่ง / ประกัน',
  COMPLAINT: 'ข้อร้องเรียน / เคลม',
  OUT_OF_SCOPE: 'นอกฐานความรู้',
};
