import { Download } from 'lucide-react';
import { StoreState } from '../types';
import { formatThb } from '../utils/pricing';
import { downloadCsv } from '../utils/storage';

interface DashboardViewProps {
  state: StoreState;
}

export function DashboardView({ state }: DashboardViewProps) {
  const { conversations, messages, leads, orders, handovers, approvals, auditLogs, webhookLogs } =
    state;

  const totalConversations = conversations.length || 1;
  const respondedConversations = conversations.filter((c) =>
    messages.some((m) => m.conversationId === c.id && m.direction === 'OUTBOUND')
  ).length;
  const responseCoverage = Math.round((respondedConversations / totalConversations) * 100);

  const responseSamples = conversations
    .map((c) => c.firstResponseSeconds)
    .filter((s): s is number => typeof s === 'number');
  const avgResponseSec =
    responseSamples.length > 0
      ? Math.round(responseSamples.reduce((a, b) => a + b, 0) / responseSamples.length)
      : 0;

  const convertedLeads = leads.filter((l) => l.status === 'CONVERTED').length;
  const conversionRate = leads.length > 0 ? Math.round((convertedLeads / leads.length) * 100) : 0;

  const todayIso = new Date().toISOString().slice(0, 10);
  const dueLeads = leads.filter(
    (l) =>
      l.status === 'FOLLOW_UP_DUE' ||
      l.followupCompleted ||
      Boolean(l.nextFollowupAt && l.nextFollowupAt <= todayIso)
  );
  const completedFollowups = dueLeads.filter((l) => l.followupCompleted).length;
  const followupRate =
    dueLeads.length > 0 ? Math.round((completedFollowups / dueLeads.length) * 100) : 100;

  const outboundMsgs = messages.filter((m) => m.direction === 'OUTBOUND');
  const aiAssistedOutbound = outboundMsgs.filter((m) => m.usedAiDraft).length;
  const aiAcceptanceRate =
    outboundMsgs.length > 0 ? Math.round((aiAssistedOutbound / outboundMsgs.length) * 100) : 0;

  const validatedOrders = orders.filter((o) => o.systemValidation?.valid).length;
  const orderAccuracy =
    orders.length > 0 ? Math.round((validatedOrders / orders.length) * 100) : 100;

  const confirmedStatuses = new Set(['APPROVED', 'READY_FOR_DELIVERY', 'HANDED_OVER', 'DELIVERED']);
  const totalRevenue = orders
    .filter((o) => confirmedStatuses.has(o.status))
    .reduce((sum, o) => sum + o.grandTotal, 0);
  const pendingOrderValue = orders
    .filter((o) => o.status === 'PENDING_APPROVAL' || o.status === 'DRAFT' || o.status === 'PENDING_VALIDATION')
    .reduce((sum, o) => sum + o.grandTotal, 0);

  const seenOrderKeys = new Set<string>();
  let duplicateOrderCount = 0;
  for (const o of orders) {
    const itemSig = [...o.items]
      .map((i) => `${i.sku}:${i.quantity}`)
      .sort()
      .join('|');
    const key = `${o.customerId}|${itemSig}|${o.grandTotal}|${o.createdAt.slice(0, 10)}`;
    if (seenOrderKeys.has(key)) duplicateOrderCount += 1;
    else seenOrderKeys.add(key);
  }
  const duplicateOrderRate =
    orders.length > 0 ? Math.round((duplicateOrderCount / orders.length) * 100) : 0;

  const blockedDuplicates = webhookLogs.filter((w) => w.status === 'DUPLICATE_BLOCKED').length;
  const successfulHandovers = handovers.filter((h) => h.status !== 'FAILED').length;
  const handoverAccuracy =
    handovers.length > 0 ? Math.round((successfulHandovers / handovers.length) * 100) : 100;

  const kpiRows = [
    {
      name: 'First Response Time (เฉลี่ย)',
      value: `${avgResponseSec} วินาที`,
      target: 'ลด 30–50% จาก Baseline',
      pct: Math.min(100, Math.max(10, 100 - avgResponseSec / 3)),
      status: avgResponseSec <= 90 ? 'ตามเป้า' : 'ควรปรับปรุง',
    },
    {
      name: 'Response Coverage',
      value: `${responseCoverage}%`,
      target: '≥ 95%',
      pct: responseCoverage,
      status: responseCoverage >= 95 ? 'ตามเป้า' : 'ต้องติดตาม',
    },
    {
      name: 'Lead-to-Order Conversion',
      value: `${conversionRate}%`,
      target: '+10–20% จาก Baseline',
      pct: conversionRate,
      status: conversionRate >= 20 ? 'ตามเป้า' : 'กำลังเก็บข้อมูล',
    },
    {
      name: 'Follow-up Completion',
      value: `${followupRate}%`,
      target: '≥ 90%',
      pct: followupRate,
      status: followupRate >= 90 ? 'ตามเป้า' : 'ต้องติดตาม',
    },
    {
      name: 'AI Suggested Reply Acceptance',
      value: `${aiAcceptanceRate}%`,
      target: 'ใช้วัดประโยชน์ ไม่ใช้แทนความถูกต้อง',
      pct: aiAcceptanceRate,
      status: 'เก็บแนวโน้ม',
    },
    {
      name: 'Order Validation Accuracy',
      value: `${orderAccuracy}%`,
      target: '≥ 99%',
      pct: orderAccuracy,
      status: orderAccuracy >= 99 ? 'ตามเป้า' : 'รอตรวจ L1',
    },
    {
      name: 'Duplicate Order / Webhook Blocked',
      value: `${duplicateOrderRate}% ซ้ำ (กัน Webhook ได้ ${blockedDuplicates} เหตุการณ์)`,
      target: '0% Duplicate Rate',
      pct: Math.max(0, 100 - duplicateOrderRate),
      status: duplicateOrderRate === 0 ? 'ตามเป้า' : 'พบออเดอร์ซ้ำ',
    },
    {
      name: 'Delivery Handover Accuracy',
      value: `${handoverAccuracy}%`,
      target: '≥ 99%',
      pct: handoverAccuracy,
      status: handoverAccuracy >= 99 ? 'ตามเป้า' : 'ต้องติดตาม',
    },
  ];

  const exportSheets = [
    {
      label: 'Customers',
      action: () =>
        downloadCsv(
          'Customers.csv',
          ['Customer_ID', 'Channel', 'Channel_User_ID', 'Name', 'Phone', 'Consent_Status', 'Updated_At'],
          state.customers.map((c) => [
            c.id,
            c.channel,
            c.channelUserId,
            c.name,
            c.phone,
            c.consentStatus,
            c.updatedAt,
          ])
        ),
    },
    {
      label: 'Sales_Pipeline',
      action: () =>
        downloadCsv(
          'Sales_Pipeline.csv',
          ['Lead_ID', 'Customer_ID', 'Status', 'Owner_ID', 'Next_Followup_At', 'Estimated_Value', 'Lost_Reason'],
          leads.map((l) => [
            l.id,
            l.customerId,
            l.status,
            l.ownerId,
            l.nextFollowupAt || '',
            l.estimatedValue,
            l.lostReason || '',
          ])
        ),
    },
    {
      label: 'Orders',
      action: () =>
        downloadCsv(
          'Orders.csv',
          ['Order_ID', 'Customer_ID', 'Promo_Code', 'Subtotal', 'Discount', 'Shipping', 'Grand_Total', 'Payment_Status', 'Order_Status', 'Created_At'],
          orders.map((o) => [
            o.id,
            o.customerId,
            o.promoCode,
            o.subtotal,
            o.discountAmount,
            o.shippingFee,
            o.grandTotal,
            o.paymentStatus,
            o.status,
            o.createdAt,
          ])
        ),
    },
    {
      label: 'Approvals',
      action: () =>
        downloadCsv(
          'Approvals.csv',
          ['Approval_ID', 'Order_ID', 'Reviewer', 'Role', 'Decision', 'Reason', 'Timestamp'],
          approvals.map((a) => [
            a.id,
            a.orderId,
            a.reviewerName,
            a.reviewerRole,
            a.decision,
            a.reason,
            a.timestamp,
          ])
        ),
    },
    {
      label: 'Delivery_Handover',
      action: () =>
        downloadCsv(
          'Delivery_Handover.csv',
          ['Handover_ID', 'Order_ID', 'Carrier', 'Tracking_No', 'Recipient', 'Status', 'Handed_Over_At'],
          handovers.map((h) => [
            h.id,
            h.orderId,
            h.carrier,
            h.trackingNo,
            h.recipientName,
            h.status,
            h.handedOverAt,
          ])
        ),
    },
    {
      label: 'Audit_Log',
      action: () =>
        downloadCsv(
          'Audit_Log.csv',
          ['Audit_ID', 'Actor', 'Role', 'Action', 'Entity_Type', 'Entity_ID', 'Old_Value', 'New_Value', 'Reason', 'Timestamp'],
          auditLogs.map((a) => [
            a.id,
            a.actor,
            a.role,
            a.action,
            a.entityType,
            a.entityId,
            a.oldValue,
            a.newValue,
            a.reason || '',
            a.timestamp,
          ])
        ),
    },
  ];

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-6">
      {/* Executive summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ยอดขายที่อนุมัติแล้ว</div>
          <div className="text-2xl font-mono tabular-nums font-bold text-[#0F5132] mt-1">
            {formatThb(totalRevenue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            รอตรวจ/อนุมัติ {formatThb(pendingOrderValue)} ({orders.length} คำสั่งซื้อ)
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Response Coverage</div>
          <div className="text-2xl font-mono tabular-nums font-bold text-slate-900 mt-1">
            {responseCoverage}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">เป้าหมายทดลอง ≥ 95%</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">First Response Time</div>
          <div className="text-2xl font-mono tabular-nums font-bold text-slate-900 mt-1">
            {avgResponseSec}s
          </div>
          <div className="text-[11px] text-slate-400 mt-1">เฉลี่ยทุกช่องทาง</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ป้องกันข้อความ/Order ซ้ำ</div>
          <div className="text-2xl font-mono tabular-nums font-bold text-slate-900 mt-1">
            {blockedDuplicates}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">เหตุการณ์ที่ Idempotency บล็อก</div>
        </div>
      </div>

      {/* KPI Scorecard matching PDF pages 8–9 */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">
            ตารางวัดผล KPI เปรียบเทียบเกณฑ์ Pilot
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            คำนวณสดจากข้อมูลในแพลตฟอร์มตามนิยามในรายงานประเมินโครงการ (หัวข้อที่ 9)
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-5">ตัวชี้วัด (KPI)</th>
                <th className="py-3 px-4">ค่าปัจจุบัน</th>
                <th className="py-3 px-4">ความคืบหน้า</th>
                <th className="py-3 px-4">เป้าหมายทดลอง</th>
                <th className="py-3 px-5 text-right">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {kpiRows.map((row) => (
                <tr key={row.name}>
                  <td className="py-3 px-5 font-medium text-slate-900">{row.name}</td>
                  <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900">
                    {row.value}
                  </td>
                  <td className="py-3 px-4 w-44">
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F5132] rounded-full"
                        style={{ width: `${Math.max(4, Math.min(100, row.pct))}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{row.target}</td>
                  <td className="py-3 px-5 text-right text-xs font-medium text-slate-700">
                    {row.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Sheets One-Way CSV Export */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            ส่งออกรายงานไป Google Sheets (One-way CSV Export)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            รองรับภาษาไทย (UTF-8 BOM) นำเข้าแต่ละ Worksheet ของ Google Sheets ได้ทันทีโดยไม่กระทบฐานข้อมูลหลัก
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {exportSheets.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {item.label}.csv
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
