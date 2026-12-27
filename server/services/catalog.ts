import {
  calculateDeterministicTotals,
  type PricingCatalogProduct,
  type PricingOrderItemInput,
} from '../../shared/pricing.ts';

export interface ProductInput {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  stock: number;
  description: string;
  promoCode?: string;
  promoDiscountPercent?: number;
  promoValidUntil?: string;
  active: boolean;
  approvedBy: string;
}

const bootMs = Date.now();
const offsetIsoDate = (days: number) =>
  new Date(bootMs + days * 86_400_000).toISOString().slice(0, 10);

// Authoritative server-side catalog for the MVP/Pilot.
// Replace with PostgreSQL/Supabase repository before scaling to production.
export const SERVER_CATALOG = new Map<string, PricingCatalogProduct>([
  [
    'prod-101',
    {
      id: 'prod-101',
      sku: 'SKU-101',
      name: 'AeroPure Mini เครื่องฟอกอากาศตั้งโต๊ะ',
      unitPrice: 2490,
      stock: 18,
      promoCode: 'AIR10',
      promoDiscountPercent: 10,
      promoValidUntil: offsetIsoDate(30),
      active: true,
    },
  ],
  [
    'prod-102',
    {
      id: 'prod-102',
      sku: 'SKU-102',
      name: 'Luma Pro โคมไฟตั้งโต๊ะสถาปนิก LED',
      unitPrice: 1690,
      stock: 24,
      promoCode: 'FLASH50',
      promoDiscountPercent: 10,
      promoValidUntil: offsetIsoDate(-5),
      active: true,
    },
  ],
  [
    'prod-103',
    {
      id: 'prod-103',
      sku: 'SKU-103',
      name: 'ThermoFlow แก้วเก็บอุณหภูมิ 600ml',
      unitPrice: 790,
      stock: 42,
      active: true,
    },
  ],
  [
    'prod-104',
    {
      id: 'prod-104',
      sku: 'SKU-104',
      name: 'SenseFit Smart เครื่องชั่งน้ำหนักดิจิทัล',
      unitPrice: 1290,
      stock: 9,
      promoCode: 'FIT5',
      promoDiscountPercent: 5,
      promoValidUntil: offsetIsoDate(14),
      active: true,
    },
  ],
]);

export interface ValidateOrderRequest {
  items?: PricingOrderItemInput[];
  products?: ProductInput[];
  promoCode?: string;
  shippingName?: string;
  shippingPhone?: string;
  shippingAddress?: string;
  paymentProofRef?: string;
}

