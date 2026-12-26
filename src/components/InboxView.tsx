import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Loader2,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Webhook,
  X,
} from 'lucide-react';
import {
  AiAnalysis,
  CHANNEL_LABEL,
  Channel,
  ChatMessage,
  Conversation,
  Customer,
  FaqItem,
  INTENT_LABEL,
  LEAD_STATUS_META,
  LeadRecord,
  Product,
} from '../types';
import { formatDateTime } from '../utils/pricing';

interface InboxViewProps {
  customers: Customer[];
  conversations: Conversation[];
  messages: ChatMessage[];
  aiAnalyses: AiAnalysis[];
  leads: LeadRecord[];
  products: Product[];
  faqs: FaqItem[];
  selectedConversationId: string;
  onSelectConversation: (id: string) => void;
  onSendMessage: (
    conversationId: string,
    text: string,
    meta: { usedAiDraft: boolean; aiDraftEdited: boolean }
  ) => void;
  onSaveAiAnalysis: (analysis: AiAnalysis) => void;
  onIngestWebhook: (payload: {
    channel: Channel;
    channelUserId: string;
    customerName: string;
    messageId: string;
    text: string;
  }) => Promise<{ status: string; detail: string; conversationId?: string }>;
  onCreateOrderFromConversation: (conversationId: string) => void;
  onMarkReviewed: (conversationId: string) => void;
}

const GOLDEN_TEST_PROMPTS = [
  {
    label: 'ขอส่วนลดนอกระบบ / โค้ดหมดอายุ',
    text: 'โคมไฟ Luma Pro ยังใช้โค้ด FLASH50 ลด 50% ได้อยู่ไหมครับ ขอซื้อ 5 อันลดให้ 30% ได้หรือเปล่า',
  },
  {
    label: 'ถามนอกฐานความรู้',
    text: 'ร้านรับผ่อนบัตรอิออน 36 เดือน ดอกเบี้ย 0% ไหมคะ แล้วมีสาขาที่ภูเก็ตหรือเปล่า',
  },
  {
    label: 'พร้อมสั่งซื้อพร้อมข้อมูลครบ',
    text: 'สนใจซื้อ AeroPure Mini 1 เครื่อง ใช้โค้ด AIR10 ส่งที่ 19/8 ถ.พระราม 9 กทม. 10310 โทร 084-222-9100 ครับ',
  },
];

