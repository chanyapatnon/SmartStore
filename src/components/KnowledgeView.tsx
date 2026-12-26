import { useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { FaqItem, Product, UserRole } from '../types';
import { formatThb } from '../utils/pricing';
import { ProductImage } from './ProductImage';

interface KnowledgeViewProps {
  products: Product[];
  faqs: FaqItem[];
  currentRole: UserRole;
  onToggleProductActive: (productId: string) => void;
  onAddFaq: (faq: Omit<FaqItem, 'id' | 'updatedAt' | 'approvedBy'>) => void;
  onToggleFaqActive: (faqId: string) => void;
}

export function KnowledgeView({
  products,
  faqs,
  currentRole,
  onToggleProductActive,
  onAddFaq,
  onToggleFaqActive,
}: KnowledgeViewProps) {
  const [showAddFaq, setShowAddFaq] = useState(false);
  const [faqCategory, setFaqCategory] = useState('สินค้าและสต็อก');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');

  const canEditKb = currentRole === 'ADMIN' || currentRole === 'APPROVER';
  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSaveFaq = () => {
    if (!faqQuestion.trim() || !faqAnswer.trim()) return;
    onAddFaq({
      category: faqCategory.trim() || 'ทั่วไป',
      question: faqQuestion.trim(),
      answer: faqAnswer.trim(),
      active: true,
    });
    setFaqQuestion('');
    setFaqAnswer('');
    setShowAddFaq(false);
  };

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-8">
      {/* Header notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Product Master & Approved Knowledge Base
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            AI Co-pilot และ Rule Engine จะอ้างอิงเฉพาะ SKU, ราคา, วันหมดอายุโปรโมชัน และ FAQ
            ที่เปิดใช้งานในหน้านี้เท่านั้น
          </p>
        </div>
        {!canEditKb && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <Lock className="w-3.5 h-3.5" />
            โหมดอ่านอย่างเดียว (สลับเป็น Admin / Approver เพื่อแก้ไข)
          </span>
        )}
      </div>

      {/* Product SKU Grid */}
      <section className="space-y-4">
        <div className="text-xs font-bold text-slate-700">
          รายการสินค้าและโปรโมชัน ({products.length} SKU)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
          {products.map((product) => {
            const promoExpired = Boolean(
              product.promoValidUntil && product.promoValidUntil < todayIso
            );
            return (
              <div
                key={product.id}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
              >
                <div className="aspect-square w-full bg-slate-100 overflow-hidden border-b border-slate-100">
                  <ProductImage src={product.imageUrl} alt={product.name} />
                </div>
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                    <span>{product.sku}</span>
                    <span className={product.active ? 'text-emerald-700' : 'text-red-600'}>
                      {product.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                    {product.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed flex-1">
                    {product.description}
                  </p>

                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-base font-mono tabular-nums font-bold text-slate-900">
                        {formatThb(product.unitPrice)}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        คงเหลือ {product.stock} ชิ้น
                      </span>
                    </div>
                    {product.promoCode ? (
                      <div
                        className={`text-[11px] font-mono ${
                          promoExpired ? 'text-red-700' : 'text-[#0F5132]'
                        }`}
                      >
                        โค้ด {product.promoCode} (-{product.promoDiscountPercent}%) ·{' '}
                        {promoExpired
                          ? `หมดอายุแล้ว (${product.promoValidUntil})`
                          : `ถึง ${product.promoValidUntil}`}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">ไม่มีโปรโมชันผูกอยู่</div>
                    )}
                    <div className="flex items-center justify-between pt-1.5">
                      <span className="text-[11px] text-slate-400">
                        อนุมัติโดย {product.approvedBy}
                      </span>
                      {canEditKb && (
                        <button
                          type="button"
                          onClick={() => onToggleProductActive(product.id)}
                          className="text-[11px] font-semibold text-[#0F5132] hover:underline"
                        >
                          {product.active ? 'ปิดการขาย' : 'เปิดขาย'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Approved FAQs */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-slate-700">
            คำถามที่พบบ่อยที่อนุมัติแล้ว ({faqs.length} รายการ)
          </div>
          {canEditKb && (
            <button
              type="button"
              onClick={() => setShowAddFaq((v) => !v)}
              className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-[#0F5132] rounded-md hover:bg-[#0B3D26]"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่ม FAQ ใหม่
            </button>
          )}
        </div>

        {showAddFaq && canEditKb && (
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={faqCategory}
                onChange={(e) => setFaqCategory(e.target.value)}
                placeholder="หมวดหมู่"
                className="h-9 px-3 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={faqQuestion}
                onChange={(e) => setFaqQuestion(e.target.value)}
                placeholder="คำถามของลูกค้า"
                className="sm:col-span-2 h-9 px-3 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <textarea
              rows={2}
              value={faqAnswer}
              onChange={(e) => setFaqAnswer(e.target.value)}
              placeholder="คำตอบมาตรฐานที่ผ่านการอนุมัติ"
              className="w-full p-2.5 text-xs border border-slate-300 rounded-md resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddFaq(false)}
                className="h-8 px-3 text-xs text-slate-600 border border-slate-200 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleSaveFaq}
                className="h-8 px-3 text-xs font-semibold text-white bg-[#0F5132] rounded-md"
              >
                บันทึก FAQ
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {faqs.map((faq) => (
            <div key={faq.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-mono font-semibold text-[#0F5132]">{faq.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{faq.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>อนุมัติโดย {faq.approvedBy}</span>
                  <span aria-hidden="true">·</span>
                  <span className={faq.active ? 'text-emerald-700' : 'text-red-600'}>
                    {faq.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="text-[13px] font-semibold text-slate-900">{faq.question}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
              {canEditKb && (
                <button
                  type="button"
                  onClick={() => onToggleFaqActive(faq.id)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  {faq.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
