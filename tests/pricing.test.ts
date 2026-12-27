import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDeterministicTotals,
  maskPii,
  type PricingCatalogProduct,
} from '../shared/pricing.ts';

const SAMPLE_CATALOG: PricingCatalogProduct[] = [
  {
    id: 'prod-101',
    sku: 'SKU-101',
    name: 'AeroPure Mini',
    unitPrice: 2490,
    stock: 18,
    promoCode: 'AIR10',
    promoDiscountPercent: 10,
    promoValidUntil: '2027-01-31',
    active: true,
  },
  {
    id: 'prod-102',
    sku: 'SKU-102',
    name: 'Luma Pro',
    unitPrice: 1690,
    stock: 24,
    promoCode: 'FLASH50',
    promoDiscountPercent: 25, // intentionally > 10% to verify hard cap
    promoValidUntil: '2026-12-20',
    active: true,
  },
  {
    id: 'prod-103',
    sku: 'SKU-103',
    name: 'ThermoFlow',
    unitPrice: 790,
    stock: 42,
    active: true,
  },
];

test('calculates discount, free shipping, and VAT 7% extracted correctly', () => {
  const result = calculateDeterministicTotals(
    [{ productId: 'prod-101', quantity: 2 }],
    SAMPLE_CATALOG,
    'air10',
    '2026-12-27'
  );
  assert.equal(result.subtotal, 4980);
  assert.equal(result.discountAmount, 498);
  assert.equal(result.shippingFee, 0);
  assert.equal(result.grandTotal, 4482);
  assert.equal(result.vatIncluded, 293.21);
  assert.equal(result.promoMatched, true);
  assert.equal(result.promoExpired, false);
  assert.equal(result.promoIssue, '');
});

test('charges 60 THB flat shipping when net total after discount is under 2,000 THB', () => {
  const result = calculateDeterministicTotals(
    [{ productId: 'prod-103', quantity: 2 }],
    SAMPLE_CATALOG,
    '',
    '2026-12-27'
  );
  assert.equal(result.subtotal, 1580);
  assert.equal(result.shippingFee, 60);
  assert.equal(result.grandTotal, 1640);
});

test('rejects expired promo code without applying discount', () => {
  const result = calculateDeterministicTotals(
    [{ productId: 'prod-102', quantity: 1 }],
    SAMPLE_CATALOG,
    'FLASH50',
    '2026-12-27'
  );
  assert.equal(result.promoMatched, true);
  assert.equal(result.promoExpired, true);
  assert.equal(result.discountAmount, 0);
  assert.match(result.promoIssue, /หมดอายุ/);
});

test('caps promo discount at 10% hard rule even if catalog config is higher', () => {
  const highPromoCatalog: PricingCatalogProduct[] = [
    { ...SAMPLE_CATALOG[1], promoValidUntil: '2027-02-01', promoDiscountPercent: 50 },
  ];
  const result = calculateDeterministicTotals(
    [{ productId: 'prod-102', quantity: 1 }],
    highPromoCatalog,
    'FLASH50',
    '2026-12-27'
  );
  assert.equal(result.discountAmount, 169); // 10% of 1690, not 50%
});

test('reports unknown promo code when it does not match selected items', () => {
  const result = calculateDeterministicTotals(
    [{ productId: 'prod-103', quantity: 1 }],
    SAMPLE_CATALOG,
    'AIR10',
    '2026-12-27'
  );
  assert.equal(result.promoMatched, false);
  assert.equal(result.discountAmount, 0);
  assert.match(result.promoIssue, /ไม่พบโค้ด/);
});

test('masks Thai phone numbers, +66 format, emails, and 13-digit Thai IDs', () => {
  const input =
    'ติดต่อ 081-452-8891 หรือ +66 89 773 2045 อีเมล user.test@example.com บัตร 1-2345-67890-12-3';
  const masked = maskPii(input);
  assert.doesNotMatch(masked, /081-452-8891/);
  assert.doesNotMatch(masked, /\+66 89 773 2045/);
  assert.doesNotMatch(masked, /user\.test@example\.com/);
  assert.doesNotMatch(masked, /1-2345-67890-12-3/);
  assert.match(masked, /\[PHONE_MASKED\]/);
  assert.match(masked, /\[EMAIL_MASKED\]/);
  assert.match(masked, /\[THAI_ID_MASKED\]/);
});
