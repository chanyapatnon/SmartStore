import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Inbox,
  Kanban,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ActiveTab, ROLE_LABELS, UserRole } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  currentRole: UserRole;
  onChangeRole: (role: UserRole) => void;
  counts: {
    reviewCount: number;
    followupCount: number;
    pendingApprovalCount: number;
  };
  onResetDemo: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  sublabel: string;
  icon: typeof Inbox;
}> = [
  { id: 'inbox', label: 'Inbox & AI', sublabel: 'แชทและผู้ช่วยร่างคำตอบ', icon: Inbox },
  { id: 'pipeline', label: 'Sales Pipeline', sublabel: 'ติดตาม Lead 7 สถานะ', icon: Kanban },
  { id: 'orders', label: 'Orders & Gate', sublabel: 'อนุมัติและส่งมอบจัดส่ง', icon: ClipboardCheck },
  { id: 'knowledge', label: 'Knowledge Base', sublabel: 'SKU ราคา โปรฯ และ FAQ', icon: BookOpen },
  { id: 'dashboard', label: 'Dashboard & KPI', sublabel: 'วัดผลและส่งออก Sheets', icon: BarChart3 },
  { id: 'audit', label: 'Audit & Webhook', sublabel: 'ประวัติแก้ไขและกันซ้ำ', icon: ShieldCheck },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  currentRole,
  onChangeRole,
  counts,
  onResetDemo,
}: SidebarProps) {
  const getCount = (id: ActiveTab): number => {
    if (id === 'inbox') return counts.reviewCount;
    if (id === 'pipeline') return counts.followupCount;
    if (id === 'orders') return counts.pendingApprovalCount;
    return 0;
  };

  return (
    <aside className="w-full lg:w-[248px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col lg:min-h-screen">
      <div className="px-5 py-5 border-b border-slate-200">
        <div className="text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
          SMART STORE AI
        </div>
        <div className="text-xs text-slate-500 mt-0.5">หน้าร้านอัจฉริยะและบริหารการขาย</div>
      </div>

      <nav className="flex lg:flex-col overflow-x-auto lg:overflow-x-visible px-3 py-3 gap-1 flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count = getCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors whitespace-nowrap shrink-0 lg:w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]/30 ${
                active
                  ? 'bg-[#EEF5F1] text-[#0F5132]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold leading-tight">{item.label}</span>
                  <span className="hidden lg:block text-[11px] font-normal text-slate-500 mt-0.5 truncate">
                    {item.sublabel}
                  </span>
                </span>
              </span>
              {count > 0 && (
                <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-700 shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 lg:p-4 border-t border-slate-200 flex lg:flex-col items-center lg:items-stretch gap-2.5 lg:gap-3 bg-slate-50/70">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="role-switcher"
            className="hidden lg:block text-[11px] font-semibold text-slate-500 mb-1.5"
          >
            จำลองบทบาทผู้ใช้ (RBAC UAT)
          </label>
          <select
            id="role-switcher"
            aria-label="จำลองบทบาทผู้ใช้ (RBAC UAT)"
            value={currentRole}
            onChange={(e) => onChangeRole(e.target.value as UserRole)}
            className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
          >
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role].name}
              </option>
            ))}
          </select>
          <p className="hidden lg:block text-[11px] text-slate-500 mt-1.5 leading-relaxed">
            {ROLE_LABELS[currentRole].desc}
          </p>
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          className="lg:w-full shrink-0 flex items-center justify-center gap-1.5 h-9 lg:h-8 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">รีเซ็ตข้อมูลจำลอง</span>
        </button>
      </div>
    </aside>
  );
}
