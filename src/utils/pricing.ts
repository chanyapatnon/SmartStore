import { calculateDeterministicTotals } from '../../shared/pricing.ts';
import type { OrderItem, Product } from '../types';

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
 * Deterministic pricing engine preview backed by shared/pricing.ts
 * (single source of truth matching /api/orders/validate).
 */
export function calculateOrderPreview(
  draftItems: Array<{ productId: string; quantity: number }>,
  products: Product[],
  promoCode: string
): LocalOrderCalc {
  const result = calculateDeterministicTotals(draftItems, products, promoCode);
  return {
    items: result.items,
    subtotal: result.subtotal,
    discountAmount: result.discountAmount,
    shippingFee: result.shippingFee,
    vatIncluded: result.vatIncluded,
    grandTotal: result.grandTotal,
    promoIssue: result.promoIssue,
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
