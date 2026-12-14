// 직원에게 가는 상태(P8)는 필드 허용 목록으로만 만든다.
// 1) 사장 민감 데이터가 직원 응답에 없다. 2) 스키마에 새 필드가 생겨도(여기서는 모든 객체에 끼워 넣어 흉내) 직원에게 가지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../app/src/store/schema.js';
import { buildDemo } from '../../app/src/demo/demo.js';
import { staffProjection, projectForStaff } from '../src/perm.js';

const TODAY = '2026-12-12';

function richState() {
  const s = normalize(buildDemo(TODAY));
  const staff = s.team.filter((m) => m.role === 'staff');
  const [me, other] = staff;
  const owner = s.team.find((m) => m.role === 'owner') || { id: 'owner', name: '사장' };
  s.advisor = { brief: 'SECRET_ADVISOR', at: TODAY, key: 'k', unverified: ['SECRET_UNVERIFIED'] };
  s.chat = [{ role: 'user', text: 'SECRET_CHAT', at: TODAY }, { role: 'ai', text: 'SECRET_CHAT_REPLY', at: TODAY }];
  s.inbox = [
    { id: 'ib1', kind: 'note', text: 'SECRET_OWNER_INBOX', by: owner.name, role: 'owner', priceCents: 1234 },
    { id: 'ib2', kind: 'note', text: '내가 남긴 메모', by: me.name, role: 'staff', priceCents: 999, unitDef: { amount: 1, unit: 'kg' } },
  ];
  s.swaps = [
    { id: 'sw1', slotId: 'sl1', kind: 'sick', from: other.id, by: other.name, status: 'asked', reason: 'sick', note: 'SECRET_OTHER_SICK_NOTE', at: TODAY },
    { id: 'sw2', slotId: 'sl2', kind: 'give', from: me.id, by: me.name, status: 'asked', reason: 'personal', note: '내 사정', at: TODAY },
  ];
  s.leaves = [
    { id: 'lv1', memberId: other.id, from: TODAY, to: TODAY, note: 'SECRET_OTHER_LEAVE', status: 'asked', at: TODAY },
    { id: 'lv2', memberId: me.id, from: TODAY, to: TODAY, note: '내 휴가', status: 'asked', at: TODAY },
  ];
  s.availability = { [other.id]: { no: [1], note: 'SECRET_OTHER_AVAIL' }, [me.id]: { no: [2], note: '화요일 수업' } };
  s.cash = [{ id: 'cs1', day: TODAY, at: TODAY, by: owner.name, countedCents: 777777, zCents: 888888 }];
  s.fixedCosts = [{ id: 'f1', name: 'SECRET_RENT', monthlyCents: 250000, source: 'receipt' }];
  s.ingredients[0].purchases.push({ id: 'pz', date: TODAY, grossCents: 654321, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt', note: 'SECRET_SUPPLIER' });
  s.menus[0].priceCents = 1290;
  s.profile.taxId = 'SECRET_TAXID';
  s.team = s.team.map((m) => (m.id === other.id ? { ...m, minijob: true } : m));
  s.agentRuns = [{ agent: 'brief', key: 'k', day: TODAY, at: TODAY, title: 'SECRET_AGENT', lines: ['SECRET_AGENT_LINE'], findings: [], meta: {}, fb: {}, cards: [], acted: {} }];
  s.aiLog = [{ at: TODAY, task: 'SECRET_AILOG', ms: 1, ok: true, codes: [] }];
  s.captureLog = [
    { id: 'cl1', at: TODAY, actor: other.id, by: other.name, kind: 'voice', transcript: 'SECRET_OTHER_SPEECH', counts: { proposals: 1, inbox: 0, handover: 0 } },
    { id: 'cl2', at: TODAY, actor: me.id, by: me.name, kind: 'voice', transcript: '우유 1리터 남음', counts: { proposals: 1, inbox: 0, handover: 0 } },
  ];
  s.proposals = [
    { id: 'pr_other0001', intentType: 'purchase', source: 'photo', actor: other.id, actorRole: 'staff', payload: { name: 'SECRET_OTHER_PROPOSAL', qty: 1, unit: 'kg', grossCents: 4242, vatRate: 0.07, date: TODAY }, engineCheck: { status: 'ok', flags: [] }, status: 'pending' },
    { id: 'pr_mine00001', intentType: 'stock', source: 'voice', actor: me.id, actorRole: 'staff', payload: { name: '우유', qty: 2, unit: 'l' }, engineCheck: { status: 'ok', flags: [] }, status: 'approved' },
  ];
  return { s: normalize(s), me, other };
}

const member = (me) => ({ role: 'staff', member_key: me.id, name: me.name, delegated: [] });

test('사장 민감 데이터는 직원 응답에 없다 (결근 사유·휴가 메모·참모·대화·사장 남기기·돈)', () => {
  const { s, me } = richState();
  const out = staffProjection(s, member(me));
  const json = JSON.stringify(out);
  for (const secret of ['SECRET_OTHER_SPEECH', 'SECRET_OTHER_PROPOSAL', '4242', 'SECRET_ADVISOR', 'SECRET_UNVERIFIED', 'SECRET_CHAT', 'SECRET_OWNER_INBOX', 'SECRET_OTHER_SICK_NOTE', 'SECRET_OTHER_LEAVE', 'SECRET_OTHER_AVAIL', 'SECRET_RENT', 'SECRET_SUPPLIER', 'SECRET_TAXID', 'SECRET_AGENT', 'SECRET_AILOG', '777777', '888888', '654321']) {
    assert.ok(!json.includes(secret), `직원 응답에 ${secret}`);
  }
  for (const k of ['advisor', 'chat', 'cash', 'fixedCosts', 'agentRuns', 'aiLog', 'intake', 'tasks', 'taxSteps', 'adminRefs', 'adminPrep', 'orders', 'log', 'waste']) {
    assert.equal(out[k], undefined, `직원 응답에 ${k}`);
  }
  // 다른 사람의 결근 요청은 보이되 사유는 비어 있다
  const sick = out.swaps.find((w) => w.id === 'sw1');
  assert.equal(sick.reason, '');
  assert.equal(sick.note, '');
  assert.equal(out.swaps.find((w) => w.id === 'sw2').note, '내 사정');
  assert.deepEqual(out.leaves.map((l) => l.id), ['lv2']);
  assert.deepEqual(Object.keys(out.availability), [me.id]);
  assert.deepEqual(out.inbox.map((e) => e.id), ['ib2']);
  assert.deepEqual(out.proposals.map((p) => p.id), ['pr_mine00001']);
  assert.deepEqual(out.captureLog.map((c) => c.transcript), ['우유 1리터 남음']);
  assert.equal(out.inbox[0].priceCents, null);
  assert.ok(out.team.every((m) => m.minijob === undefined));
  assert.ok(out.menus.every((m) => m.priceCents === null));
  assert.ok(out.ingredients.every((i) => i.purchases.length === 0));
});

// 모든 객체(배열 안 포함)에 처음 보는 필드를 끼워 넣는다 = 누가 스키마에 새 필드를 더한 상황
function plant(x, depth = 0) {
  if (depth > 12 || x === null || typeof x !== 'object') return x;
  if (Array.isArray(x)) return x.map((v) => plant(v, depth + 1));
  const o = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plant(v, depth + 1)]));
  o.newSecretField = 'LEAK_NEW_FIELD';
  return o;
}

test('스키마에 새 필드가 생겨도 허용 목록에 적기 전까지 직원에게 가지 않는다', () => {
  const { s, me } = richState();
  const planted = plant(s);
  planted.newTopLevel = { secret: 'LEAK_NEW_TOP' };
  for (const delegated of [[], ['marketing']]) {
    const out = projectForStaff(planted, { ...member(me), delegated });
    const json = JSON.stringify(out);
    assert.ok(!json.includes('LEAK_NEW_FIELD'), `마케팅=${delegated.length > 0}: 새 필드가 새어 나감`);
    assert.ok(!json.includes('LEAK_NEW_TOP'));
  }
});

test('직원 응답의 최상위 칸은 정해진 것뿐', () => {
  const { s, me } = richState();
  const out = staffProjection(s, member(me));
  assert.deepEqual(Object.keys(out).sort(), ['availability', 'captureLog', 'coverRequests', 'events', 'floorMap', 'guestReviews', 'handovers', 'hygiene', 'ideas', 'inbox', 'ingredients', 'leaves', 'menus', 'notes', 'photoPosts', 'posts', 'profile', 'proposals', 'rhythm', 'sample', 'settings', 'shiftPlan', 'shifts', 'stock', 'swaps', 'team', 'v'].sort());
});
