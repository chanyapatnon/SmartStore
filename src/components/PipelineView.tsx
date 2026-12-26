import { useMemo, useState } from 'react';
import { MessageSquare, Plus, Search } from 'lucide-react';
import {
  CHANNEL_LABEL,
  Customer,
  LEAD_STATUS_META,
  LeadRecord,
  LeadStatus,
} from '../types';
import { formatDateTime, formatThb } from '../utils/pricing';

interface PipelineViewProps {
  leads: LeadRecord[];
  customers: Customer[];
  onUpdateLeadStatus: (leadId: string, status: LeadStatus, lostReason?: string) => void;
  onToggleFollowupDone: (leadId: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onCreateOrderForLead: (lead: LeadRecord) => void;
}

const ORDERED_STATUSES: LeadStatus[] = [
  'NEW_LEAD',
  'RESPONDED',
  'INTERESTED',
  'NEGOTIATING',
  'FOLLOW_UP_DUE',
  'CONVERTED',
  'LOST',
];

export function PipelineView({
  leads,
  customers,
  onUpdateLeadStatus,
  onToggleFollowupDone,
  onOpenConversation,
  onCreateOrderForLead,
}: PipelineViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeadStatus>('ALL');
  const [search, setSearch] = useState('');
  const [lostPromptLeadId, setLostPromptLeadId] = useState<string | null>(null);
  const [lostReasonInput, setLostReasonInput] = useState('');

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: leads.length };
    for (const s of ORDERED_STATUSES) map[s] = 0;
    for (const l of leads) map[l.status] = (map[l.status] || 0) + 1;
    return map;
  }, [leads]);

  const totalPipelineValue = useMemo(() => {
    return leads
      .filter((l) => l.status !== 'LOST')
      .reduce((acc, l) => acc + l.estimatedValue, 0);
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads
      .filter((l) => (statusFilter === 'ALL' ? true : l.status === statusFilter))
      .filter((l) => {
        if (!q) return true;
        const c = customerMap.get(l.customerId);
        return (
          l.id.toLowerCase().includes(q) ||
          (c?.name || '').toLowerCase().includes(q) ||
          (c?.phone || '').includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [leads, statusFilter, search, customerMap]);

  const handleStatusChange = (leadId: string, nextStatus: LeadStatus) => {
    if (nextStatus === 'LOST') {
      setLostPromptLeadId(leadId);
      setLostReasonInput('');
      return;
    }
    onUpdateLeadStatus(leadId, nextStatus);
  };

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-6">
      {/* Header summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Lead ทั้งหมด</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
            {leads.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ถึงกำหนดติดตาม (Follow-up Due)</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-amber-700 mt-1">
            {counts.FOLLOW_UP_DUE}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ปิดการขายสำเร็จ (Converted)</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#0F5132] mt-1">
            {counts.CONVERTED}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">มูลค่าโอกาสขายรวม</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
            {formatThb(totalPipelineValue)}
          </div>
        </div>
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              statusFilter === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ทั้งหมด ({counts.ALL})
          </button>
          {ORDERED_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {LEAD_STATUS_META[st].label.split(' · ')[0]} ({counts[st]})
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อลูกค้า, เบอร์โทร, Lead ID"
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/25 focus:border-[#0F5132]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
              <th className="py-3 px-4">Lead / ลูกค้า</th>
              <th className="py-3 px-4">ช่องทาง</th>
              <th className="py-3 px-4">สถานะ (7 Stages)</th>
              <th className="py-3 px-4 text-right">มูลค่าคาดการณ์</th>
              <th className="py-3 px-4">ติดตามครั้งถัดไป</th>
              <th className="py-3 px-4">อัปเดตล่าสุด</th>
              <th className="py-3 px-4 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[13px]">
            {filteredLeads.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                  ไม่พบรายการ Lead ที่ตรงกับเงื่อนไข
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => {
                const customer = customerMap.get(lead.customerId);
                return (
                  <tr key={lead.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {customer?.name || lead.customerId}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {lead.id} · {customer?.phone || 'ยังไม่ระบุเบอร์'}
                      </div>
                      {lead.lostReason && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          เหตุผลที่ปิด: {lead.lostReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {customer ? CHANNEL_LABEL[customer.channel] : '-'}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`เปลี่ยนสถานะ ${lead.id}`}
                        value={lead.status}
                        onChange={(e) => handleStatusChange(lead.id, e.target.value as LeadStatus)}
                        className={`h-8 px-2 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/25 ${LEAD_STATUS_META[lead.status].color}`}
                      >
                        {ORDERED_STATUSES.map((st) => (
                          <option key={st} value={st} className="text-slate-900">
                            {LEAD_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatThb(lead.estimatedValue)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-mono tabular-nums text-slate-700">
                        {lead.nextFollowupAt || '-'}
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleFollowupDone(lead.id)}
                        className={`text-[11px] mt-0.5 underline-offset-2 hover:underline ${
                          lead.followupCompleted ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {lead.followupCompleted ? 'ติดตามเรียบร้อย' : 'ทำเครื่องหมายติดตามแล้ว'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500">
                      {formatDateTime(lead.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenConversation(lead.conversationId)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          เปิดแชท
                        </button>
                        <button
                          type="button"
                          onClick={() => onCreateOrderForLead(lead)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#0F5132] bg-[#EEF5F1] border border-[#0F5132]/20 rounded-md hover:bg-[#dfeede] whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          สร้าง Order
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Lost reason modal */}
      {lostPromptLeadId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">ระบุเหตุผลที่ปิดโอกาสขาย (Lost Reason)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ใช้สำหรับวิเคราะห์ปัญหาและปรับปรุงการขายในรายงาน KPI
              </p>
            </div>
            <input
              type="text"
              value={lostReasonInput}
              onChange={(e) => setLostReasonInput(e.target.value)}
              placeholder="เช่น ราคาสูงกว่าคู่แข่ง, ต้องการสินค้าที่หมดสต็อก, ไม่ตอบกลับ"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLostPromptLeadId(null)}
                className="h-8 px-3 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateLeadStatus(
                    lostPromptLeadId,
                    'LOST',
                    lostReasonInput.trim() || 'ไม่ระบุเหตุผล'
                  );
                  setLostPromptLeadId(null);
                }}
                className="h-8 px-3 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
              >
                บันทึกสถานะ Lost
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
