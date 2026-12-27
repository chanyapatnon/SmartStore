export interface PricingCatalogProduct {
  id: string;
  sku: string;
  name: string;
  unitPrice: number;
  stock: number;
  promoCode?: string;
  promoDiscountPercent?: number;
  promoValidUntil?: string; // YYYY-MM-DD
  active?: boolean;
}

export interface PricingOrderItemInput {
  productId: string;
  quantity: number;
}

export interface CalculatedOrderItem {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface DeterministicOrderCalculation {
  items: CalculatedOrderItem[];
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  vatIncluded: number;
  grandTotal: number;
  promoMatched: boolean;
  promoExpired: boolean;
  expiredDate: string;
  promoIssue: string;
}

export const FREE_SHIPPING_THRESHOLD_THB = 2000;
export const FLAT_SHIPPING_FEE_THB = 60;
export const MAX_PROMO_DISCOUNT_PERCENT = 10;
export const VAT_RATE_PERCENT = 7;

/**
 * Deterministic order pricing rule engine (shared by client preview and server validation).
 * AI is strictly forbidden from computing prices, discounts, tax, or totals.
 */
export function calculateDeterministicTotals(
  draftItems: PricingOrderItemInput[],
  catalogProducts: PricingCatalogProduct[],
  promoCode: string,
  todayIso: string = new Date().toISOString().slice(0, 10)
): DeterministicOrderCalculation {
  const productMap = new Map(catalogProducts.map((p) => [p.id, p]));
  const code = (promoCode || '').trim().toUpperCase();

  let subtotal = 0;
  let discountAmount = 0;
  let promoMatched = false;
  let promoExpired = false;
  let expiredDate = '';
  const items: CalculatedOrderItem[] = [];

  for (const row of draftItems) {
    const product = productMap.get(row.productId);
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
        const pct = Math.min(
          MAX_PROMO_DISCOUNT_PERCENT,
          Math.max(0, Number(product.promoDiscountPercent) || 0)
        );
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

  const shippingFee =
    subtotal === 0
      ? 0
      : subtotal - discountAmount >= FREE_SHIPPING_THRESHOLD_THB
      ? 0
      : FLAT_SHIPPING_FEE_THB;
  const grandTotal = Math.max(0, subtotal - discountAmount + shippingFee);
  const vatIncluded =
    Math.round(((grandTotal * VAT_RATE_PERCENT) / (100 + VAT_RATE_PERCENT)) * 100) / 100;

  return {
    items,
    subtotal,
    discountAmount,
    shippingFee,
    vatIncluded,
    grandTotal,
    promoMatched,
    promoExpired,
    expiredDate,
    promoIssue,
  };
}

/**
 * Mask sensitive Thai PII before sending conversation text to external AI models (PDPA safeguard).
 */
export function maskPii(text: string): string {
  return text
    .replace(/\b\d[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d\b/g, '[THAI_ID_MASKED]')
    .replace(/(?:\+66[-\s]?\d{1,2}|\(?0\d{1,2}\)?)[-\s]?\d{3}[-\s]?\d{4}\b/g, '[PHONE_MASKED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_MASKED]');
}