export function validateOrderAgainstCatalog(
  payload: ValidateOrderRequest,
  todayIso: string = new Date().toISOString().slice(0, 10)
) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const safeProducts = Array.isArray(payload.products) ? payload.products : [];
  const safeItems = Array.isArray(payload.items) ? payload.items : [];

  if (safeItems.length === 0) {
    errors.push('ต้องมีรายการสินค้าอย่างน้อย 1 รายการ');
  }

  const clientProductMap = new Map<string, ProductInput>();
  for (const p of safeProducts) {
    if (p && typeof p.id === 'string') clientProductMap.set(p.id, p);
  }

  // Aggregate quantities across duplicate rows for the same productId before checking stock
  const aggregatedQty = new Map<string, number>();
  for (const item of safeItems) {
    if (!item || typeof item.productId !== 'string') continue;
    const qty = Number(item.quantity);
    if (Number.isInteger(qty) && qty > 0) {
      aggregatedQty.set(item.productId, (aggregatedQty.get(item.productId) || 0) + qty);
    }
  }

  const validItemsForCalc: PricingOrderItemInput[] = [];
  const stockCheckedIds = new Set<string>();
  const priceMismatchWarned = new Set<string>();

  for (const item of safeItems) {
    const qty = Number(item?.quantity);
    const productId = item?.productId;
    const serverProduct = typeof productId === 'string' ? SERVER_CATALOG.get(productId) : undefined;
    const clientProduct = typeof productId === 'string' ? clientProductMap.get(productId) : undefined;

    if (!serverProduct) {
      errors.push(`ไม่พบรหัสสินค้า ${String(productId)} ในแค็ตตาล็อกที่อนุมัติของเซิร์ฟเวอร์`);
      continue;
    }

    // Client may only deactivate a product (MVP Knowledge Base toggle), never raise price/stock
    const isActive = clientProduct ? Boolean(clientProduct.active) : true;
    if (!isActive) {
      errors.push(`สินค้า ${serverProduct.sku} (${serverProduct.name}) ปิดการขายชั่วคราว`);
    }

    if (
      clientProduct &&
      typeof clientProduct.unitPrice === 'number' &&
      clientProduct.unitPrice !== serverProduct.unitPrice &&
      !priceMismatchWarned.has(serverProduct.id)
    ) {
      priceMismatchWarned.add(serverProduct.id);
      warnings.push(
        `ราคาสินค้า ${serverProduct.sku} ถูกบังคับใช้ตามฐานข้อมูลเซิร์ฟเวอร์ (฿${serverProduct.unitPrice.toLocaleString('th-TH')}) แทนค่าที่ส่งมาจากไคลเอนต์ (฿${clientProduct.unitPrice.toLocaleString('th-TH')})`
      );
    }

    if (!Number.isInteger(qty) || qty <= 0) {
      errors.push(`จำนวนสินค้า ${serverProduct.sku} ต้องเป็นจำนวนเต็มมากกว่า 0`);
      continue;
    }

    const totalQty = aggregatedQty.get(serverProduct.id) || qty;
    if (totalQty > serverProduct.stock && !stockCheckedIds.has(serverProduct.id)) {
      stockCheckedIds.add(serverProduct.id);
      errors.push(
        `สินค้า ${serverProduct.sku} คงเหลือ ${serverProduct.stock} ชิ้น ไม่เพียงพอสำหรับจำนวนรวม ${totalQty} ชิ้น`
      );
    }

    validItemsForCalc.push({ productId: serverProduct.id, quantity: qty });
  }

  const normalizedPromo = (payload.promoCode || '').trim().toUpperCase();
  const calc = calculateDeterministicTotals(
    validItemsForCalc,
    Array.from(SERVER_CATALOG.values()),
    normalizedPromo,
    todayIso
  );

  if (normalizedPromo) {
    if (!calc.promoMatched) {
      errors.push(`ไม่พบโค้ดโปรโมชัน ${normalizedPromo} ที่ตรงกับสินค้าในคำสั่งซื้อ`);
    } else if (calc.promoExpired) {
      errors.push(`โค้ดโปรโมชัน ${normalizedPromo} หมดอายุแล้วเมื่อ ${calc.expiredDate}`);
    }
  }

  if (!payload.shippingName || String(payload.shippingName).trim().length < 2) {
    errors.push('ยังไม่ได้ระบุชื่อผู้รับสินค้า');
  }
  const cleanPhone = String(payload.shippingPhone || '').replace(/[-\s]/g, '');
  if (!/^0\d{8,9}$/.test(cleanPhone)) {
    errors.push('เบอร์โทรศัพท์ผู้รับไม่ถูกต้อง (ต้องขึ้นต้นด้วย 0 และมี 9–10 หลัก)');
  }
  if (!payload.shippingAddress || String(payload.shippingAddress).trim().length < 10) {
    errors.push('กรุณาระบุที่อยู่จัดส่งให้ครบถ้วน (อย่างน้อย 10 ตัวอักษร)');
  }
  if (!payload.paymentProofRef || String(payload.paymentProofRef).trim().length < 4) {
    warnings.push('ยังไม่ได้ระบุเลขอ้างอิงหลักฐานการโอนเงิน (ต้องตรวจก่อนอนุมัติ Level 2)');
  }

  return {
    valid: errors.length === 0,
    gateLevel: 'LEVEL_1_SYSTEM_VALIDATION' as const,
    errors,
    warnings,
    calculated: {
      items: calc.items,
      subtotal: calc.subtotal,
      discountAmount: calc.discountAmount,
      shippingFee: calc.shippingFee,
      vatIncluded: calc.vatIncluded,
      grandTotal: calc.grandTotal,
      appliedPromoCode:
        calc.promoMatched && !calc.promoExpired && errors.length === 0 ? normalizedPromo : '',
    },
    validatedAt: new Date().toISOString(),
  };
}
