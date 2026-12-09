// 알림 P10: 결정이 필요한 것만, 피크엔 급한 것만 바로, 내용 없는 푸시
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliverAfter, localParts, noticesFromOp, noticesFromSave, pushTo } from '../src/notify.js';

const st = { settings: { peak: [[12, 14], [18, 21]] }, team: [{ id: 'own', name: '루크', role: 'owner' }, { id: 'mia', name: 'Mia', role: 'staff' }] };

test('베를린 시각 (겨울 UTC+1)', () => {
  assert.deepEqual(localParts('2026-12-10T11:30:00.000Z'), { day: '2026-12-10', hour: 12, minute: 30 });
});

test('P10: 피크 중 보통 알림은 피크 끝(14시)까지 대기, 급한 것은 바로', () => {
  const at = '2026-12-10T11:30:00.000Z'; // 베를린 12:30
  assert.equal(deliverAfter(st, false, at), '2026-12-10T13:00:00.000Z'); // 베를린 14:00
  assert.equal(deliverAfter(st, true, at), at);
  assert.equal(deliverAfter(st, false, '2026-12-10T09:00:00.000Z'), '2026-12-10T09:00:00.000Z'); // 10시: 피크 아님
});

test('직원 요청 → 사장에게, 아파서 빠짐은 급함, 사장 동작은 알림 없음', () => {
  const who = { key: 'mia', name: 'Mia', role: 'staff', at: 'x' };
  const a = noticesFromOp(st, { type: 'leave.ask', args: { from: '2026-12-28', to: '2026-12-29' }, who });
  assert.deepEqual(a.map((n) => [n.to, n.urgent]), [['own', false]]);
  const b = noticesFromOp(st, { type: 'swap.ask', args: { kind: 'sick' }, who });
  assert.equal(b[0].urgent, true);
  assert.equal(noticesFromOp(st, { type: 'hygiene.add', args: {}, who }).length, 0);
  assert.equal(noticesFromOp(st, { type: 'leave.ask', args: { from: 'a', to: 'a' }, who: { ...who, role: 'owner' } }).length, 0);
});

test('사장 결정 → 그 직원에게 (사유·메모는 싣지 않음)', () => {
  const before = { leaves: [{ id: 'l1', memberId: 'mia', from: '2026-12-28', to: '2026-12-29', status: 'asked', note: '병원' }], swaps: [] };
  const after = { leaves: [{ ...before.leaves[0], status: 'approved' }], swaps: [] };
  const n = noticesFromSave(before, after);
  assert.equal(n.length, 1);
  assert.equal(n[0].to, 'mia');
  assert.ok(!JSON.stringify(n).includes('병원'));
});

test('VAPID: 내용 없는 푸시, 서명이 공개 키로 검증된다', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', k.publicKey)).toString('base64url');
  const env = { VAPID_PUBLIC: pub, VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)) };
  let seen;
  const st2 = await pushTo(env, 'https://fcm.googleapis.com/fcm/send/abc', async (url, init) => { seen = init; return new Response(null, { status: 201 }); });
  assert.equal(st2, 201);
  assert.equal(seen.body, undefined);
  const m = seen.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(m[2], pub);
  const [h, b, s] = m[1].split('.');
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${b}`));
  assert.ok(ok);
});

test('VAPID 열쇠는 비밀값이 없으면 서버가 한 번 만들어 DB에 둔다', async () => {
  const { makeDb } = await import('./d1shim.js');
  const { getVapid } = await import('../src/notify.js');
  const db = makeDb();
  const a = await getVapid({}, db);
  const b = await getVapid({}, db);
  assert.equal(a.pub, b.pub);
  assert.equal(Buffer.from(a.pub, 'base64url').length, 65);
});
