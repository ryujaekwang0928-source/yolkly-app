// 11단계: 2종 구독 플랜 게이트 · Stripe 결제 · 데이터 인질 금지 · 직원 0바이트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState } from '../../app/src/store/schema.js';
import { defaultFloorMap } from '../../app/src/floor/shape.js';
import { effectiveTier, canUseFeature, getMaxStaffLimit, PRICE_EUR } from '../../app/src/core/plan.js';
import { signPayload, verifyStripeSignature, tierForPrice, statusFromStripe } from '../src/billing.js';

const ORIGIN = 'https://gage.test';
const DEVKEY = 'test-dev-key-1234567890';
const STRIPE = { STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_dummy', STRIPE_PRICE_ID_STARTER: 'price_starter', STRIPE_PRICE_ID_PRO: 'price_pro' };

function client(env) {
  let cookie = '';
  const call = async (method, path, body, extra = {}) => {
    const headers = { 'Content-Type': 'application/json', Origin: ORIGIN, ...extra };
    if (method !== 'GET') headers['X-Gage'] = '1';
    if (cookie) headers.Cookie = cookie;
    const res = await app.request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }, env);
    const sc = res.headers.get('set-cookie');
    if (sc) { const m = sc.match(/sid=([^;]*)/); cookie = m && m[1] ? `sid=${m[1]}` : ''; }
    const text = await res.text();
    return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  return { call };
}
async function login(env, email, invite) {
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email, invite, devKey: DEVKEY });
  await c.call('POST', '/api/auth/verify', { token: new URL(r.json.devLink).searchParams.get('t') });
  return c;
}
async function setup(extra = {}) {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY, ...extra };
  const own = await login(env, 'luke@example.de');
  await own.call('POST', '/api/me', { name: '루크' });
  const shop = await own.call('POST', '/api/shops', { name: 'Plan Café' });
  const shopId = shop.json.id;
  const s = emptyState();
  s.profile.shopName = 'Plan Café';
  s.team = [{ id: shop.json.memberKey, name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff' }];
  s.hygiene = [{ id: 'h1', at: '2026-12-02T08:00:00Z', by: 'Mia', device: 'Kühlschrank', kind: 'fridge', temp: 4, ok: true, action: '' }];
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: s })).status, 200);
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'mia@example.de', name: 'Mia', memberKey: 'mb_mia' });
  const mia = await login(env, 'mia@example.de', new URL(inv.json.devLink).searchParams.get('invite'));
  return { env, own, mia, shopId };
}
const setPlan = (env, shopId, status, tier, extra = '') => env.DB.prepare(`UPDATE shops SET plan_status = ?, plan_tier = ?${extra} WHERE id = ?`).bind(status, tier, shopId).run();
const getState = async (c, shopId) => (await c.call('GET', `/api/shops/${shopId}/state`)).json;

// ── 1. 등급 계산 ──
test('effectiveTier: 베타·체험은 Pro, 구독은 고른 등급, 해지는 읽기 전용', () => {
  assert.equal(effectiveTier({ status: 'beta', tier: 'starter' }), 'pro');
  assert.equal(effectiveTier({ status: 'trial', tier: 'starter' }), 'pro');
  assert.equal(effectiveTier({ status: 'active', tier: 'starter' }), 'starter');
  assert.equal(effectiveTier({ status: 'past_due', tier: 'pro' }), 'pro');
  assert.equal(effectiveTier({ status: 'canceled', tier: 'pro' }), 'readonly');
  assert.equal(effectiveTier({}), 'pro'); // 기본값 beta
});
test('canUseFeature · getMaxStaffLimit: Starter 는 현장 핵심, Pro 는 AI·3D·커버·BEP 까지', () => {
  const st = { status: 'active', tier: 'starter' };
  for (const f of ['ai', 'aiCapture', 'mailInbox', 'baton', 'prepGuide', 'floorMap', 'cover', 'bep']) {
    assert.equal(canUseFeature(st, f), false, f);
    assert.equal(canUseFeature({ status: 'active', tier: 'pro' }, f), true, f);
  }
  for (const f of ['view', 'reports', 'export', 'delete', 'billing']) {
    assert.equal(canUseFeature(st, f), true, f);
    assert.equal(canUseFeature({ status: 'canceled', tier: 'pro' }, f), true, `해지 후에도 ${f}`);
  }
  assert.equal(getMaxStaffLimit(st), 5);
  assert.equal(getMaxStaffLimit({ status: 'beta' }), 20);
  assert.deepEqual(PRICE_EUR, { starter: 29, pro: 59 });
});

