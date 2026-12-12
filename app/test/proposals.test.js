// 통합 제안: 엔진 검사 · 경로(바로 반영 | 승인 대기) · 사장 결정
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { checkProposal, routeProposal, createProposal, decideProposal, pendingAll, normalizeProposal, INTENTS } from '../src/core/proposals.js';

function shop() {
  const s = emptyState();
  s.team = [{ id: 'mb_own', name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff' }, { id: 'mb_jo', name: 'Jonas', role: 'staff' }];
  s.ingredients = [{ id: 'ing1', name: '버터', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 100, packUnit: 'g', source: 'receipt' }] }];
  s.shiftPlan = { tpl: [], need: {}, slots: [{ id: 'sl1', day: '2026-12-20', start: '10:00', end: '16:00', memberId: 'mb_mia' }] };
  s.guestReviews = [{ id: 'rv1', at: '2026-12-01', text: 'Sehr lecker', platform: 'google', status: 'new' }];
  return normalize(s);
}
const staff = { key: 'mb_mia', name: 'Mia', role: 'staff', at: '2026-12-12T10:00:00.000Z' };
const owner = { key: 'mb_own', name: '루크', role: 'owner', at: '2026-12-12T11:00:00.000Z' };

test('경로 표: 돈·바깥 발신·근무 변경은 언제나 대기, 재고·위생만 직원·사장 바로 반영', () => {
  const ok = { status: 'ok', flags: [] };
  for (const intentType of ['purchase', 'order_draft', 'review_reply', 'shift_change']) {
    for (const actorRole of ['staff', 'owner', 'agent']) assert.equal(routeProposal({ actorRole, source: 'photo', intentType, engineCheck: ok }), 'pending', `${intentType}/${actorRole}`);
  }
  for (const intentType of ['stock', 'hygiene']) {
    assert.equal(routeProposal({ actorRole: 'staff', source: 'voice', intentType, engineCheck: ok }), 'apply');
    assert.equal(routeProposal({ actorRole: 'owner', source: 'photo', intentType, engineCheck: { status: 'warn', flags: ['x'] } }), 'apply');
    assert.equal(routeProposal({ actorRole: 'staff', source: 'agent', intentType, engineCheck: ok }), 'pending');
    assert.equal(routeProposal({ actorRole: 'staff', source: 'photo', intentType, engineCheck: { status: 'error', flags: ['bad:qty'] } }), 'pending');
    // 서버의 직원 동작 목록에 짝이 없으면 바로 반영하지 않는다
    assert.equal(routeProposal({ actorRole: 'staff', source: 'photo', intentType, engineCheck: ok }, () => false), 'pending');
  }
  assert.deepEqual(INTENTS, ['purchase', 'stock', 'order_draft', 'review_reply', 'shift_change', 'hygiene']);
});

test('엔진 검사: 빠진 칸은 오류, 처음 보는 재료·단가 급변·온도 이탈은 경고', () => {
  const s = shop();
  assert.deepEqual(checkProposal(s, 'purchase', { ingredientId: 'ing1', qty: 100, unit: 'g', grossCents: 107, vatRate: 0.07, date: '2026-12-12' }), { status: 'ok', flags: [] });
  assert.ok(checkProposal(s, 'purchase', { ingredientId: 'ing1', qty: 100, unit: 'g', grossCents: 214, vatRate: 0.07, date: '2026-12-12' }).flags.includes('price-jump'));
  assert.deepEqual(checkProposal(s, 'purchase', { name: '', qty: 0, unit: 'zz' }).status, 'error');
  assert.ok(checkProposal(s, 'stock', { name: '오트밀크', qty: 2, unit: 'l' }).flags.includes('new-ingredient'));
  assert.equal(checkProposal(s, 'hygiene', { device: '냉동고', kind: 'freezer', temp: -12 }).flags[0], 'temp-out-no-action');
  assert.equal(checkProposal(s, 'hygiene', { device: '냉장고', kind: 'fridge', temp: 99 }).status, 'error');
  assert.equal(checkProposal(s, 'review_reply', { reviewId: 'nope', text: 'Danke' }).status, 'error');
  assert.equal(checkProposal(s, 'shift_change', { slotId: 'sl1', kind: 'swap', to: 'mb_x' }).status, 'error');
  assert.equal(checkProposal(s, 'order_draft', { lines: [] }).status, 'error');
});

