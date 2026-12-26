import { useEffect, useMemo, useState } from 'react';
import {
  ActiveTab,
  AiAnalysis,
  AuditLogEntry,
  Channel,
  DeliveryHandover,
  FaqItem,
  HandoverStatus,
  LeadRecord,
  LeadStatus,
  OrderRecord,
  ROLE_LABELS,
  StoreState,
  UserRole,
} from './types';
import { loadStoreState, resetStoreState, saveStoreState } from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { InboxView } from './components/InboxView';
import { PipelineView } from './components/PipelineView';
import { OrdersView } from './components/OrdersView';
import { KnowledgeView } from './components/KnowledgeView';
import { DashboardView } from './components/DashboardView';
import { AuditView } from './components/AuditView';

const TAB_TITLES: Record<ActiveTab, string> = {
  inbox: 'Inbox & AI Co-pilot',
  pipeline: 'Sales Pipeline',
  orders: 'Orders, Approval Gate & Handover',
  knowledge: 'Product Knowledge Base & FAQ',
  dashboard: 'Executive Dashboard & KPI',
  audit: 'Audit Trail & Webhook Events',
};

function makeUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;
}

function nextSequentialNumber(ids: string[], prefix: string): number {
  let max = 0;
  for (const id of ids) {
    if (id.startsWith(prefix)) {
      const n = Number(id.slice(prefix.length));
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max + 1;
}

export default function App() {
  const [state, setState] = useState<StoreState>(() => loadStoreState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('inbox');
  const [currentRole, setCurrentRole] = useState<UserRole>('ADMIN');
  const [selectedConversationId, setSelectedConversationId] = useState<string>(
    () => loadStoreState().conversations[0]?.id || ''
  );
  const [prefillOrder, setPrefillOrder] = useState<{
    customerId: string | null;
    conversationId?: string;
    leadId?: string;
  }>({ customerId: null });
  const [toast, setToast] = useState<string>('');

  useEffect(() => {
    saveStoreState(state);
  }, [state]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  const makeAudit = (
    action: string,
    entityType: AuditLogEntry['entityType'],
    entityId: string,
    oldValue: string,
    newValue: string,
    reason?: string
  ): AuditLogEntry => ({
    id: makeUniqueId('AUD'),
    actor: ROLE_LABELS[currentRole].actor,
    role: currentRole,
    action,
    entityType,
    entityId,
    oldValue,
    newValue,
    reason,
    timestamp: new Date().toISOString(),
  });

  const counts = useMemo(
    () => ({
      reviewCount: state.conversations.filter((c) => c.needsReview).length,
      followupCount: state.leads.filter((l) => l.status === 'FOLLOW_UP_DUE').length,
      pendingApprovalCount: state.orders.filter((o) => o.status === 'PENDING_APPROVAL').length,
    }),
    [state]
  );

  const handleSendMessage = (
    conversationId: string,
    text: string,
    meta: { usedAiDraft: boolean; aiDraftEdited: boolean }
  ) => {
    const nowIso = new Date().toISOString();
    const msgId = makeUniqueId('MSG');
    setState((prev) => ({
      ...prev,
      messages: [
        ...prev.messages,
        {
          id: msgId,
          conversationId,
          direction: 'OUTBOUND',
          text,
          timestamp: nowIso,
          processingStatus: 'PROCESSED',
          sentBy: ROLE_LABELS[currentRole].actor,
          usedAiDraft: meta.usedAiDraft,
          aiDraftEdited: meta.aiDraftEdited,
        },
      ],
      conversations: prev.conversations.map((c) =>
        c.id === conversationId
          ? { ...c, lastMessageAt: nowIso, unreadCount: 0, needsReview: false }
          : c
      ),
      leads: prev.leads.map((l) =>
        l.conversationId === conversationId && l.status === 'NEW_LEAD'
          ? { ...l, status: 'RESPONDED', updatedAt: nowIso }
          : l
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'MESSAGE_SENT',
          'MESSAGE',
          msgId,
          '-',
          meta.usedAiDraft
            ? meta.aiDraftEdited
              ? 'OUTBOUND (AI Draft Edited)'
              : 'OUTBOUND (AI Draft Accepted)'
            : 'OUTBOUND (Manual)',
          conversationId
        ),
      ],
    }));
    showToast('ส่งคำตอบลูกค้าและบันทึกประวัติเรียบร้อย');
  };

  const handleSaveAiAnalysis = (analysis: AiAnalysis) => {
    setState((prev) => ({
      ...prev,
      aiAnalyses: [...prev.aiAnalyses, analysis],
      conversations: prev.conversations.map((c) =>
        c.id === analysis.conversationId ? { ...c, needsReview: analysis.reviewRequired } : c
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'AI_ANALYZED',
          'AI_ANALYSIS',
          analysis.id,
          '-',
          `${analysis.intent} (${Math.round(analysis.confidence * 100)}%)`,
          analysis.reviewRequired ? analysis.reviewReason : 'ผ่านเกณฑ์อ้างอิงฐานความรู้'
        ),
      ],
    }));
    showToast(
      analysis.reviewRequired
        ? 'AI วิเคราะห์เสร็จแล้ว — ตรวจพบเงื่อนไขที่ต้องให้พนักงานตรวจทาน'
        : 'AI วิเคราะห์เสร็จแล้ว พร้อมร่างคำตอบอ้างอิง SKU/FAQ'
    );
  };

  const handleMarkReviewed = (conversationId: string) => {
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === conversationId ? { ...c, needsReview: false, unreadCount: 0 } : c
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit('CONVERSATION_REVIEWED', 'CONVERSATION', conversationId, 'needsReview:true', 'needsReview:false'),
      ],
    }));
    showToast('ปิดธงตรวจสอบบทสนทนาแล้ว');
  };

  const handleIngestWebhook = async (payload: {
    channel: Channel;
    channelUserId: string;
    customerName: string;
    messageId: string;
    text: string;
  }): Promise<{ status: string; detail: string; conversationId?: string }> => {
    const nowIso = new Date().toISOString();

    // Idempotency check against existing messages
    if (state.messages.some((m) => m.id === payload.messageId)) {
      const detail = `บล็อกข้อความซ้ำด้วย Idempotency Key (${payload.messageId})`;
      setState((prev) => ({
        ...prev,
        webhookLogs: [
          ...prev.webhookLogs,
          {
            id: `WH-${Date.now()}`,
            eventId: `EVT-${payload.messageId}`,
            messageId: payload.messageId,
            channel: payload.channel,
            customerName: payload.customerName,
            preview: payload.text.slice(0, 80),
            status: 'DUPLICATE_BLOCKED',
            detail,
            receivedAt: nowIso,
          },
        ],
        auditLogs: [
          ...prev.auditLogs,
          makeAudit('WEBHOOK_DUPLICATE_BLOCKED', 'WEBHOOK', payload.messageId, '-', 'IGNORED', detail),
        ],
      }));
      return { status: 'DUPLICATE_BLOCKED', detail };
    }

    try {
      const response = await fetch('/api/webhook/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, timestamp: nowIso }),
      });
      const data = await response.json();
      if (response.status === 409 && data.status === 'DUPLICATE_BLOCKED') {
        const dupDetail = data.error || `บล็อกข้อความซ้ำฝั่งเซิร์ฟเวอร์ (${payload.messageId})`;
        setState((prev) => ({
          ...prev,
          webhookLogs: [
            ...prev.webhookLogs,
            {
              id: makeUniqueId('WH'),
              eventId: `EVT-${payload.messageId}`,
              messageId: payload.messageId,
              channel: payload.channel,
              customerName: payload.customerName,
              preview: payload.text.slice(0, 80),
              status: 'DUPLICATE_BLOCKED',
              detail: dupDetail,
              receivedAt: nowIso,
            },
          ],
          auditLogs: [
            ...prev.auditLogs,
            makeAudit('WEBHOOK_DUPLICATE_BLOCKED', 'WEBHOOK', payload.messageId, '-', 'IGNORED', dupDetail),
          ],
        }));
        return { status: 'DUPLICATE_BLOCKED', detail: dupDetail };
      }
      if (!response.ok) {
        const errDetail = data.error || 'Webhook payload ไม่ถูกต้อง';
        setState((prev) => ({
          ...prev,
          webhookLogs: [
            ...prev.webhookLogs,
            {
              id: makeUniqueId('WH'),
              eventId: `EVT-${payload.messageId}`,
              messageId: payload.messageId,
              channel: payload.channel,
              customerName: payload.customerName,
              preview: payload.text.slice(0, 80),
              status: 'FAILED_DLQ',
              detail: errDetail,
              receivedAt: nowIso,
            },
          ],
        }));
        return { status: 'FAILED_DLQ', detail: errDetail };
      }

      const norm = data.normalizedEvent;
      // Compute target IDs synchronously outside setState updater (safe under React 19 concurrent batching)
      const existingCustomerSnap = state.customers.find(
        (c) => c.channel === norm.channel && c.channelUserId === norm.channelUserId
      );
      const nextCustId =
        existingCustomerSnap?.id ||
        `CUST-${String(nextSequentialNumber(state.customers.map((c) => c.id), 'CUST-')).padStart(3, '0')}`;
      const existingConvSnap = state.conversations.find((c) => c.customerId === nextCustId);
      const targetConvId =
        existingConvSnap?.id ||
        `CONV-${Math.max(1001, nextSequentialNumber(state.conversations.map((c) => c.id), 'CONV-'))}`;
      const nextLeadNum = Math.max(201, nextSequentialNumber(state.leads.map((l) => l.id), 'LEAD-'));

      setState((prev) => {
        const existingCustomer = prev.customers.find((c) => c.id === nextCustId);
        const existingConv = prev.conversations.find((c) => c.id === targetConvId);

        const nextCustomers = existingCustomer
          ? prev.customers.map((c) => (c.id === nextCustId ? { ...c, updatedAt: nowIso } : c))
          : [
              ...prev.customers,
              {
                id: nextCustId,
                channel: norm.channel as Channel,
                channelUserId: norm.channelUserId,
                name: norm.customerName,
                phone: '',
                address: '',
                consentStatus: 'GRANTED' as const,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
            ];

        const nextConvs = existingConv
          ? prev.conversations.map((c) =>
              c.id === targetConvId
                ? { ...c, lastMessageAt: nowIso, unreadCount: c.unreadCount + 1 }
                : c
            )
          : [
              ...prev.conversations,
              {
                id: targetConvId,
                customerId: nextCustId,
                channel: norm.channel as Channel,
                ownerId: 'แพรวพลอย (Sales)',
                startedAt: nowIso,
                lastMessageAt: nowIso,
                unreadCount: 1,
                needsReview: true,
              },
            ];

        const hasLead = prev.leads.some((l) => l.conversationId === targetConvId);
        const nextLeads = hasLead
          ? prev.leads
          : [
              ...prev.leads,
              {
                id: `LEAD-${nextLeadNum}`,
                customerId: nextCustId,
                conversationId: targetConvId,
                status: 'NEW_LEAD' as LeadStatus,
                ownerId: 'แพรวพลอย (Sales)',
                nextFollowupAt: nowIso.slice(0, 10),
                estimatedValue: 1690,
                followupCompleted: false,
                updatedAt: nowIso,
              },
            ];

        return {
          ...prev,
          customers: nextCustomers,
          conversations: nextConvs,
          leads: nextLeads,
          messages: [
            ...prev.messages,
            {
              id: norm.messageId,
              conversationId: targetConvId,
              direction: 'INBOUND',
              text: norm.text,
              timestamp: norm.timestamp,
              processingStatus: 'PROCESSED',
            },
          ],
          webhookLogs: [
            ...prev.webhookLogs,
            {
              id: makeUniqueId('WH'),
              eventId: norm.eventId,
              messageId: norm.messageId,
              channel: norm.channel as Channel,
              customerName: norm.customerName,
              preview: norm.text.slice(0, 80),
              status: 'ACCEPTED',
              detail: `Normalized via ${norm.schemaVersion} -> ${targetConvId}`,
              receivedAt: nowIso,
            },
          ],
          auditLogs: [
            ...prev.auditLogs,
            makeAudit('WEBHOOK_ACCEPTED', 'WEBHOOK', norm.messageId, '-', `CONVERSATION ${targetConvId}`),
          ],
        };
      });

      setSelectedConversationId(targetConvId);
      return {
        status: 'ACCEPTED',
        detail: `บันทึกเข้า ${targetConvId} เรียบร้อย กด “วิเคราะห์ด้วย AI” เพื่อทดสอบได้ทันที`,
        conversationId: targetConvId,
      };
    } catch {
      return { status: 'FAILED_DLQ', detail: 'เชื่อมต่อ Webhook Endpoint ไม่สำเร็จ' };
    }
  };

  const handleUpdateLeadStatus = (leadId: string, status: LeadStatus, lostReason?: string) => {
    const nowIso = new Date().toISOString();
    const target = state.leads.find((l) => l.id === leadId);
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              status,
              lostReason: status === 'LOST' ? lostReason : undefined,
              updatedAt: nowIso,
            }
          : l
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'LEAD_STATUS_UPDATED',
          'LEAD',
          leadId,
          target?.status || '-',
          status,
          lostReason
        ),
      ],
    }));
    showToast(`อัปเดตสถานะ ${leadId} เป็น ${status}`);
  };

  const handleToggleFollowupDone = (leadId: string) => {
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId
          ? { ...l, followupCompleted: !l.followupCompleted, updatedAt: new Date().toISOString() }
          : l
      ),
    }));
  };

  const handleCreateOrder = (order: OrderRecord) => {
    setState((prev) => ({
      ...prev,
      orders: [order, ...prev.orders],
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'ORDER_DRAFT_CREATED',
          'ORDER',
          order.id,
          '-',
          `DRAFT (฿${order.grandTotal.toLocaleString('th-TH')})`,
          order.promoCode ? `Promo: ${order.promoCode}` : undefined
        ),
      ],
    }));
    showToast(`สร้างร่างคำสั่งซื้อ ${order.id} แล้ว`);
  };

  const handleUpdateOrderValidation = (
    orderId: string,
    result: { valid: boolean; errors: string[]; warnings: string[]; validatedAt: string },
    calculated?: {
      subtotal: number;
      discountAmount: number;
      shippingFee: number;
      vatIncluded: number;
      grandTotal: number;
      appliedPromoCode: string;
    }
  ) => {
    const prevOrder = state.orders.find((o) => o.id === orderId);
    const nextStatus = result.valid ? 'PENDING_APPROVAL' : 'REJECTED';
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              ...(calculated
                ? {
                    subtotal: calculated.subtotal,
                    discountAmount: calculated.discountAmount,
                    shippingFee: calculated.shippingFee,
                    vatIncluded: calculated.vatIncluded,
                    grandTotal: calculated.grandTotal,
                  }
                : {}),
              systemValidation: result,
              status: nextStatus,
              updatedAt: result.validatedAt,
            }
          : o
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'ORDER_VALIDATED_L1',
          'ORDER',
          orderId,
          prevOrder?.status || '-',
          nextStatus,
          result.valid ? 'ผ่านเกณฑ์ Rule Engine' : result.errors.join(' | ')
        ),
      ],
    }));
    showToast(
      result.valid
        ? `${orderId} ผ่าน Level 1 — ส่งต่อรอผู้อนุมัติ Level 2`
        : `${orderId} ไม่ผ่าน Level 1 — กรุณาตรวจสอบรายการข้อผิดพลาด`
    );
  };

  const handleUpdateOrderDetails = (
    orderId: string,
    patch: {
      promoCode: string;
      shippingName: string;
      shippingPhone: string;
      shippingAddress: string;
      paymentProofRef: string;
    }
  ) => {
    const nowIso = new Date().toISOString();
    const prevOrder = state.orders.find((o) => o.id === orderId);
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              promoCode: patch.promoCode.trim().toUpperCase(),
              shippingName: patch.shippingName.trim(),
              shippingPhone: patch.shippingPhone.trim(),
              shippingAddress: patch.shippingAddress.trim(),
              paymentProofRef: patch.paymentProofRef.trim(),
              paymentStatus: patch.paymentProofRef.trim() ? 'PENDING_VERIFY' : 'UNPAID',
              status: 'DRAFT',
              systemValidation: undefined,
              updatedAt: nowIso,
            }
          : o
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'ORDER_UPDATED_DRAFT',
          'ORDER',
          orderId,
          prevOrder?.status || '-',
          'DRAFT',
          'แก้ไขข้อมูลก่อนส่งตรวจ Level 1 ใหม่'
        ),
      ],
    }));
    showToast(`อัปเดตข้อมูล ${orderId} แล้ว — กดรันตรวจ Level 1 เพื่อตรวจสอบใหม่`);
  };

  const handleApprovalDecision = (
    orderId: string,
    decision: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUESTED',
    reason: string
  ) => {
    const nowIso = new Date().toISOString();
    const prevOrder = state.orders.find((o) => o.id === orderId);
    const nextStatus = decision === 'APPROVED' ? 'READY_FOR_DELIVERY' : 'REJECTED';
    const shouldDeductStock =
      decision === 'APPROVED' &&
      prevOrder &&
      prevOrder.status === 'PENDING_APPROVAL';
    const orderedQtyByProduct = new Map<string, number>();
    if (shouldDeductStock && prevOrder) {
      for (const item of prevOrder.items) {
        orderedQtyByProduct.set(
          item.productId,
          (orderedQtyByProduct.get(item.productId) || 0) + item.quantity
        );
      }
    }
    const nextApprovalId = `APP-${Math.max(301, nextSequentialNumber(state.approvals.map((a) => a.id), 'APP-'))}`;
    setState((prev) => ({
      ...prev,
      products: shouldDeductStock
        ? prev.products.map((p) => {
            const qty = orderedQtyByProduct.get(p.id);
            return qty ? { ...p, stock: Math.max(0, p.stock - qty), updatedAt: nowIso } : p;
          })
        : prev.products,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              paymentStatus: decision === 'APPROVED' ? 'VERIFIED' : o.paymentStatus,
              updatedAt: nowIso,
            }
          : o
      ),
      leads:
        decision === 'APPROVED' && prevOrder?.leadId
          ? prev.leads.map((l) =>
              l.id === prevOrder.leadId
                ? { ...l, status: 'CONVERTED', followupCompleted: true, updatedAt: nowIso }
                : l
            )
          : prev.leads,
      approvals: [
        ...prev.approvals,
        {
          id: nextApprovalId,
          orderId,
          reviewerName: ROLE_LABELS[currentRole].actor,
          reviewerRole: currentRole,
          decision,
          reason,
          timestamp: nowIso,
        },
      ],
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          `ORDER_${decision}_L2`,
          'APPROVAL',
          orderId,
          prevOrder?.status || '-',
          nextStatus,
          reason
        ),
      ],
    }));
    showToast(`บันทึกผลการตัดสินใจ ${decision} สำหรับ ${orderId} เรียบร้อย`);
  };

  const handleCreateHandover = (orderId: string, carrier: string, trackingNo: string) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    if (state.handovers.some((h) => h.orderId === orderId)) {
      showToast('คำสั่งซื้อนี้ถูกส่งมอบแล้ว (ป้องกันการส่งซ้ำ)');
      return;
    }
    const nowIso = new Date().toISOString();
    const hoId = `HO-2026-${String(nextSequentialNumber(state.handovers.map((h) => h.id), 'HO-2026-')).padStart(3, '0')}`;
    const handover: DeliveryHandover = {
      id: hoId,
      orderId,
      carrier,
      trackingNo,
      recipientName: order.shippingName,
      recipientPhone: order.shippingPhone,
      recipientAddress: order.shippingAddress,
      status: 'ACCEPTED',
      handedOverBy: ROLE_LABELS[currentRole].actor,
      handedOverAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, status: 'HANDED_OVER', updatedAt: nowIso } : o
      ),
      handovers: [handover, ...prev.handovers],
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'HANDOVER_CREATED_L3',
          'HANDOVER',
          hoId,
          order.status,
          `HANDED_OVER (${trackingNo})`,
          carrier
        ),
      ],
    }));
    showToast(`สร้างใบส่งมอบ ${hoId} สำเร็จ`);
  };

  const handleUpdateHandoverStatus = (handoverId: string, status: HandoverStatus) => {
    const nowIso = new Date().toISOString();
    const ho = state.handovers.find((h) => h.id === handoverId);
    setState((prev) => ({
      ...prev,
      handovers: prev.handovers.map((h) =>
        h.id === handoverId ? { ...h, status, updatedAt: nowIso } : h
      ),
      orders:
        status === 'DELIVERED' && ho
          ? prev.orders.map((o) =>
              o.id === ho.orderId ? { ...o, status: 'DELIVERED', updatedAt: nowIso } : o
            )
          : prev.orders,
      auditLogs: [
        ...prev.auditLogs,
        makeAudit('HANDOVER_STATUS_UPDATED', 'HANDOVER', handoverId, ho?.status || '-', status),
      ],
    }));
  };

  const handleToggleProductActive = (productId: string) => {
    const target = state.products.find((p) => p.id === productId);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, active: !p.active, updatedAt: new Date().toISOString() } : p
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'PRODUCT_TOGGLED',
          'PRODUCT',
          target.sku,
          target.active ? 'Active' : 'Inactive',
          target.active ? 'Inactive' : 'Active'
        ),
      ],
    }));
  };

  const handleAddFaq = (faq: Omit<FaqItem, 'id' | 'updatedAt' | 'approvedBy'>) => {
    const id = `FAQ-${String(nextSequentialNumber(state.faqs.map((f) => f.id), 'FAQ-')).padStart(2, '0')}`;
    const newFaq: FaqItem = {
      ...faq,
      id,
      approvedBy: ROLE_LABELS[currentRole].actor,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      faqs: [...prev.faqs, newFaq],
      auditLogs: [
        ...prev.auditLogs,
        makeAudit('FAQ_CREATED', 'FAQ', id, '-', newFaq.question),
      ],
    }));
    showToast(`เพิ่มคำตอบมาตรฐาน ${id} แล้ว`);
  };

  const handleToggleFaqActive = (faqId: string) => {
    const target = state.faqs.find((f) => f.id === faqId);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      faqs: prev.faqs.map((f) =>
        f.id === faqId ? { ...f, active: !f.active, updatedAt: new Date().toISOString() } : f
      ),
      auditLogs: [
        ...prev.auditLogs,
        makeAudit(
          'FAQ_TOGGLED',
          'FAQ',
          faqId,
          target.active ? 'Active' : 'Inactive',
          target.active ? 'Inactive' : 'Active'
        ),
      ],
    }));
  };

  const handleResetDemo = () => {
    const fresh = resetStoreState();
    setState(fresh);
    setSelectedConversationId(fresh.conversations[0]?.id || '');
    showToast('รีเซ็ตข้อมูลจำลองกลับสู่ค่าเริ่มต้นแล้ว');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F7F9]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        currentRole={currentRole}
        onChangeRole={(role) => {
          setCurrentRole(role);
          showToast(`สลับบทบาทเป็น ${ROLE_LABELS[role].name}`);
        }}
        counts={counts}
        onResetDemo={handleResetDemo}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Workspace Header */}
        <header className="h-[57px] px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-slate-400 whitespace-nowrap">SMART STORE AI</span>
            <span className="text-xs text-slate-300">/</span>
            <h1 className="text-sm font-bold text-slate-900 truncate">{TAB_TITLES[activeTab]}</h1>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
            <span className="hidden sm:inline text-slate-500">ผู้ใช้งานปัจจุบัน:</span>
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {ROLE_LABELS[currentRole].actor}
            </span>
          </div>
        </header>

        {/* Active Workspace */}
        <main className="flex-1 min-w-0">
          {activeTab === 'inbox' && (
            <InboxView
              customers={state.customers}
              conversations={state.conversations}
              messages={state.messages}
              aiAnalyses={state.aiAnalyses}
              leads={state.leads}
              products={state.products}
              faqs={state.faqs}
              selectedConversationId={selectedConversationId}
              onSelectConversation={setSelectedConversationId}
              onSendMessage={handleSendMessage}
              onSaveAiAnalysis={handleSaveAiAnalysis}
              onIngestWebhook={handleIngestWebhook}
              onCreateOrderFromConversation={(convId) => {
                const conv = state.conversations.find((c) => c.id === convId);
                const lead = state.leads.find((l) => l.conversationId === convId);
                if (conv) {
                  setPrefillOrder({
                    customerId: conv.customerId,
                    conversationId: convId,
                    leadId: lead?.id,
                  });
                  setActiveTab('orders');
                }
              }}
              onMarkReviewed={handleMarkReviewed}
            />
          )}

          {activeTab === 'pipeline' && (
            <PipelineView
              leads={state.leads}
              customers={state.customers}
              onUpdateLeadStatus={handleUpdateLeadStatus}
              onToggleFollowupDone={handleToggleFollowupDone}
              onOpenConversation={(convId) => {
                setSelectedConversationId(convId);
                setActiveTab('inbox');
              }}
              onCreateOrderForLead={(lead: LeadRecord) => {
                setPrefillOrder({
                  customerId: lead.customerId,
                  conversationId: lead.conversationId,
                  leadId: lead.id,
                });
                setActiveTab('orders');
              }}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              orders={state.orders}
              approvals={state.approvals}
              handovers={state.handovers}
              customers={state.customers}
              products={state.products}
              currentRole={currentRole}
              draftPrefillCustomerId={prefillOrder.customerId}
              draftPrefillConversationId={prefillOrder.conversationId}
              draftPrefillLeadId={prefillOrder.leadId}
              onClearPrefill={() => setPrefillOrder({ customerId: null })}
              onCreateOrder={handleCreateOrder}
              onUpdateOrderDetails={handleUpdateOrderDetails}
              onUpdateOrderValidation={handleUpdateOrderValidation}
              onApprovalDecision={handleApprovalDecision}
              onCreateHandover={handleCreateHandover}
              onUpdateHandoverStatus={handleUpdateHandoverStatus}
            />
          )}

          {activeTab === 'knowledge' && (
            <KnowledgeView
              products={state.products}
              faqs={state.faqs}
              currentRole={currentRole}
              onToggleProductActive={handleToggleProductActive}
              onAddFaq={handleAddFaq}
              onToggleFaqActive={handleToggleFaqActive}
            />
          )}

          {activeTab === 'dashboard' && <DashboardView state={state} />}

          {activeTab === 'audit' && (
            <AuditView auditLogs={state.auditLogs} webhookLogs={state.webhookLogs} />
          )}
        </main>
      </div>

      {/* Subtle transient feedback toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