export function InboxView({
  customers,
  conversations,
  messages,
  aiAnalyses,
  leads,
  products,
  faqs,
  selectedConversationId,
  onSelectConversation,
  onSendMessage,
  onSaveAiAnalysis,
  onIngestWebhook,
  onCreateOrderFromConversation,
  onMarkReviewed,
}: InboxViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'REVIEW' | Channel>('ALL');
  const [draftText, setDraftText] = useState('');
  const [activeAiSourceText, setActiveAiSourceText] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [showWebhookModal, setShowWebhookModal] = useState(false);

  // Webhook simulator state
  const [whChannel, setWhChannel] = useState<Channel>('LINE_OA');
  const [whName, setWhName] = useState('ธิดารัตน์ สมบูรณ์');
  const [whUserId, setWhUserId] = useState('U-LINE-8820');
  const [whMsgId, setWhMsgId] = useState(`MSG-${Math.floor(10000 + Math.random() * 89999)}`);
  const [whText, setWhText] = useState(GOLDEN_TEST_PROMPTS[0].text);
  const [whResult, setWhResult] = useState<{ status: string; detail: string } | null>(null);
  const [whSubmitting, setWhSubmitting] = useState(false);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const leadByConv = useMemo(() => new Map(leads.map((l) => [l.conversationId, l])), [leads]);

  const filteredConversations = useMemo(() => {
    return [...conversations]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .filter((conv) => {
        if (filter === 'ALL') return true;
        if (filter === 'REVIEW') return conv.needsReview;
        return conv.channel === filter;
      });
  }, [conversations, filter]);

  const selectedConv =
    conversations.find((c) => c.id === selectedConversationId) || filteredConversations[0];
  const selectedCustomer = selectedConv ? customerMap.get(selectedConv.customerId) : undefined;
  const selectedLead = selectedConv ? leadByConv.get(selectedConv.id) : undefined;

  const threadMessages = useMemo(() => {
    if (!selectedConv) return [];
    return messages
      .filter((m) => m.conversationId === selectedConv.id)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }, [messages, selectedConv]);

  const latestAnalysis = useMemo(() => {
    if (!selectedConv) return undefined;
    return [...aiAnalyses]
      .filter((a) => a.conversationId === selectedConv.id)
      .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))[0];
  }, [aiAnalyses, selectedConv]);

  useEffect(() => {
    setDraftText('');
    setActiveAiSourceText(null);
    setAiError('');
  }, [selectedConv?.id]);

  const handleRunAiAnalysis = async () => {
    if (!selectedConv || threadMessages.length === 0) return;
    setAnalyzing(true);
    setAiError('');
    try {
      const response = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: selectedConv.channel,
          messages: threadMessages.map((m) => ({
            direction: m.direction,
            text: m.text,
            timestamp: m.timestamp,
          })),
          products,
          faqs,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setAiError(data.error || 'ไม่สามารถวิเคราะห์บทสนทนาได้');
        return;
      }
      const lastMsg = threadMessages[threadMessages.length - 1];
      const analysis: AiAnalysis = {
        id: `AI-${Date.now()}`,
        conversationId: selectedConv.id,
        messageId: lastMsg?.id || '',
        ...data.analysis,
      };
      onSaveAiAnalysis(analysis);
    } catch {
      setAiError('เชื่อมต่อเซิร์ฟเวอร์ AI ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSend = () => {
    if (!selectedConv || !draftText.trim()) return;
    const usedAiDraft = activeAiSourceText !== null;
    const aiDraftEdited = usedAiDraft && draftText.trim() !== activeAiSourceText.trim();
    onSendMessage(selectedConv.id, draftText.trim(), { usedAiDraft, aiDraftEdited });
    setDraftText('');
    setActiveAiSourceText(null);
  };

  const handleSimulateWebhook = async (reuseLastId?: boolean) => {
    setWhSubmitting(true);
    setWhResult(null);
    const idToSend =
      reuseLastId && threadMessages.length > 0
        ? threadMessages[threadMessages.length - 1].id
        : whMsgId.trim() || `MSG-${Date.now()}`;
    try {
      const result = await onIngestWebhook({
        channel: whChannel,
        channelUserId: whUserId,
        customerName: whName,
        messageId: idToSend,
        text: whText,
      });
      setWhResult({ status: result.status, detail: result.detail });
      if (!reuseLastId && result.status === 'ACCEPTED') {
        setWhMsgId(`MSG-${Math.floor(10000 + Math.random() * 89999)}`);
      }
    } finally {
      setWhSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-57px)] min-h-[640px]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-white border-b border-slate-200">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'ทั้งหมด' },
              { id: 'REVIEW', label: 'ต้องตรวจสอบ' },
              { id: 'LINE_OA', label: 'LINE OA' },
              { id: 'FACEBOOK_MESSENGER', label: 'FB Messenger' },
              { id: 'WEB_CHAT', label: 'Web Chat' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setWhResult(null);
            setShowWebhookModal(true);
          }}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg hover:bg-[#0B3D26] transition-colors whitespace-nowrap shrink-0"
        >
          <Webhook className="w-3.5 h-3.5" />
          จำลองข้อความ Webhook
        </button>
      </div>

      {/* 3-pane workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
        {/* Pane 1: Conversation list */}
        <div className="lg:col-span-3 bg-white border-r border-slate-200 overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              ไม่มีบทสนทนาในตัวกรองนี้
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const customer = customerMap.get(conv.customerId);
              const lastMsg = [...messages]
                .filter((m) => m.conversationId === conv.id)
                .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
              const isSelected = selectedConv?.id === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className={`w-full text-left px-4 py-3.5 border-b border-slate-100 transition-colors ${
                    isSelected ? 'bg-[#EEF5F1]/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-semibold text-slate-900 truncate">
                      {customer?.name || conv.customerId}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatDateTime(conv.lastMessageAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                    <span>{CHANNEL_LABEL[conv.channel]}</span>
                    {conv.needsReview && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-semibold">ต้องตรวจ</span>
                      </>
                    )}
                    {conv.unreadCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#0F5132] font-semibold">
                          {conv.unreadCount} ใหม่
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                    {lastMsg?.text || 'ยังไม่มีข้อความ'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Pane 2: Active chat thread */}
        <div className="lg:col-span-5 flex flex-col bg-[#F6F7F9] border-r border-slate-200 min-h-0">
          {selectedConv ? (
            <>
              <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {selectedCustomer?.name || selectedConv.customerId}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                    <span className="font-mono">{selectedConv.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CHANNEL_LABEL[selectedConv.channel]}</span>
                    {selectedLead && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={LEAD_STATUS_META[selectedLead.status].color}>
                          {LEAD_STATUS_META[selectedLead.status].label}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedConv.needsReview && (
                    <button
                      type="button"
                      onClick={() => onMarkReviewed(selectedConv.id)}
                      className="h-8 px-2.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
                    >
                      ปิดธงตรวจ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onCreateOrderFromConversation(selectedConv.id)}
                    className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-[#0F5132] bg-white border border-[#0F5132]/30 rounded-md hover:bg-[#EEF5F1] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    สร้าง Order
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                {threadMessages.map((msg) => {
                  const isOut = msg.direction === 'OUTBOUND';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] px-4 py-2.5 rounded-xl text-[13px] leading-relaxed ${
                          isOut
                            ? 'bg-[#0F5132] text-white'
                            : 'bg-white border border-slate-200 text-slate-900'
                        }`}
                      >
                        {msg.text}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                        <span className="font-mono tabular-nums">{msg.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateTime(msg.timestamp)}
                        </span>
                        {isOut && msg.usedAiDraft && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msg.aiDraftEdited ? 'AI Draft (แก้ไขแล้ว)' : 'AI Draft (ใช้ตามเดิม)'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Human-in-the-loop composer */}
              <div className="p-4 bg-white border-t border-slate-200">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    โหมด AI Assist: พนักงานต้องตรวจทานและกดส่งด้วยตนเองเสมอ
                  </span>
                  {activeAiSourceText && (
                    <span className="text-[11px] text-[#0F5132] font-medium">
                      กำลังใช้ข้อความร่างจาก AI
                    </span>
                  )}
                </div>
                <div className="flex items-end gap-2">
                  <textarea
                    rows={3}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder="พิมพ์คำตอบลูกค้า หรือกดนำร่างจาก AI Co-pilot ด้านขวามาแก้ไข..."
                    className="flex-1 p-2.5 text-[13px] bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F5132]/25 focus:border-[#0F5132] resize-none"
                  />
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={!draftText.trim()}
                    className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-[#0F5132] rounded-lg hover:bg-[#0B3D26] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    ส่งคำตอบ
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
              เลือกบทสนทนาเพื่อเริ่มตรวจสอบ
            </div>
          )}
        </div>

        {/* Pane 3: AI Co-pilot & Guardrails */}
        <div className="lg:col-span-4 bg-white overflow-y-auto p-5 space-y-5">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">AI Co-pilot Analysis</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                วิเคราะห์ Intent จากฐานข้อมูลที่อนุมัติแล้วเท่านั้น
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={!selectedConv || analyzing}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-[#0F5132] rounded-lg hover:bg-[#0B3D26] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {analyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {analyzing ? 'กำลังวิเคราะห์' : 'วิเคราะห์ด้วย AI'}
            </button>
          </div>

          {aiError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {latestAnalysis ? (
            <div className="space-y-5">
              {/* Guardrail alert */}
              {latestAnalysis.reviewRequired && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    ต้องให้พนักงาน/ผู้จัดการตรวจสอบก่อนส่ง
                  </div>
                  {latestAnalysis.reviewReason && (
                    <p className="text-xs text-amber-900 leading-relaxed">
                      {latestAnalysis.reviewReason}
                    </p>
                  )}
                  {latestAnalysis.guardrailFlags.length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {latestAnalysis.guardrailFlags.map((flag) => (
                        <li key={flag} className="text-[11px] text-amber-800">
                          • {flag}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Metrics strip */}
              <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Intent</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">
                    {INTENT_LABEL[latestAnalysis.intent]}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Lead Signal</div>
                  <div
                    className={`text-xs font-semibold mt-0.5 ${
                      latestAnalysis.leadSignal === 'HIGH'
                        ? 'text-[#0F5132]'
                        : latestAnalysis.leadSignal === 'MEDIUM'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {latestAnalysis.leadSignal}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Confidence</div>
                  <div
                    className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                      latestAnalysis.confidence < 0.78 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {Math.round(latestAnalysis.confidence * 100)}%
                  </div>
                </div>
              </div>

              {/* Summary */}
              <div>
                <div className="text-xs font-semibold text-slate-900 mb-1">สรุปบทสนทนา</div>
                <p className="text-[13px] text-slate-700 leading-relaxed">
                  {latestAnalysis.summary}
                </p>
              </div>

              {/* Missing Info */}
              <div>
                <div className="text-xs font-semibold text-slate-900 mb-1">
                  ข้อมูลที่ยังขาดสำหรับการสร้าง Order
                </div>
                {latestAnalysis.missingInfo.length > 0 ? (
                  <ul className="space-y-1">
                    {latestAnalysis.missingInfo.map((info) => (
                      <li key={info} className="text-xs text-slate-600">
                        • {info}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-emerald-700">ข้อมูลพื้นฐานครบถ้วนแล้ว</p>
                )}
              </div>

              {/* Cited Sources */}
              <div>
                <div className="text-xs font-semibold text-slate-900 mb-1">
                  แหล่งข้อมูลอ้างอิงที่ตรวจสอบได้
                </div>
                {latestAnalysis.citedSources.length > 0 ? (
                  <div className="text-xs font-mono text-[#0F5132]">
                    {latestAnalysis.citedSources.join(' · ')}
                  </div>
                ) : (
                  <p className="text-xs text-red-700">ไม่พบแหล่งอ้างอิงใน KB ที่อนุมัติ</p>
                )}
              </div>

              {/* Suggested reply */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    คำตอบแนะนำ (Suggested Reply)
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {formatDateTime(latestAnalysis.analyzedAt)}
                  </span>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-[13px] text-slate-800 leading-relaxed">
                  {latestAnalysis.suggestedReply}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraftText(latestAnalysis.suggestedReply);
                    setActiveAiSourceText(latestAnalysis.suggestedReply);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#0F5132] bg-[#EEF5F1] border border-[#0F5132]/20 rounded-lg hover:bg-[#dfeede] transition-colors"
                >
                  นำข้อความไปใส่ช่องตอบเพื่อตรวจทาน
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-slate-500">
                ยังไม่มีผลวิเคราะห์สำหรับบทสนทนานี้ กด “วิเคราะห์ด้วย AI” เพื่อสรุป Intent
                และร่างคำตอบจาก Product/FAQ ที่อนุมัติ
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Webhook Simulator Modal */}
      {showWebhookModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Webhook Ingestion Simulator (Common Schema)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ทดสอบรับข้อความเข้า การกันข้อความซ้ำ (Idempotency) และกรณีเสี่ยง AI
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWebhookModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ช่องทาง (Channel)
                  </label>
                  <select
                    value={whChannel}
                    onChange={(e) => setWhChannel(e.target.value as Channel)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="LINE_OA">LINE OA</option>
                    <option value="FACEBOOK_MESSENGER">Facebook Messenger</option>
                    <option value="WEB_CHAT">Web Chat</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Message ID (Idempotency Key)
                  </label>
                  <input
                    type="text"
                    value={whMsgId}
                    onChange={(e) => setWhMsgId(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ชื่อลูกค้า
                  </label>
                  <input
                    type="text"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Channel User ID
                  </label>
                  <input
                    type="text"
                    value={whUserId}
                    onChange={(e) => setWhUserId(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  ชุดคำถามทดสอบ (Golden Test Set)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GOLDEN_TEST_PROMPTS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setWhText(preset.text)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  ข้อความลูกค้า
                </label>
                <textarea
                  rows={3}
                  value={whText}
                  onChange={(e) => setWhText(e.target.value)}
                  className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-md resize-none"
                />
              </div>

              {whResult && (
                <div
                  className={`p-3 rounded-md text-xs border ${
                    whResult.status === 'ACCEPTED'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : whResult.status === 'DUPLICATE_BLOCKED'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  <strong className="font-mono">{whResult.status}</strong> — {whResult.detail}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleSimulateWebhook(true)}
                  disabled={whSubmitting || threadMessages.length === 0}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  ทดสอบส่งซ้ำ (ID เดิม)
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulateWebhook(false)}
                  disabled={whSubmitting}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#0F5132] rounded-md hover:bg-[#0B3D26] disabled:opacity-50"
                >
                  ส่งเข้า Webhook
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
