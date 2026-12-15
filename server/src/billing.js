// Stripe 구독 (Starter €29 · Pro €59, 월, 세전). SDK 없이 Workers 표준 fetch만.
// 비밀값은 Cloudflare 비밀(STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET)과 변수(STRIPE_PRICE_ID_STARTER/PRO)에만.
// 하나라도 없으면 결제 기능은 '없는 것'이다: 화면에 버튼도, "준비 중" 문구도 없다.
// 카드·계좌 정보는 Stripe 화면에서만 입력되고 이 서버에는 오지 않는다.
import { nowIso } from './util.js';
import { PLAN_TIERS } from '../../app/src/core/plan.js';

const API = 'https://api.stripe.com/v1';
export const WEBHOOK_TOLERANCE_S = 300;

export function billingEnabled(env) {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID_STARTER && env.STRIPE_PRICE_ID_PRO);
}
export const priceFor = (env, tier) => (tier === 'starter' ? env.STRIPE_PRICE_ID_STARTER : tier === 'pro' ? env.STRIPE_PRICE_ID_PRO : null);
export function tierForPrice(env, priceId) {
  if (priceId && priceId === env.STRIPE_PRICE_ID_STARTER) return 'starter';
  if (priceId && priceId === env.STRIPE_PRICE_ID_PRO) return 'pro';
  return null;
}

// Stripe 는 폼 인코딩 + 대괄호 키 (line_items[0][price]=…)
export function formEncode(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? formEncode(x, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(x)}`)));
    else if (typeof v === 'object') formEncode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join('&');
}

async function stripe(env, method, path, params, fetcher) {
  const res = await (fetcher || env.STRIPE_FETCH || fetch)(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: params ? formEncode(params) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error((json.error && json.error.code) || `stripe-${res.status}`); e.status = res.status; throw e; }
  return json;
}

// 결제 페이지 (Stripe Checkout). 카드 + SEPA 자동이체, 쿠폰 입력 가능, 세금 자동 계산, 사업자 세금번호(USt-IdNr.) 입력 가능.
// (구독은 Stripe가 매달 청구서·영수증을 자동으로 만든다. invoice_creation 은 일회성 결제 전용이라 구독에는 쓰지 않는다)
export async function createCheckout(env, { shop, tier, email, origin }) {
  const price = priceFor(env, tier);
  if (!price || !PLAN_TIERS.includes(tier)) { const e = new Error('tier'); e.status = 400; throw e; }
  const params = {
    mode: 'subscription',
    'line_items': [{ price, quantity: 1 }],
    'payment_method_types': ['card', 'sepa_debit'],
    allow_promotion_codes: 'true',
    automatic_tax: { enabled: 'true' },
    tax_id_collection: { enabled: 'true' },
    billing_address_collection: 'required',
    locale: 'de',
    client_reference_id: shop.id,
    metadata: { shop_id: shop.id, tier },
    subscription_data: { metadata: { shop_id: shop.id, tier } },
    success_url: `${origin}/?billing=done#shop`,
    cancel_url: `${origin}/?billing=cancel#shop`,
  };
  if (shop.stripe_customer_id) { params.customer = shop.stripe_customer_id; params.customer_update = { address: 'auto', name: 'auto' }; } else params.customer_email = email;
  const s = await stripe(env, 'POST', '/checkout/sessions', params);
  return { url: s.url, id: s.id };
}

// 플랜 바꾸기·결제 수단·영수증·해지: Stripe 고객 포털
export async function createPortal(env, { shop, origin }) {
  if (!shop.stripe_customer_id) { const e = new Error('no-customer'); e.status = 409; throw e; }
  const s = await stripe(env, 'POST', '/billing_portal/sessions', { customer: shop.stripe_customer_id, return_url: `${origin}/#shop`, locale: 'de' });
  return { url: s.url };
}

// 가게를 지울 때: 돈이 계속 나가지 않게 구독을 바로 끝낸다 (사장이 확인하고 지우는 순간에만)
export async function cancelSubscriptionNow(env, subscriptionId) {
  if (!env.STRIPE_SECRET_KEY || !subscriptionId) return false;
  await stripe(env, 'DELETE', `/subscriptions/${encodeURIComponent(subscriptionId)}`, null);
  return true;
}

// ── 웹훅 서명 검사: Stripe-Signature: t=…,v1=… · HMAC-SHA256(`${t}.${본문}`) · 5분 안 · 시간 일정 비교
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function signPayload(secret, payload, t) { return `t=${t},v1=${await hmac(secret, `${t}.${payload}`)}`; }
export async function verifyStripeSignature(secret, payload, header, nowS = Math.floor(Date.now() / 1000)) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header).split(',').filter((x) => x.trim().startsWith('v1=')).map((x) => x.trim().slice(3));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowS - t) > WEBHOOK_TOLERANCE_S || !sigs.length) return false;
  const want = await hmac(secret, `${t}.${payload}`);
  return sigs.some((s) => sameHex(s, want));
}

