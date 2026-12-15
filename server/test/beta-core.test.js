// 베타 1차 집중 패치: BETA_CORE_ONLY 메타 · 8단계 메일 유지 · Z-Bon 사장 전용 · 직원 매출 0바이트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState } from '../../app/src/store/schema.js';
import { defaultFloorMap } from '../../app/src/floor/shape.js';
import { betaCoreOnly } from '../src/worker.js';
import { confirmZbon } from '../../app/src/core/zbon.js';

const ORIGIN = 'https://gage.test';
const DEVKEY = 'test-dev-key-1234567890';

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

test('BETA_CORE_ONLY: 값이 없으면 켜짐, "false" 일 때만 꺼짐 · /state meta 로 사장·직원 모두에게', async () => {
  assert.equal(betaCoreOnly({}), true);
  assert.equal(betaCoreOnly({ BETA_CORE_ONLY: 'true' }), true);
  assert.equal(betaCoreOnly({ BETA_CORE_ONLY: ' FALSE ' }), false);
  const on = await setup();
  assert.deepEqual((await on.own.call('GET', `/api/shops/${on.shopId}/state`)).json.meta, { betaCoreOnly: true });
  assert.deepEqual((await on.mia.call('GET', `/api/shops/${on.shopId}/state`)).json.meta, { betaCoreOnly: true });
  const off = await setup({ BETA_CORE_ONLY: 'false' });
  assert.deepEqual((await off.own.call('GET', `/api/shops/${off.shopId}/state`)).json.meta, { betaCoreOnly: false });
});

test('베타 집중 모드여도 백엔드는 그대로: 3D 지도 저장 API 동작 · 8단계 증빙 메일 수신함은 도메인 설정 시 노출', async () => {
  const { own, shopId } = await setup({ INVOICE_EMAIL_DOMAIN: 'belege.yolkly.test' });
  const g = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const fm = defaultFloorMap('restaurant');
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: { ...g.state, floorMap: fm } })).status, 200);
  const mail = await own.call('GET', `/api/shops/${shopId}/mail`);
  assert.equal(mail.json.enabled, true);
  assert.match(mail.json.address, /@belege\.yolkly\.test$/);
  const none = await setup();
  assert.equal((await none.own.call('GET', `/api/shops/${none.shopId}/mail`)).json.enabled, false, '도메인이 없으면 예전처럼 숨김');
});

test('Z-Bon: AI 읽기는 사장만 (직원 403) · 확정한 매출은 직원 /state 에 1바이트도 없다', async () => {
  const { own, mia, shopId } = await setup({ ANTHROPIC_API_KEY: '' });
  const r = await mia.call('POST', `/api/shops/${shopId}/ai`, { task: 'zbon', input: 'x', json: true, images: [] });
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'task');
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'zbon', input: 'x', json: true })).json.error, 'no-ai-key', '사장은 통과 (키가 없을 뿐)');
  const g = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const next = confirmZbon(g.state, { date: '2026-12-14', totalGross: 987654, cashGross: 321098, cardGross: 666556, gross7: 700000, gross19: 287654 }, { at: '2026-12-14T22:00:00Z', by: '루크', evidenceId: 'ev_abcdefgh1234' });
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: next })).status, 200);
  const o = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  const z = o.cash.find((c) => c.zbon);
  assert.deepEqual([z.zCents, z.zbon.cash, z.zbon.card, z.evidenceId], [987654, 321098, 666556, 'ev_abcdefgh1234']);
  const staff = await mia.call('GET', `/api/shops/${shopId}/state`);
  assert.equal('cash' in staff.json.state, false);
  assert.doesNotMatch(staff.text, /zbon|zCents|987654|321098|666556|9876,54|ev_abcdefgh1234/);
  // 직원이 장부(state)를 통째로 쓰는 길은 없다
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: g.version, state: next })).status, 403);
});