// ── 2. Starter 게이트 (서버) ──
test('Starter: Pro API 는 403 PLAN_UPGRADE_REQUIRED, 직원 6번째 초대도 막힘', async () => {
  const { env, own, shopId } = await setup();
  await setPlan(env, shopId, 'active', 'starter');
  const up = (r) => { assert.equal(r.status, 403); assert.equal(r.json.error, 'PLAN_UPGRADE_REQUIRED'); assert.equal(r.json.requiredTier, 'pro'); };
  up(await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'x' }));
  up(await own.call('POST', `/api/shops/${shopId}/captures`, { kind: 'photo' }));
  up(await own.call('POST', `/api/shops/${shopId}/mail/rotate`, {}));
  const caps = await own.call('GET', `/api/shops/${shopId}/captures/caps`);
  assert.deepEqual({ photo: caps.json.photo, voice: caps.json.voice }, { photo: false, voice: false });
  // 3D 지도 저장 · 새 커버 요청
  const g = await getState(own, shopId);
  const fm = defaultFloorMap('cafe'); fm.room.width += 1;
  up(await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: { ...g.state, floorMap: fm } }));
  up(await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: { ...g.state, coverRequests: [{ id: 'cv_new', date: '2026-12-20', start: '10:00', end: '14:00', memberId: 'mb_mia', note: '', status: 'open', at: '2026-12-15T10:00:00Z' }] } }));
  // 다른 저장은 그대로 된다
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: { ...g.state, profile: { ...g.state.profile, shopName: 'Plan Café 2' } } })).status, 200);
  // 직원: Mia(1) + 초대 4 = 5 → 6번째는 막힘
  for (let i = 2; i <= 5; i += 1) assert.equal((await own.call('POST', `/api/shops/${shopId}/invites`, { email: `s${i}@example.de`, name: `S${i}` })).status, 200, `초대 ${i}`);
  const sixth = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 's6@example.de', name: 'S6' });
  up(sixth); assert.equal(sixth.json.maxStaff, 5);
  // Pro 로 올리면 바로 된다
  await setPlan(env, shopId, 'active', 'pro');
  assert.equal((await own.call('POST', `/api/shops/${shopId}/invites`, { email: 's6@example.de', name: 'S6' })).status, 200);
});
test('Pro → Starter 전환 뒤에도 기록 열람·문서·내보내기는 그대로 (데이터 인질 금지)', async () => {
  const { env, own, shopId } = await setup();
  await setPlan(env, shopId, 'active', 'starter');
  const g = await getState(own, shopId);
  assert.equal(g.state.hygiene.length, 1);
  assert.ok(g.state.floorMap, '3D 지도는 그대로 읽힌다');
  assert.equal(g.plan.effectiveTier, 'starter');
  assert.equal((await own.call('GET', `/api/shops/${shopId}/reports/hygiene?month=2026-12`)).status, 200);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/export`)).status, 200);
});
test('해지(canceled): 쓰기(PUT state · POST ops)만 막고 읽기·문서·내보내기·가게 삭제는 된다', async () => {
  const { env, own, mia, shopId } = await setup();
  await setPlan(env, shopId, 'canceled', 'pro');
  const g = await getState(own, shopId);
  assert.equal(g.plan.effectiveTier, 'readonly');
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: g.state })).json.error, 'PLAN_READONLY');
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ op: 'add', path: 'hygiene' }] })).json.error, 'PLAN_READONLY');
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/state`)).status, 200);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/reports/hygiene?month=2026-12`)).status, 200);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/export`)).status, 200);
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}`, { confirm: 'Plan Café' })).status, 200);
});

// ── 3. 직원에게 결제 정보 0바이트 ──
test('직원 /state: 등급 이름만, 구독 상태·결제·Stripe 칸은 0바이트 · 결제 API 403', async () => {
  const { env, own, mia, shopId } = await setup(STRIPE);
  await setPlan(env, shopId, 'active', 'pro', ", stripe_customer_id = 'cus_X', stripe_subscription_id = 'sub_X'");
  const r = await mia.call('GET', `/api/shops/${shopId}/state`);
  assert.deepEqual(r.json.plan, { effectiveTier: 'pro' });
  assert.doesNotMatch(r.text, /stripe|cus_X|sub_X|plan_status|"billing"|hasCustomer|€|EUR|"status":"active"/i);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/billing/checkout`, { tier: 'pro' })).status, 403);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/billing/portal`, {})).status, 403);
  const o = await own.call('GET', `/api/shops/${shopId}/state`);
  assert.equal(o.json.plan.billing, true);
  assert.equal(o.json.plan.hasCustomer, true);
  assert.doesNotMatch(o.text, /cus_X|sub_X/, '사장에게도 Stripe 아이디 자체는 보내지 않는다');
});

// ── 4. Stripe ──
test('결제 설정이 없으면 결제 API 404 · 화면 플래그 billing:false', async () => {
  const { own, shopId } = await setup();
  assert.equal((await own.call('POST', `/api/shops/${shopId}/billing/checkout`, { tier: 'pro' })).status, 404);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/billing/portal`, {})).status, 404);
  assert.equal((await own.call('POST', '/api/stripe/webhook', '{}')).status, 404);
  assert.equal((await getState(own, shopId)).plan.billing, false);
});
test('Checkout: 카드+SEPA · 쿠폰 · 자동 세금 · metadata(shop_id, tier) 를 fetch 로만 보낸다', async () => {
  const sent = [];
  const STRIPE_FETCH = async (url, init) => { sent.push({ url, init }); return new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }), { status: 200 }); };
  const { own, shopId } = await setup({ ...STRIPE, STRIPE_FETCH });
  const r = await own.call('POST', `/api/shops/${shopId}/billing/checkout`, { tier: 'starter' });
  assert.equal(r.status, 200);
  assert.match(r.json.url, /^https:\/\/checkout\.stripe\.com\//);
  const { url, init } = sent[0];
  assert.equal(url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(init.headers.Authorization, 'Bearer sk_test_dummy');
  const p = new URLSearchParams(init.body);
  assert.equal(p.get('mode'), 'subscription');
  assert.equal(p.get('line_items[0][price]'), 'price_starter');
  assert.equal(p.get('payment_method_types[0]'), 'card');
  assert.equal(p.get('payment_method_types[1]'), 'sepa_debit');
  assert.equal(p.get('allow_promotion_codes'), 'true');
  assert.equal(p.get('automatic_tax[enabled]'), 'true');
  assert.equal(p.get('tax_id_collection[enabled]'), 'true'); // 독일 B2B Rechnung: USt-IdNr.
  assert.equal(p.get('billing_address_collection'), 'required'); // 청구지 주소
  assert.equal([...p.keys()].some((k) => k.startsWith('invoice_creation')), false, '구독 모드에는 invoice_creation 없음');
  assert.equal(p.get('metadata[shop_id]'), shopId);
  assert.equal(p.get('metadata[tier]'), 'starter');
  assert.equal(p.get('subscription_data[metadata][shop_id]'), shopId);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/billing/checkout`, { tier: 'gold' })).status, 400);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/billing/portal`, {})).status, 409, '고객 번호가 없으면 포털 없음');
});
test('웹훅: 서명(HMAC) 검사 · price→등급 · 해지 · 결제 실패', async () => {
  const { env, own, shopId } = await setup(STRIPE);
  const now = Math.floor(Date.now() / 1000);
  const send = async (event, { secret = STRIPE.STRIPE_WEBHOOK_SECRET, t = now } = {}) => {
    const body = JSON.stringify(event);
    return own.call('POST', '/api/stripe/webhook', body, { 'Stripe-Signature': await signPayload(secret, body, t), Origin: 'https://stripe.com' });
  };
  // 서명 없음·틀린 비밀·오래된 시각 → 400, 상태 그대로
  assert.equal((await own.call('POST', '/api/stripe/webhook', '{"type":"x"}', { Origin: 'https://stripe.com' })).status, 400);
  assert.equal((await send({ type: 'checkout.session.completed', data: { object: { metadata: { shop_id: shopId, tier: 'starter' } } } }, { secret: 'whsec_wrong' })).status, 400);
  assert.equal((await send({ type: 'checkout.session.completed', data: { object: {} } }, { t: now - 3600 })).status, 400);
  assert.equal((await getState(own, shopId)).plan.status, 'beta');
  // 결제 완료 → active·starter
  const ok = await send({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { metadata: { shop_id: shopId, tier: 'starter' }, customer: 'cus_1', subscription: 'sub_1' } } });
  assert.equal(ok.status, 200);
  let p = (await getState(own, shopId)).plan;
  assert.deepEqual([p.status, p.tier, p.effectiveTier, p.hasCustomer], ['active', 'starter', 'starter', true]);
  // 포털에서 Pro 로 변경 → price.id 로 등급 매핑
  await send({ id: 'evt_2', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', current_period_end: now + 86400 * 30, items: { data: [{ price: { id: 'price_pro' } }] } } } });
  p = (await getState(own, shopId)).plan;
  assert.deepEqual([p.status, p.tier], ['active', 'pro']);
  // 결제 실패 → past_due (기능은 유지)
  await send({ id: 'evt_3', type: 'invoice.payment_failed', data: { object: { subscription: 'sub_1', customer: 'cus_1' } } });
  p = (await getState(own, shopId)).plan;
  assert.deepEqual([p.status, p.effectiveTier], ['past_due', 'pro']);
  // 해지 → canceled · 읽기 전용
  await send({ id: 'evt_4', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', ended_at: now } } });
  p = (await getState(own, shopId)).plan;
  assert.deepEqual([p.status, p.effectiveTier], ['canceled', 'readonly']);
  // 감사 기록 (금액·카드 정보 없이)
  const au = await env.DB.prepare("SELECT action FROM audit WHERE shop_id = ? AND user_id = 'stripe' ORDER BY rowid").bind(shopId).all();
  assert.deepEqual(au.results.map((x) => x.action.split(':')[0]), ['billing.checkout', 'billing.subscription', 'billing.payment_failed', 'billing.subscription']);
  // 단위
  assert.equal(tierForPrice(STRIPE, 'price_starter'), 'starter');
  assert.equal(tierForPrice(STRIPE, 'price_other'), null);
  assert.equal(statusFromStripe('unpaid'), 'past_due');
  assert.equal(await verifyStripeSignature('s', 'x', 't=1,v1=00', 1), false);
});
test('가게 삭제 시 살아 있는 구독도 Stripe 에서 바로 해지', async () => {
  const sent = [];
  const STRIPE_FETCH = async (url, init) => { sent.push({ url, method: init.method }); return new Response('{"id":"sub_9","status":"canceled"}', { status: 200 }); };
  const { env, own, shopId } = await setup({ ...STRIPE, STRIPE_FETCH });
  await setPlan(env, shopId, 'active', 'pro', ", stripe_customer_id = 'cus_9', stripe_subscription_id = 'sub_9'");
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}`, { confirm: 'Plan Café' })).status, 200);
  assert.deepEqual(sent, [{ url: 'https://api.stripe.com/v1/subscriptions/sub_9', method: 'DELETE' }]);
});
