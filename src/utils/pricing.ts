import { OrderItem, Product } from '../types';

export interface LocalOrderCalc {
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  vatIncluded: number;
  grandTotal: number;
  promoIssue: string;
}

/**
 * Deterministic pricing engine preview (mirrors /api/orders/validate).
 * AI is strictly forbidden from computing prices, discounts, tax, or totals.
 */
export function calculateOrderPreview(
  draftItems: Array<{ productId: string; quantity: number }>,
  products: Product[],
  promoCode: string
): LocalOrderCalc {
  const todayIso = new Date().toISOString().slice(0, 10);
  const map = new Map(products.map((p) => [p.id, p]));
  const code = promoCode.trim().toUpperCase();

  let subtotal = 0;
  let discountAmount = 0;
  let promoMatched = false;
  let promoExpired = false;
  let expiredDate = '';
  const items: OrderItem[] = [];

  for (const row of draftItems) {
    const product = map.get(row.productId);
    const qty = Math.max(0, Math.floor(Number(row.quantity) || 0));
    if (!product || qty <= 0) continue;
    const lineTotal = product.unitPrice * qty;
    subtotal += lineTotal;
    items.push({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      quantity: qty,
      unitPrice: product.unitPrice,
      lineTotal,
    });

    if (code && product.promoCode && product.promoCode.toUpperCase() === code) {
      promoMatched = true;
      if (product.promoValidUntil && product.promoValidUntil < todayIso) {
        promoExpired = true;
        expiredDate = product.promoValidUntil;
      } else {
        const pct = Math.min(10, Math.max(0, Number(product.promoDiscountPercent) || 0));
        discountAmount += Math.round((lineTotal * pct) / 100);
      }
    }
  }

  let promoIssue = '';
  if (code) {
    if (!promoMatched) {
      promoIssue = `ไม่พบโค้ด ${code} สำหรับสินค้าที่เลือก`;
    } else if (promoExpired) {
      promoIssue = `โค้ด ${code} หมดอายุแล้วเมื่อ ${expiredDate}`;
    }
  }

  const shippingFee = subtotal === 0 ? 0 : subtotal - discountAmount >= 2000 ? 0 : 60;
  const grandTotal = Math.max(0, subtotal - discountAmount + shippingFee);
  const vatIncluded = Math.round(((grandTotal * 7) / 107) * 100) / 100;

  return {
    items,
    subtotal,
    discountAmount,
    shippingFee,
    vatIncluded,
    grandTotal,
    promoIssue,
  };
}

export function formatThb(value: number): string {
  return `฿${value.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('th-TH', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