// Stripe 구독 상태 → 우리 상태
export function statusFromStripe(s) {
  if (s === 'active') return 'active';
  if (s === 'trialing') return 'trial';
  if (s === 'past_due' || s === 'unpaid' || s === 'incomplete') return 'past_due';
  if (s === 'canceled' || s === 'incomplete_expired' || s === 'paused') return 'canceled';
  return null;
}
const isoOf = (sec) => (Number.isFinite(sec) ? new Date(sec * 1000).toISOString() : null);

async function shopFor(db, { shopId, subscriptionId, customerId }) {
  if (shopId) { const r = await db.prepare('SELECT id FROM shops WHERE id = ?').bind(shopId).first(); if (r) return r.id; }
  if (subscriptionId) { const r = await db.prepare('SELECT id FROM shops WHERE stripe_subscription_id = ?').bind(subscriptionId).first(); if (r) return r.id; }
  if (customerId) { const r = await db.prepare('SELECT id FROM shops WHERE stripe_customer_id = ?').bind(customerId).first(); if (r) return r.id; }
  return null;
}
// 감사 기록: 누가(stripe) · 무엇(상태·등급) · 어떤 이벤트. 금액·카드 정보는 남기지 않는다
async function auditBilling(db, shopId, action, detail) {
  const tail = [detail.status, detail.tier, detail.event].filter(Boolean).join(':').slice(0, 120);
  await db.prepare('INSERT INTO audit (shop_id, user_id, action, at) VALUES (?, ?, ?, ?)').bind(shopId, 'stripe', `${action}${tail ? `:${tail}` : ''}`, nowIso()).run();
}

// 웹훅 이벤트 처리 → shops 의 plan_* 를 맞춘다. 결과 요약을 돌려준다 (테스트·감사용)
export async function handleStripeEvent(env, event) {
  const db = env.DB;
  const o = (event && event.data && event.data.object) || {};
  const type = event && event.type;
  if (type === 'checkout.session.completed') {
    const shopId = await shopFor(db, { shopId: (o.metadata && o.metadata.shop_id) || o.client_reference_id });
    if (!shopId) return { ignored: 'shop' };
    const tier = PLAN_TIERS.includes(o.metadata && o.metadata.tier) ? o.metadata.tier : null;
    await db.prepare(`UPDATE shops SET plan_status = 'active', ${tier ? 'plan_tier = ?, ' : ''}stripe_customer_id = ?, stripe_subscription_id = ? WHERE id = ?`)
      .bind(...(tier ? [tier] : []), o.customer || null, o.subscription || null, shopId).run();
    await auditBilling(db, shopId, 'billing.checkout', { status: 'active', tier, event: event.id });
    return { shopId, status: 'active', tier };
  }
  if (type === 'customer.subscription.updated' || type === 'customer.subscription.created' || type === 'customer.subscription.deleted') {
    const shopId = await shopFor(db, { shopId: o.metadata && o.metadata.shop_id, subscriptionId: o.id, customerId: o.customer });
    if (!shopId) return { ignored: 'shop' };
    const status = type === 'customer.subscription.deleted' ? 'canceled' : statusFromStripe(o.status);
    const item = o.items && Array.isArray(o.items.data) ? o.items.data[0] : null;
    const tier = tierForPrice(env, item && item.price && item.price.id);
    const endsAt = type === 'customer.subscription.deleted' ? isoOf(o.ended_at) || nowIso() : isoOf(o.cancel_at) || isoOf(o.current_period_end);
    if (!status) return { ignored: 'status' };
    await db.prepare(`UPDATE shops SET plan_status = ?, ${tier ? 'plan_tier = ?, ' : ''}plan_ends_at = ?, stripe_subscription_id = ?, stripe_customer_id = COALESCE(?, stripe_customer_id) WHERE id = ?`)
      .bind(status, ...(tier ? [tier] : []), endsAt, o.id || null, o.customer || null, shopId).run();
    await auditBilling(db, shopId, 'billing.subscription', { status, tier, event: event.id });
    return { shopId, status, tier };
  }
  if (type === 'invoice.payment_failed') {
    const shopId = await shopFor(db, { subscriptionId: o.subscription, customerId: o.customer });
    if (!shopId) return { ignored: 'shop' };
    await db.prepare("UPDATE shops SET plan_status = 'past_due' WHERE id = ? AND plan_status != 'canceled'").bind(shopId).run();
    await auditBilling(db, shopId, 'billing.payment_failed', { event: event.id });
    return { shopId, status: 'past_due' };
  }
  return { ignored: 'type' };
}