test('모르는 칸은 버린다 (payload 허용 목록)', () => {
  const p = normalizeProposal({ intentType: 'stock', payload: { ingredientId: 'ing1', qty: 1, unit: 'kg', price: 999, evil: '<script>' }, status: 'approved', actorRole: 'nope', engineCheck: {} });
  assert.deepEqual(Object.keys(p.payload).sort(), ['ingredientId', 'name', 'qty', 'unit']);
  assert.equal(p.actorRole, 'staff');
  assert.equal(p.engineCheck.status, 'error'); // 검사 결과가 없으면 오류로 본다
  assert.equal(normalizeProposal({ intentType: 'pay_out' }), null);
});

test('사장 결정: 승인하면 그때 반영(구입은 세전 포함), 거절하면 그대로, 엔진 오류는 승인 불가', () => {
  let s = shop();
  const r = createProposal(s, { source: 'photo', intentType: 'purchase', payload: { ingredientId: 'ing1', qty: 100, unit: 'g', grossCents: 107, netCents: 100, vatRate: 0.07, date: '2026-12-12', supplier: 'Großmarkt' }, evidenceId: 'ev_abcdefgh12' }, staff);
  assert.equal(r.mode, 'pending');
  s = normalize(r.state);
  assert.equal(s.ingredients[0].purchases.length, 1);
  assert.equal(pendingAll(s).length, 1);
  const d = decideProposal(s, r.proposal.id, { ok: true, by: '루크', at: owner.at });
  assert.ok(d.changed);
  s = normalize(d.state);
  const pur = s.ingredients[0].purchases.at(-1);
  assert.deepEqual([pur.grossAmount, pur.netAmount, pur.vatAmount, pur.doc, pur.source, pur.entryType], [107, 100, 7, 'ev_abcdefgh12', 'receipt', 'purchase']);
  assert.equal(s.proposals[0].status, 'approved');
  assert.equal(s.proposals[0].decidedBy, '루크');
  assert.equal(decideProposal(s, r.proposal.id, { ok: true, by: '루크', at: owner.at }).changed, false); // 두 번 승인 안 됨
  // 엔진 오류가 있는 제안은 승인 버튼이 먹지 않는다
  const bad = createProposal(s, { source: 'agent', intentType: 'review_reply', payload: { reviewId: 'nope', text: 'x' } }, owner);
  assert.equal(decideProposal(normalize(bad.state), bad.proposal.id, { ok: true, by: '루크', at: owner.at }).reason, 'engine-error');
  const no = decideProposal(normalize(bad.state), bad.proposal.id, { ok: false, by: '루크', at: owner.at });
  assert.equal(normalize(no.state).proposals.at(-1).status, 'rejected');
});

test('사장 결정: 근무 변경 승인은 근무표를 바꾸고 기록을 남긴다 · 리뷰 답글은 문장만 확정', () => {
  let s = shop();
  const r = createProposal(s, { source: 'voice', intentType: 'shift_change', payload: { slotId: 'sl1', kind: 'swap', to: 'mb_jo', note: '시험' } }, staff);
  s = normalize(decideProposal(normalize(r.state), r.proposal.id, { ok: true, by: '루크', at: owner.at }).state);
  assert.equal(s.shiftPlan.slots[0].memberId, 'mb_jo');
  assert.equal(s.swaps.at(-1).status, 'approved');
  assert.equal(s.swaps.at(-1).from, 'mb_mia');
  const rr = createProposal(s, { source: 'agent', intentType: 'review_reply', payload: { reviewId: 'rv1', text: 'Vielen Dank!' } }, owner);
  s = normalize(decideProposal(normalize(rr.state), rr.proposal.id, { ok: true, by: '루크', at: owner.at }).state);
  assert.equal(s.guestReviews[0].reply, 'Vielen Dank!');
  assert.equal(s.guestReviews[0].status, 'new'); // 올리는 건 사장이 플랫폼에서
});

