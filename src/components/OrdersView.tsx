import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  ApprovalRecord,
  Customer,
  DeliveryHandover,
  HandoverStatus,
  ORDER_STATUS_META,
  OrderRecord,
  Product,
  ROLE_LABELS,
  UserRole,
} from '../types';
import { calculateOrderPreview, formatDateTime, formatThb } from '../utils/pricing';
import { ProductImage } from './ProductImage';

interface OrdersViewProps {
  orders: OrderRecord[];
  approvals: ApprovalRecord[];
  handovers: DeliveryHandover[];
  customers: Customer[];
  products: Product[];
  currentRole: UserRole;
  draftPrefillCustomerId: string | null;
  draftPrefillConversationId?: string;
  draftPrefillLeadId?: string;
  onClearPrefill: () => void;
  onCreateOrder: (order: OrderRecord) => void;
  onUpdateOrderDetails: (
    orderId: string,
    patch: {
      promoCode: string;
      shippingName: string;
      shippingPhone: string;
      shippingAddress: string;
      paymentProofRef: string;
    }
  ) => void;
  onUpdateOrderValidation: (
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
  ) => void;
  onApprovalDecision: (
    orderId: string,
    decision: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUESTED',
    reason: string
  ) => void;
  onCreateHandover: (orderId: string, carrier: string, trackingNo: string) => void;
  onUpdateHandoverStatus: (handoverId: string, status: HandoverStatus) => void;
}

