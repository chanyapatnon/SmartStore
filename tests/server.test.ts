import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/index.ts';
import { config } from '../server/config.ts';

let server: Server;
let baseUrl = '';

before(async () => {
  // Ensure deterministic test behavior regardless of developer machine env
  config.geminiApiKey = '';
  config.lineChannelSecret = 'test-line-secret';
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test('GET /api/health returns service status and security headers', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const body = (await res.json()) as { ok: boolean; service: string; aiConfigured: boolean };
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.service, 'smart-store-ai');
  assert.equal(body.aiConfigured, false);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('GET /api/does-not-exist returns 404 JSON instead of HTML fallback', async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  const body = (await res.json()) as { error: string };
  assert.equal(res.status, 404);
  assert.ok(body.error);
});

test('malformed JSON body returns 400 JSON', async () => {
  const res = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"badJson":',
  });
  const body = (await res.json()) as { error: string };
  assert.equal(res.status, 400);
  assert.match(body.error, /JSON/);
});

test('POST /api/orders/validate aggregates duplicate SKU rows against server stock', async () => {
  const res = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [
        { productId: 'prod-104', quantity: 6 },
        { productId: 'prod-104', quantity: 6 },
      ],
      shippingName: 'Test User',
      shippingPhone: '0814528891',
      shippingAddress: '88/12 Sukhumvit 77 Bangkok 10250',
      paymentProofRef: 'SLIP-001',
    }),
  });
  const body = (await res.json()) as { valid: boolean; errors: string[] };
  assert.equal(body.valid, false);
  assert.ok(body.errors.some((e) => e.includes('12')));
});

test('POST /api/orders/validate enforces authoritative server price over tampered client input', async () => {
  const res = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: 'prod-101', quantity: 1 }],
      products: [{ id: 'prod-101', sku: 'SKU-101', unitPrice: 1, stock: 999, active: true }],
      shippingName: 'Test User',
      shippingPhone: '0814528891',
      shippingAddress: '88/12 Sukhumvit 77 Bangkok 10250',
      paymentProofRef: 'SLIP-002',
    }),
  });
  const body = (await res.json()) as {
    valid: boolean;
    warnings: string[];
    calculated: { subtotal: number; grandTotal: number };
  };
  assert.equal(body.valid, true);
  assert.equal(body.calculated.subtotal, 2490);
  assert.equal(body.calculated.grandTotal, 2490);
  assert.ok(body.warnings.length >= 1);
});

test('POST /api/webhook/message rejects invalid signature and blocks duplicates with 409', async () => {
  const payload = JSON.stringify({
    channel: 'LINE_OA',
    channelUserId: 'U-TEST-SIG',
    customerName: 'Tester',
    messageId: 'MSG_SIG_01',
    text: 'ทดสอบลายเซ็นและกันซ้ำ',
  });

  const badSigRes = await fetch(`${baseUrl}/api/webhook/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': 'invalid' },
    body: payload,
  });
  assert.equal(badSigRes.status, 401);

  const validSig = crypto
    .createHmac('sha256', 'test-line-secret')
    .update(payload)
    .digest('base64');

  const firstRes = await fetch(`${baseUrl}/api/webhook/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': validSig },
    body: payload,
  });
  assert.equal(firstRes.status, 200);

  const dupRes = await fetch(`${baseUrl}/api/webhook/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': validSig },
    body: payload,
  });
  const dupBody = (await dupRes.json()) as { status: string };
  assert.equal(dupRes.status, 409);
  assert.equal(dupBody.status, 'DUPLICATE_BLOCKED');
});

test('POST /api/ai/analyze returns 503 with Thai message when GEMINI_API_KEY is unset', async () => {
  const res = await fetch(`${baseUrl}/api/ai/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      channel: 'LINE_OA',
      messages: [{ direction: 'INBOUND', text: 'สนใจ SKU-101', timestamp: '2026-12-27T00:00:00Z' }],
      products: [],
      faqs: [],
    }),
  });
  const body = (await res.json()) as { error: string };
  assert.equal(res.status, 503);
  assert.match(body.error, /GEMINI_API_KEY/);
});