test('승인 탭: 대기 제안은 카드로, 엔진 오류면 승인 버튼이 없다', async () => {
  const { approvalItems } = await import('../src/ui/views/v6.js');
  let s = shop();
  s.profile.shopName = '테스트'; s.settings.activeMember = 'mb_own';
  s = normalize(createProposal(s, { source: 'photo', intentType: 'purchase', payload: { ingredientId: 'ing1', qty: 100, unit: 'g', grossCents: 107, vatRate: 0.07, date: '2026-12-12' } }, staff).state);
  s = normalize(createProposal(s, { source: 'agent', intentType: 'review_reply', payload: { reviewId: 'nope', text: 'x' } }, owner).state);
  const items = approvalItems({ state: s, today: '2026-12-12', ui: {} }).filter((x) => x.key.startsWith('pr:'));
  assert.equal(items.length, 2);
  const buy = items.find((x) => x.kind === '영수증');
  assert.match(buy.html, /data-act="prop-ok"/);
  assert.match(buy.html, /엔진 검산 통과/);
  assert.equal(buy.flag, false); // 맞으면 노랗지 않다
  assert.match(buy.html, /data-act="prop-edit"/);
  assert.match(buy.title, /버터 100 g · 1,07/);
  const bad = items.find((x) => x.kind === '마케팅');
  assert.doesNotMatch(bad.html, /data-act="prop-ok"/);
  assert.match(bad.html, /리뷰를 찾을 수 없음/);
  assert.equal(bad.flag, true);
});

test('승인 탭: 말로 남긴 것(규칙 해석)도 확인 카드로 보인다', async () => {
  const { approvalItems } = await import('../src/ui/views/v6.js');
  const s = shop();
  s.settings.activeMember = 'mb_own';
  s.inbox = [{ id: 'ib1', kind: 'note', text: '오늘 마감 인원 두 명이 모자라', by: '루크', role: 'owner' }];
  const it = approvalItems({ state: normalize(s), today: '2026-12-12', ui: {} }).find((x) => x.key === 'inbox');
  assert.ok(it);
  assert.match(it.html, /오늘 마감 인원 두 명이 모자라/);
  assert.match(it.html, /href="#now"/);
});

test('숫자 상식 검사: 평소 양(같은 단위로 산 양) 10배 초과면 경고 + 바로 반영 안 함, 처음 보는 재료는 판단 안 함', () => {
  const s = shop(); // 버터 100 g 단위로 삼
  const big = checkProposal(s, 'stock', { ingredientId: 'ing1', qty: 1500, unit: 'g' });
  assert.ok(big.flags.includes('qty-implausible'));
  assert.equal(routeProposal({ actorRole: 'staff', source: 'voice', intentType: 'stock', engineCheck: big }), 'pending');
  assert.ok(!checkProposal(s, 'stock', { ingredientId: 'ing1', qty: 900, unit: 'g' }).flags.includes('qty-implausible'));
  assert.ok(!checkProposal(s, 'stock', { name: '새 재료', qty: 9999, unit: 'g' }).flags.includes('qty-implausible'));
  assert.ok(checkProposal(s, 'order_draft', { lines: [{ ingredientId: 'ing1', qty: 5000, unit: 'g' }] }).flags.includes('qty-implausible'));
  assert.ok(checkProposal(s, 'purchase', { ingredientId: 'ing1', qty: 2000, unit: 'g', grossCents: 2140, vatRate: 0.07, date: '2026-12-12' }).flags.includes('qty-implausible'));
});

test('승인 카드: 말에서 나온 제안에는 무엇으로 들렸는지 보인다', async () => {
  const { approvalItems } = await import('../src/ui/views/v6.js');
  let s = shop();
  s.settings.activeMember = 'mb_own';
  const r = createProposal(s, { source: 'voice', intentType: 'order_draft', payload: { supplier: 'Großmarkt', lines: [{ ingredientId: 'ing1', qty: 200, unit: 'g' }] }, group: 'cp_abc' }, staff);
  s = normalize({ ...r.state, captureLog: [{ id: 'cl', at: staff.at, actor: 'mb_mia', kind: 'voice', transcript: 'Butter 200 Gramm bestellen', group: 'cp_abc', counts: { proposals: 1, inbox: 0, handover: 0 } }] });
  const it = approvalItems({ state: s, today: '2026-12-12', ui: {} }).find((x) => x.key.startsWith('pr:'));
  assert.match(it.html, /들은 말: “Butter 200 Gramm bestellen”/);
});