export function OrdersView({
  orders,
  approvals,
  handovers,
  customers,
  products,
  currentRole,
  draftPrefillCustomerId,
  draftPrefillConversationId,
  draftPrefillLeadId,
  onClearPrefill,
  onCreateOrder,
  onUpdateOrderDetails,
  onUpdateOrderValidation,
  onApprovalDecision,
  onCreateHandover,
  onUpdateHandoverStatus,
}: OrdersViewProps) {
  const [subTab, setSubTab] = useState<'ORDERS' | 'HANDOVER'>('ORDERS');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(orders[0]?.id || '');
  const [showCreateModal, setShowCreateModal] = useState(Boolean(draftPrefillCustomerId));

  // New Order Draft Form
  const initialCustomer =
    customers.find((c) => c.id === draftPrefillCustomerId) || customers[0];
  const [customerId, setCustomerId] = useState(initialCustomer?.id || '');
  const [draftItems, setDraftItems] = useState<Array<{ productId: string; quantity: number }>>([
    { productId: products[0]?.id || '', quantity: 1 },
  ]);
  const [promoCode, setPromoCode] = useState('');
  const [shippingName, setShippingName] = useState(initialCustomer?.name || '');
  const [shippingPhone, setShippingPhone] = useState(initialCustomer?.phone || '');
  const [shippingAddress, setShippingAddress] = useState(initialCustomer?.address || '');
  const [paymentProofRef, setPaymentProofRef] = useState('');

  // Gate actions state
  const [validatingId, setValidatingId] = useState<string | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [carrierInput, setCarrierInput] = useState('Flash Express (Manual)');
  const [trackingInput, setTrackingInput] = useState('');
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editPromo, setEditPromo] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editSlip, setEditSlip] = useState('');

  useEffect(() => {
    if (!draftPrefillCustomerId) return;
    const cust = customers.find((c) => c.id === draftPrefillCustomerId);
    if (cust) {
      setCustomerId(cust.id);
      setShippingName(cust.name);
      setShippingPhone(cust.phone);
      setShippingAddress(cust.address);
      setShowCreateModal(true);
    }
  }, [draftPrefillCustomerId, customers]);

  const canApprove = currentRole === 'APPROVER' || currentRole === 'ADMIN';
  const canHandover = currentRole === 'DELIVERY_OWNER' || currentRole === 'ADMIN';

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const handoverByOrder = useMemo(() => new Map(handovers.map((h) => [h.orderId, h])), [handovers]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0];
  const orderApprovals = useMemo(() => {
    if (!selectedOrder) return [];
    return approvals
      .filter((a) => a.orderId === selectedOrder.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [approvals, selectedOrder]);

  const previewCalc = useMemo(
    () => calculateOrderPreview(draftItems, products, promoCode),
    [draftItems, products, promoCode]
  );

  const openCreateModal = () => {
    const cust = customers.find((c) => c.id === customerId) || customers[0];
    if (cust) {
      setCustomerId(cust.id);
      setShippingName(cust.name);
      setShippingPhone(cust.phone);
      setShippingAddress(cust.address);
    }
    setShowCreateModal(true);
  };

  const handleCustomerPick = (id: string) => {
    setCustomerId(id);
    const cust = customers.find((c) => c.id === id);
    if (cust) {
      setShippingName(cust.name);
      setShippingPhone(cust.phone);
      setShippingAddress(cust.address);
    }
  };

  const handleSubmitNewOrder = () => {
    if (previewCalc.items.length === 0) return;
    let maxNum = 0;
    for (const o of orders) {
      if (o.id.startsWith('ORD-2026-')) {
        const n = Number(o.id.slice('ORD-2026-'.length));
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    const newId = `ORD-2026-${String(maxNum + 1).padStart(3, '0')}`;
    const nowIso = new Date().toISOString();
    const newOrder: OrderRecord = {
      id: newId,
      customerId,
      conversationId: draftPrefillConversationId,
      leadId: draftPrefillLeadId,
      items: previewCalc.items,
      promoCode: promoCode.trim().toUpperCase(),
      subtotal: previewCalc.subtotal,
      discountAmount: previewCalc.discountAmount,
      shippingFee: previewCalc.shippingFee,
      vatIncluded: previewCalc.vatIncluded,
      grandTotal: previewCalc.grandTotal,
      shippingName: shippingName.trim(),
      shippingPhone: shippingPhone.trim(),
      shippingAddress: shippingAddress.trim(),
      paymentProofRef: paymentProofRef.trim(),
      paymentStatus: paymentProofRef.trim() ? 'PENDING_VERIFY' : 'UNPAID',
      status: 'DRAFT',
      createdBy: ROLE_LABELS[currentRole].actor,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onCreateOrder(newOrder);
    setSelectedOrderId(newId);
    setShowCreateModal(false);
    setPromoCode('');
    setPaymentProofRef('');
    onClearPrefill();
  };

  const handleRunLevel1Validation = async (order: OrderRecord) => {
    setValidatingId(order.id);
    try {
      const response = await fetch('/api/orders/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          products,
          promoCode: order.promoCode,
          shippingName: order.shippingName,
          shippingPhone: order.shippingPhone,
          shippingAddress: order.shippingAddress,
          paymentProofRef: order.paymentProofRef,
        }),
      });
      const data = await response.json();
      onUpdateOrderValidation(
        order.id,
        {
          valid: Boolean(data.valid),
          errors: Array.isArray(data.errors) ? data.errors : [],
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
          validatedAt: data.validatedAt || new Date().toISOString(),
        },
        data.calculated
      );
    } finally {
      setValidatingId(null);
    }
  };

  const handleCreateHandoverSubmit = (orderId: string) => {
    if (!trackingInput.trim()) return;
    onCreateHandover(orderId, carrierInput.trim() || 'Manual Courier', trackingInput.trim());
    setTrackingInput('');
  };

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-5">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('ORDERS')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'ORDERS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            คำสั่งซื้อและการอนุมัติ ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('HANDOVER')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'HANDOVER' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            ส่งมอบจัดส่ง ({handovers.length})
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg hover:bg-[#0B3D26] whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          สร้างร่างคำสั่งซื้อ (Draft)
        </button>
      </div>

      {subTab === 'ORDERS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Order list */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
              รายการคำสั่งซื้อทั้งหมด
            </div>
            <div className="divide-y divide-slate-100">
              {orders.map((ord) => {
                const active = selectedOrder?.id === ord.id;
                const statusMeta = ORDER_STATUS_META[ord.status];
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(ord.id);
                      setDecisionReason('');
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? 'bg-[#EEF5F1]/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-mono font-semibold text-slate-900">
                        {ord.id}
                      </span>
                      <span className="text-[13px] font-mono tabular-nums font-semibold text-slate-900">
                        {formatThb(ord.grandTotal)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">{ord.shippingName}</div>
                    <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                      <span className={`font-semibold ${statusMeta.color}`}>{statusMeta.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatDateTime(ord.updatedAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Order detail & 3-level gate */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            {selectedOrder ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-mono font-bold text-slate-900">
                        {selectedOrder.id}
                      </h2>
                      <span className="text-xs text-slate-400">·</span>
                      <span
                        className={`text-xs font-semibold ${ORDER_STATUS_META[selectedOrder.status].color}`}
                      >
                        {ORDER_STATUS_META[selectedOrder.status].label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      ผู้รับ: {selectedOrder.shippingName} · {selectedOrder.shippingPhone}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      ที่อยู่: {selectedOrder.shippingAddress || 'ยังไม่ระบุ'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">ยอดสุทธิ (Rule Engine)</div>
                    <div className="text-2xl font-mono tabular-nums font-bold text-[#0F5132]">
                      {formatThb(selectedOrder.grandTotal)}
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-900">รายการสินค้า</div>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedOrder.items.map((item) => {
                      const prod = productMap.get(item.productId);
                      return (
                        <div key={item.sku} className="p-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-md overflow-hidden shrink-0 border border-slate-200">
                              <ProductImage src={prod?.imageUrl || ''} alt={item.name} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-slate-900 truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {item.sku} · {formatThb(item.unitPrice)} × {item.quantity}
                              </div>
                            </div>
                          </div>
                          <div className="text-[13px] font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                            {formatThb(item.lineTotal)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">ราคารวม</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatThb(selectedOrder.subtotal)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        ส่วนลด {selectedOrder.promoCode ? `(${selectedOrder.promoCode})` : ''}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-emerald-700">
                        -{formatThb(selectedOrder.discountAmount)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">ค่าจัดส่ง</span>
                      <span className="font-mono tabular-nums font-medium">
                        {selectedOrder.shippingFee === 0 ? 'ฟรี' : formatThb(selectedOrder.shippingFee)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">VAT 7% (รวมในราคา)</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatThb(selectedOrder.vatIncluded)}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 pt-1">
                    หลักฐานชำระเงิน:{' '}
                    <span className="font-mono">
                      {selectedOrder.paymentProofRef || 'ยังไม่ระบุเลขอ้างอิงสลิป'}
                    </span>{' '}
                    · สถานะ: {selectedOrder.paymentStatus}
                  </div>
                  {(selectedOrder.status === 'DRAFT' || selectedOrder.status === 'REJECTED') && (
                    <div className="pt-2">
                      {editingOrderId === selectedOrder.id ? (
                        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                          <div className="text-xs font-semibold text-slate-900">
                            แก้ไขข้อมูลคำสั่งซื้อก่อนส่งตรวจ Level 1 ใหม่
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="ชื่อผู้รับ"
                              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                            />
                            <input
                              type="text"
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              placeholder="เบอร์โทรศัพท์"
                              className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                            <input
                              type="text"
                              value={editPromo}
                              onChange={(e) => setEditPromo(e.target.value)}
                              placeholder="โค้ดโปรโมชัน"
                              className="h-8 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md"
                            />
                            <input
                              type="text"
                              value={editSlip}
                              onChange={(e) => setEditSlip(e.target.value)}
                              placeholder="เลขอ้างอิงสลิป"
                              className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={editAddress}
                            onChange={(e) => setEditAddress(e.target.value)}
                            placeholder="ที่อยู่จัดส่ง"
                            className="w-full p-2 text-xs bg-white border border-slate-300 rounded-md resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingOrderId(null)}
                              className="h-7 px-2.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-md"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateOrderDetails(selectedOrder.id, {
                                  promoCode: editPromo,
                                  shippingName: editName,
                                  shippingPhone: editPhone,
                                  shippingAddress: editAddress,
                                  paymentProofRef: editSlip,
                                });
                                setEditingOrderId(null);
                              }}
                              className="h-7 px-3 text-xs font-semibold text-white bg-[#0F5132] rounded-md"
                            >
                              บันทึกการแก้ไข
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditPromo(selectedOrder.promoCode);
                            setEditName(selectedOrder.shippingName);
                            setEditPhone(selectedOrder.shippingPhone);
                            setEditAddress(selectedOrder.shippingAddress);
                            setEditSlip(selectedOrder.paymentProofRef);
                            setEditingOrderId(selectedOrder.id);
                          }}
                          className="text-xs font-semibold text-[#0F5132] hover:underline"
                        >
                          แก้ไขที่อยู่ / โค้ดโปรโมชัน / เลขสลิป เพื่อส่งตรวจ Level 1 ใหม่
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 3-Level Human Approval Gate */}
                <div className="space-y-4 pt-4 border-t border-slate-200">
                  <div className="text-xs font-bold text-slate-900">
                    Human Approval Gate (3 ระดับ)
                  </div>

                  {/* Level 1 */}
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Level 1 · System Validation (Rule Engine)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ตรวจสต็อก ราคาจริง โปรโมชันหมดอายุ ส่วนลดสูงสุด 10% และที่อยู่จัดส่ง
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRunLevel1Validation(selectedOrder)}
                        disabled={validatingId === selectedOrder.id}
                        className="h-8 px-3 text-xs font-semibold text-[#0F5132] bg-white border border-[#0F5132]/30 rounded-md hover:bg-[#EEF5F1] whitespace-nowrap"
                      >
                        {validatingId === selectedOrder.id
                          ? 'กำลังตรวจสอบ...'
                          : 'รันตรวจ Level 1 (Server)'}
                      </button>
                    </div>
                    {selectedOrder.systemValidation && (
                      <div className="space-y-1 pt-1">
                        {selectedOrder.systemValidation.valid ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ผ่านเกณฑ์คำนวณและข้อมูลพื้นฐาน (Ready for Level 2)
                          </div>
                        ) : (
                          selectedOrder.systemValidation.errors.map((err) => (
                            <div
                              key={err}
                              className="flex items-start gap-1.5 text-xs text-red-700"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{err}</span>
                            </div>
                          ))
                        )}
                        {selectedOrder.systemValidation.warnings.map((w) => (
                          <div key={w} className="text-[11px] text-amber-700">
                            ข้อสังเกต: {w}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Level 2 */}
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Level 2 · Human Approval (จำกัดสิทธิ์ Approver / Admin)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          AI และ Sales Agent ไม่มีสิทธิ์อนุมัติคำสั่งซื้อเอง
                        </div>
                      </div>
                      {!canApprove && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                          <Lock className="w-3.5 h-3.5" />
                          สิทธิ์ปัจจุบันไม่อนุญาต
                        </span>
                      )}
                    </div>

                    {selectedOrder.status === 'PENDING_APPROVAL' && canApprove && (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={decisionReason}
                          onChange={(e) => setDecisionReason(e.target.value)}
                          placeholder="ระบุเหตุผลการอนุมัติ / สิ่งที่ต้องแก้ไข (บันทึกลง Audit Log)"
                          className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onApprovalDecision(
                                selectedOrder.id,
                                'APPROVED',
                                decisionReason.trim() || 'ตรวจสอบยอดและหลักฐานชำระเงินถูกต้อง'
                              );
                              setDecisionReason('');
                            }}
                            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-[#0F5132] rounded-md hover:bg-[#0B3D26]"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            อนุมัติคำสั่งซื้อ (Approve)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApprovalDecision(
                                selectedOrder.id,
                                'CORRECTION_REQUESTED',
                                decisionReason.trim() || 'กรุณาตรวจสอบสลิปหรือที่อยู่จัดส่งเพิ่มเติม'
                              );
                              setDecisionReason('');
                            }}
                            className="h-8 px-3 text-xs font-medium text-amber-800 bg-white border border-amber-300 rounded-md hover:bg-amber-50"
                          >
                            ส่งกลับแก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApprovalDecision(
                                selectedOrder.id,
                                'REJECTED',
                                decisionReason.trim() || 'ไม่ผ่านเงื่อนไขการอนุมัติ'
                              );
                              setDecisionReason('');
                            }}
                            className="h-8 px-3 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50"
                          >
                            ไม่อนุมัติ
                          </button>
                        </div>
                      </div>
                    )}

                    {orderApprovals.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-200">
                        {orderApprovals.map((app) => (
                          <div key={app.id} className="text-xs text-slate-700">
                            <span className="font-mono font-semibold">{app.decision}</span> ·{' '}
                            {app.reviewerName} — {app.reason}{' '}
                            <span className="text-slate-400 font-mono text-[11px]">
                              ({formatDateTime(app.timestamp)})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Level 3 */}
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Level 3 · Delivery Handover (ป้องกันการส่งซ้ำ)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ส่งมอบได้เฉพาะ Order ที่ผ่าน Approved และยังไม่มี Handover ID
                        </div>
                      </div>
                      {!canHandover && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                          <Lock className="w-3.5 h-3.5" />
                          เฉพาะ Delivery / Admin
                        </span>
                      )}
                    </div>

                    {handoverByOrder.has(selectedOrder.id) ? (
                      <div className="text-xs text-slate-700 space-y-1">
                        <div className="font-mono font-semibold text-[#0F5132]">
                          สร้างแล้ว: {handoverByOrder.get(selectedOrder.id)?.id} · Tracking:{' '}
                          {handoverByOrder.get(selectedOrder.id)?.trackingNo}
                        </div>
                        <div>
                          ขนส่ง: {handoverByOrder.get(selectedOrder.id)?.carrier} · สถานะ:{' '}
                          {handoverByOrder.get(selectedOrder.id)?.status}
                        </div>
                      </div>
                    ) : selectedOrder.status === 'READY_FOR_DELIVERY' ||
                      selectedOrder.status === 'APPROVED' ? (
                      canHandover ? (
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={carrierInput}
                            onChange={(e) => setCarrierInput(e.target.value)}
                            placeholder="บริษัทขนส่ง"
                            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md flex-1 min-w-[140px]"
                          />
                          <input
                            type="text"
                            value={trackingInput}
                            onChange={(e) => setTrackingInput(e.target.value)}
                            placeholder="เลขพัสดุ Tracking No."
                            className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md flex-1 min-w-[140px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleCreateHandoverSubmit(selectedOrder.id)}
                            disabled={!trackingInput.trim()}
                            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-[#0F5132] rounded-md hover:bg-[#0B3D26] disabled:opacity-40 whitespace-nowrap"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            สร้างใบส่งมอบ
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          สลับบทบาทเป็น Delivery Owner หรือ Admin ในแถบด้านซ้ายเพื่อทดสอบการส่งมอบ
                        </p>
                      )
                    ) : (
                      <p className="text-xs text-slate-500">
                        รอผ่านการตรวจสอบ Level 1 และอนุมัติ Level 2 ก่อนจึงจะส่งมอบได้
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-10 text-xs text-slate-500">
                เลือกคำสั่งซื้อเพื่อดูรายละเอียด
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Delivery Handover Ledger */
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Handover ID / Order</th>
                <th className="py-3 px-4">ผู้รับ / ที่อยู่</th>
                <th className="py-3 px-4">บริษัทขนส่ง / Tracking</th>
                <th className="py-3 px-4">ผู้ส่งมอบ</th>
                <th className="py-3 px-4">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {handovers.map((ho) => (
                <tr key={ho.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono">
                    <div className="font-semibold text-slate-900">{ho.id}</div>
                    <div className="text-[11px] text-slate-500">{ho.orderId}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{ho.recipientName}</div>
                    <div className="text-[11px] text-slate-500 max-w-xs truncate">
                      {ho.recipientPhone} · {ho.recipientAddress}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-xs text-slate-700">{ho.carrier}</div>
                    <div className="text-[11px] font-mono text-[#0F5132]">{ho.trackingNo}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <div>{ho.handedOverBy}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {formatDateTime(ho.handedOverAt)}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      aria-label={`สถานะการส่งมอบ ${ho.id}`}
                      value={ho.status}
                      disabled={!canHandover}
                      onChange={(e) =>
                        onUpdateHandoverStatus(ho.id, e.target.value as HandoverStatus)
                      }
                      className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-md disabled:opacity-60"
                    >
                      <option value="PENDING_ACCEPT">Pending Accept</option>
                      <option value="ACCEPTED">Accepted</option>
                      <option value="IN_TRANSIT">In Transit</option>
                      <option value="DELIVERED">Delivered</option>
                      <option value="FAILED">Failed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Order Draft Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  สร้างร่างคำสั่งซื้อใหม่ (คำนวณด้วย Business Rule Engine)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ส่งฟรีเมื่อยอดหลังหักส่วนลดตั้งแต่ 2,000 บาท · ส่วนลดสูงสุดไม่เกิน 10%
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  onClearPrefill();
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  เลือกลูกค้า
                </label>
                <select
                  value={customerId}
                  onChange={(e) => handleCustomerPick(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">รายการสินค้า</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftItems((prev) => [
                        ...prev,
                        { productId: products[0]?.id || '', quantity: 1 },
                      ])
                    }
                    className="text-xs font-medium text-[#0F5132] hover:underline"
                  >
                    + เพิ่มรายการ
                  </button>
                </div>
                {draftItems.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={row.productId}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, productId: e.target.value } : item
                          )
                        )
                      }
                      className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({formatThb(p.unitPrice)}, คงเหลือ {p.stock})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, quantity: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-20 h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                    {draftItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    โค้ดโปรโมชัน (ทดสอบ AIR10, FIT5 หรือ FLASH50 หมดอายุ)
                  </label>
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="เช่น AIR10"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md uppercase"
                  />
                  {previewCalc.promoIssue && (
                    <p className="text-[11px] text-red-700 mt-1">{previewCalc.promoIssue}</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    เลขอ้างอิงสลิปชำระเงิน (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={paymentProofRef}
                    onChange={(e) => setPaymentProofRef(e.target.value)}
                    placeholder="เช่น SLIP-KBank-1234"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ชื่อผู้รับสินค้า
                  </label>
                  <input
                    type="text"
                    value={shippingName}
                    onChange={(e) => setShippingName(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    เบอร์โทรศัพท์ผู้รับ
                  </label>
                  <input
                    type="text"
                    value={shippingPhone}
                    onChange={(e) => setShippingPhone(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  ที่อยู่จัดส่ง
                </label>
                <textarea
                  rows={2}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-md resize-none"
                />
              </div>

              {/* Preview calculation */}
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">ยอดรวมสินค้า</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatThb(previewCalc.subtotal)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">ส่วนลด</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    -{formatThb(previewCalc.discountAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">ค่าจัดส่ง</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {previewCalc.shippingFee === 0 ? 'ฟรี' : formatThb(previewCalc.shippingFee)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">ยอดสุทธิ</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#0F5132]">
                    {formatThb(previewCalc.grandTotal)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    onClearPrefill();
                  }}
                  className="h-9 px-3.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSubmitNewOrder}
                  disabled={previewCalc.items.length === 0}
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#0F5132] rounded-md hover:bg-[#0B3D26] disabled:opacity-40"
                >
                  บันทึกร่างคำสั่งซื้อ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
