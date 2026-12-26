import { useState } from 'react';
import { AuditLogEntry, CHANNEL_LABEL, WebhookEventLog } from '../types';
import { formatDateTime } from '../utils/pricing';

interface AuditViewProps {
  auditLogs: AuditLogEntry[];
  webhookLogs: WebhookEventLog[];
}

export function AuditView({ auditLogs, webhookLogs }: AuditViewProps) {
  const [subTab, setSubTab] = useState<'AUDIT' | 'WEBHOOK'>('AUDIT');
  const [entityFilter, setEntityFilter] = useState<string>('ALL');

  const filteredAudit = [...auditLogs]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .filter((entry) => (entityFilter === 'ALL' ? true : entry.entityType === entityFilter));

  const sortedWebhooks = [...webhookLogs].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('AUDIT')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'AUDIT' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Audit Trail ({auditLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('WEBHOOK')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'WEBHOOK' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Webhook Events & Idempotency ({webhookLogs.length})
          </button>
        </div>

        {subTab === 'AUDIT' && (
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">ทุก Entity</option>
            <option value="ORDER">ORDER</option>
            <option value="APPROVAL">APPROVAL</option>
            <option value="HANDOVER">HANDOVER</option>
            <option value="LEAD">LEAD</option>
            <option value="AI_ANALYSIS">AI_ANALYSIS</option>
            <option value="PRODUCT">PRODUCT</option>
            <option value="FAQ">FAQ</option>
            <option value="WEBHOOK">WEBHOOK</option>
          </select>
        )}
      </div>

      {subTab === 'AUDIT' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[840px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">เวลา</th>
                <th className="py-3 px-4">ผู้กระทำ / บทบาท</th>
                <th className="py-3 px-4">Action / Entity</th>
                <th className="py-3 px-4">ค่าเดิม → ค่าใหม่</th>
                <th className="py-3 px-4">เหตุผล</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredAudit.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(entry.timestamp)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{entry.actor}</div>
                    <div className="text-[11px] font-mono text-slate-500">{entry.role}</div>
                  </td>
                  <td className="py-3 px-4 font-mono">
                    <div className="font-semibold text-[#0F5132]">{entry.action}</div>
                    <div className="text-[11px] text-slate-500">
                      {entry.entityType} · {entry.entityId}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700 max-w-xs">
                    <span className="text-slate-400">{entry.oldValue}</span> →{' '}
                    <span className="font-medium text-slate-900">{entry.newValue}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600 max-w-xs">{entry.reason || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">เวลา</th>
                <th className="py-3 px-4">Event / Message ID</th>
                <th className="py-3 px-4">ช่องทาง / ลูกค้า</th>
                <th className="py-3 px-4">ข้อความย่อ</th>
                <th className="py-3 px-4">ผลการประมวลผล</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sortedWebhooks.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(ev.receivedAt)}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    <div className="font-semibold text-slate-900">{ev.messageId}</div>
                    <div className="text-[11px] text-slate-500">{ev.eventId}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{ev.customerName}</div>
                    <div className="text-[11px] text-slate-500">{CHANNEL_LABEL[ev.channel]}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{ev.preview}</td>
                  <td className="py-3 px-4">
                    <div
                      className={`font-mono font-semibold ${
                        ev.status === 'ACCEPTED'
                          ? 'text-emerald-700'
                          : ev.status === 'DUPLICATE_BLOCKED'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {ev.status}
                    </div>
                    <div className="text-[11px] text-slate-500">{ev.detail}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
