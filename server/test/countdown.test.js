// 9단계: 손익분기 방어선 데이터는 사장만 — 직원 /state 응답에는 재료가 될 숫자가 1바이트도 없다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState, normalize } from '../../app/src/store/schema.js';
import { monthCountdown } from '../../app/src/core/countdown.js';

const ORIGIN = 'https://gage.test';
const DEVKEY = 'test-dev-key-1234567890';
function client(env) {
  let cookie = '';
  const call = async (method, path, body) => {
    const headers = { 'Content-Type': 'application/json', Origin: ORIGIN };
    if (method !== 'GET') headers['X-Gage'] = '1';
    if (cookie) headers.Cookie = cookie;
    const res = await app.request(`${ORIGIN}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }, env);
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

test('직원 /state: 고정비·매입·마감 매출·시급·인건비 계수 0건 → 직원 화면에서 방어선을 계산할 수 없다', async () => {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY };
  const own = await login(env, 'luke@example.de');
  await own.call('POST', '/api/me', { name: '루크' });
  const shop = await own.call('POST', '/api/shops', { name: '서울 식당' });
  const shopId = shop.json.id;
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.team = [{ id: shop.json.memberKey, name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff', wageEur: 17.35 }];
  s.settings.labor = { costFactor: 1.23, wageEur: 16.45 };
  s.fixedCosts = [{ id: 'f1', name: 'Miete', monthlyCents: 287654, source: 'owner' }];
  s.menus = [{ id: 'm1', name: '비빔밥', priceCents: 1490, taxRate: 0.07, mix: 1, lines: [{ ingredientId: 'ing1', qty: 20, unit: 'g' }] }];
  s.ingredients = [{ id: 'ing1', name: '버터', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-12-03', grossCents: 13377, netAmount: 12502, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] }];
  s.shifts = [{ id: 'sh1', memberId: 'mb_mia', name: 'Mia', role: 'staff', start: '2026-12-02T09:00:00.000Z', end: '2026-12-02T15:00:00.000Z' }];
  s.cash = [{ id: 'c1', day: '2026-12-01', at: '2026-12-01T21:00:00Z', by: '루크', countedCents: 54321, zCents: 123987 }];
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: s })).status, 200);
  const ownerView = monthCountdown(normalize((await own.call('GET', `/api/shops/${shopId}/state`)).json.state), '2026-12-14');
  assert.ok(ownerView.monthlyTarget > 287654 && ownerView.currentRevenue > 0); // 사장은 계산된다

  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'mia@example.de', name: 'Mia', memberKey: 'mb_mia' });
  const mia = await login(env, 'mia@example.de', new URL(inv.json.devLink).searchParams.get('invite'));
  const r = await mia.call('GET', `/api/shops/${shopId}/state`);
  assert.equal(r.status, 200);
  const raw = r.text;
  for (const secret of ['287654', '2876,54', '13377', '12502', '123987', '54321', '1.23', '17.35', '16.45', 'Miete', 'costFactor', 'wageEur', 'monthlyCents', 'grossCents', 'zCents', 'countedCents', 'monthlyTarget', 'dailyNeeded']) {
    assert.ok(!raw.includes(secret), `직원 응답에 ${secret}`);
  }
  const st = normalize(r.json.state);
  assert.equal(st.fixedCosts.length, 0);
  assert.equal(st.cash.length, 0);
  assert.ok(st.ingredients.every((i) => i.purchases.length === 0));
  assert.deepEqual(st.settings.labor, {});
  const c = monthCountdown(st, '2026-12-14');
  // 사장 숫자(고정비·매입·매출)는 0. 직원 기기에 남는 것은 본인 근무 시간뿐이고, 실제 시급·계수는 없어서 공개된 법정 최저로만 셈해진다
  assert.equal(c.parts.fixedCents, 0);
  assert.equal(c.parts.purchasesCents, 0);
  assert.equal(c.currentRevenue, 0);
  assert.equal(c.parts.laborCents, Math.round(6 * 13.9 * 100));
  assert.notEqual(c.parts.laborCents, ownerView.parts.laborCents);
  assert.equal(ownerView.parts.laborCents, Math.round(6 * 17.35 * 1.23 * 100));
});
