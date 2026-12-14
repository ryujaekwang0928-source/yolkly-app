// 7단계: 긴급 대타 1탭 해결사 + 독일 근로시간·미니잡 상한 방어
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { laborRules, LAW, coverCandidates, openCover, respondCover, approveCover, closeCover, coverForMe, coverTally, requestSwap } from '../src/shifts/plan.js';
import { diffToOps } from '../src/store/api.js';

const DAY = '2026-12-16'; // 수요일
function shop() {
  const s = emptyState();
  s.profile.ownerName = '루크';
  s.team = [
    { id: 'mb_owner', name: '루크', role: 'owner' },
    { id: 'mb_mia', name: 'Mia', role: 'staff', minijob: true },
    { id: 'mb_jonas', name: 'Jonas', role: 'staff' },
    { id: 'mb_lena', name: 'Lena', role: 'staff' },
    { id: 'mb_ali', name: 'Ali', role: 'staff' },
  ];
  s.shiftPlan = { tpl: [], need: {}, slots: [{ id: 'sl_eve', day: DAY, start: '16:00', end: '22:00', memberId: 'mb_jonas', open: false }] };
  return normalize(s);
}
// Jonas가 아파서 빠짐 → 빈 근무
const absent = (s) => normalize(requestSwap(s, { slotId: 'sl_eve', kind: 'sick', from: 'mb_jonas', by: 'Jonas', at: '2026-12-16T09:00:00Z', reason: 'sick', note: '열이 나요' }));
const addSlot = (s, x) => normalize({ ...s, shiftPlan: { ...s.shiftPlan, slots: [...s.shiftPlan.slots, { open: false, ...x }] } });

test('기준값: 연도별 (2026 €13,90/€603 · 2027 €14,60/€633), 출처·확인 날짜, 가게가 바꾼 값, 모르는 해는 확인 필요', () => {
  const s = shop();
  assert.deepEqual([laborRules(s, '2026-12-16').wageEur, laborRules(s, '2026-12-16').minijobEur], [13.9, 603]);
  assert.deepEqual([laborRules(s, '2027-01-04').wageEur, laborRules(s, '2027-01-04').minijobEur], [14.6, 633]);
  assert.equal(laborRules(s, '2027-01-04').restH, 11);
  const r28 = laborRules(s, '2028-02-01');
  assert.equal(r28.stale, true); assert.equal(r28.lawYear, 2027);
  assert.match(LAW.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(LAW.sources.every((x) => x.url.startsWith('https://')) && LAW.sources.some((x) => /arbzg/.test(x.url)) && LAW.sources.some((x) => /rentenversicherung/.test(x.url)));
  const custom = normalize({ ...s, settings: { ...s.settings, labor: { restH: 10, minijobEur: 650, wageEur: 99, dayMaxH: 'x' } } });
  assert.deepEqual(custom.settings.labor, { restH: 10, minijobEur: 650 }); // 범위 밖·숫자 아님은 버림
  assert.equal(laborRules(custom, DAY).restH, 10);
  assert.equal(laborRules(custom, DAY).minijobEur, 650);
});

test('후보 거르기: 11시간 휴식 미만 제외 (근무표·실제 출퇴근 기록 둘 다), 겹침·안 되는 요일·휴가 제외, 결근자·사장 제외', () => {
  let s = absent(shop());
  // Lena: 다음 날 06:00 오픈 → 22:00 끝나고 8시간 휴식 → 제외
  s = addSlot(s, { id: 'sl_l', day: '2026-12-17', start: '06:00', end: '12:00', memberId: 'mb_lena' });
  // Ali: 같은 날 06:00~10:30 근무 → 쉬는 시간 5,5시간 → 제외 / 하루 합계 10,5시간이기도
  s = addSlot(s, { id: 'sl_a', day: DAY, start: '06:00', end: '10:30', memberId: 'mb_ali' });
  const slot = s.shiftPlan.slots.find((x) => x.id === 'sl_eve');
  const c = coverCandidates(s, slot, { now: '2026-12-16T10:00:00Z' });
  assert.deepEqual(c.map((x) => x.id).sort(), ['mb_ali', 'mb_lena', 'mb_mia']); // 결근한 Jonas·사장은 아예 없음
  const lena = c.find((x) => x.id === 'mb_lena');
  assert.equal(lena.ok, false);
  assert.equal(lena.blocks[0].rule, 'rest'); assert.equal(lena.blocks[0].hours, 8);
  const ali = c.find((x) => x.id === 'mb_ali');
  assert.ok(ali.blocks.some((b) => b.rule === 'rest' && b.hours === 5.5));
  assert.ok(ali.blocks.some((b) => b.rule === 'day')); // 10,5시간 > 10
  assert.equal(c.find((x) => x.id === 'mb_mia').ok, true);
  // 경계: 정확히 11시간이면 통과 (다음 날 09:00 시작)
  const s2 = addSlot(absent(shop()), { id: 'sl_l2', day: '2026-12-17', start: '09:00', end: '13:00', memberId: 'mb_lena' });
  assert.equal(coverCandidates(s2, slot, {}).find((x) => x.id === 'mb_lena').ok, true);
  // 실제 출퇴근 기록: Lena가 새벽 근무를 15:00(베를린)까지 함 → 16:00 시작은 1시간 휴식 → 제외
  const s3 = normalize({ ...absent(shop()), shifts: [{ id: 'sh1', memberId: 'mb_lena', name: 'Lena', role: 'staff', start: '2026-12-16T05:00:00Z', end: '2026-12-16T14:00:00Z' }] });
  assert.equal(coverCandidates(s3, slot, {}).find((x) => x.id === 'mb_lena').blocks[0].rule, 'rest');
  // 겹침 · 안 되는 요일 · 휴가
  let s4 = addSlot(absent(shop()), { id: 'sl_b', day: DAY, start: '18:00', end: '23:00', memberId: 'mb_ali' });
  s4 = normalize({ ...s4, availability: { mb_lena: { no: [2], note: '' } }, leaves: [{ id: 'lv', memberId: 'mb_mia', from: DAY, to: DAY, status: 'approved' }] });
  const c4 = coverCandidates(s4, slot, {});
  assert.equal(c4.find((x) => x.id === 'mb_ali').blocks[0].rule, 'busy');
  assert.equal(c4.find((x) => x.id === 'mb_lena').blocks[0].rule, 'avail');
  assert.equal(c4.find((x) => x.id === 'mb_mia').blocks[0].rule, 'leave');
});

test('미니잡 월 상한 방어: 이달 예정 시간 + 이 근무 × 시급 > 상한이면 제외, 가까우면 경고 (사람별 시급·가게 상한 반영)', () => {
  let s = absent(shop());
  // Mia(미니잡): 12월에 이미 38시간 예정. 2026 기준 €13,90 · €603 → 38+6 = 44시간 × 13,90 = €611,60 > €603 → 제외
  for (let i = 0; i < 10; i += 1) s = addSlot(s, { id: `m${i}`, day: `2026-12-${String(i + 1).padStart(2, '0')}`, start: '10:00', end: '13:48', memberId: 'mb_mia' }); // 10 × 3,8시간 = 38시간
  const slot = s.shiftPlan.slots.find((x) => x.id === 'sl_eve');
  const mia = coverCandidates(s, slot, {}).find((x) => x.id === 'mb_mia');
  assert.equal(mia.ok, false);
  assert.equal(mia.blocks[0].rule, 'minijob');
  assert.equal(mia.month.total, 44); assert.ok(Math.abs(mia.month.pay - 611.6) < 1e-9);
  assert.match(mia.blocks[0].text, /€611,60 > 상한 €603,00/);
  // 다른 달(1월) 근무는 세지 않는다
  const sJan = addSlot(absent(shop()), { id: 'j1', day: '2027-01-02', start: '08:00', end: '20:00', memberId: 'mb_mia' });
  assert.equal(coverCandidates(sJan, slot, {}).find((x) => x.id === 'mb_mia').ok, true);
  // 가게가 상한을 올리면 (예: €700) 경고만
  const sUp = normalize({ ...s, settings: { ...s.settings, labor: { minijobEur: 650 } } });
  const m2 = coverCandidates(sUp, slot, {}).find((x) => x.id === 'mb_mia');
  assert.equal(m2.ok, true); assert.equal(m2.warns[0].rule, 'minijob-near');
  // 시급이 더 높은 미니잡 (€15) → 더 빨리 상한
  const sW = normalize({ ...absent(shop()), team: shop().team.map((m) => (m.id === 'mb_mia' ? { ...m, wageEur: 15 } : m)) });
  let sW2 = sW; for (let i = 0; i < 12; i += 1) sW2 = addSlot(sW2, { id: `w${i}`, day: `2026-12-${String(i + 1).padStart(2, '0')}`, start: '10:00', end: '13:00', memberId: 'mb_mia' }); // 36시간
  assert.equal(coverCandidates(sW2, slot, {}).find((x) => x.id === 'mb_mia').ok, false); // (36+6) × €15 = €630 > €603
  const sMin = normalize({ ...sW2, team: sW2.team.map((m) => (m.id === 'mb_mia' ? { id: m.id, name: m.name, role: m.role, minijob: true } : m)) });
  assert.equal(coverCandidates(sMin, slot, {}).find((x) => x.id === 'mb_mia').ok, true); // 최저임금 €13,90 이면 €583,80
});

test('요청·응답·승인: 걸러진 사람에게만 묻고, 승인하면 근무 교체·다른 요청 닫힘·결근 요청 승인됨, 두 번 승인은 막힘', () => {
  let s = addSlot(absent(shop()), { id: 'sl_l', day: '2026-12-17', start: '06:00', end: '12:00', memberId: 'mb_lena' }); // Lena는 휴식 부족
  const r = openCover(s, { slotId: 'sl_eve', at: '2026-12-16T09:05:00Z', by: '루크' });
  assert.deepEqual(r.request.targetMemberKeys.sort(), ['mb_ali', 'mb_mia']);
  assert.equal(r.request.swapId !== '', true);
  assert.ok(!JSON.stringify(r.request).includes('열이 나요') && !JSON.stringify(r.request).includes('sick')); // 사유는 요청에 없다
  s = normalize(r.state);
  assert.equal(openCover(s, { slotId: 'sl_eve', at: 'x' }).existed, true); // 같은 근무에 두 번 열지 않음
  assert.throws(() => respondCover(s, r.request.id, { memberKey: 'mb_lena', answer: 'available', at: 'x' }), (e) => e.code === 'not-asked');
  s = normalize(respondCover(s, r.request.id, { memberKey: 'mb_ali', answer: 'declined', at: '2026-12-16T09:10:00Z' }));
  s = normalize(respondCover(s, r.request.id, { memberKey: 'mb_mia', answer: 'available', at: '2026-12-16T09:11:00Z' }));
  assert.deepEqual(coverTally(s.coverRequests[0]), { available: 1, declined: 1, waiting: 0 });
  assert.throws(() => approveCover(s, r.request.id, { memberKey: 'mb_ali', at: 'x' }), (e) => e.code === 'not-available');
  const done = normalize(approveCover(s, r.request.id, { memberKey: 'mb_mia', at: '2026-12-16T09:12:00Z' }));
  const slot = done.shiftPlan.slots.find((x) => x.id === 'sl_eve');
  assert.deepEqual([slot.memberId, slot.open], ['mb_mia', false]); // 근무표(=근무시간 기록 기준)도 Mia
  assert.equal(done.coverRequests[0].status, 'approved'); assert.equal(done.coverRequests[0].approvedKey, 'mb_mia');
  const sw = done.swaps.find((w) => w.kind === 'sick');
  assert.deepEqual([sw.status, sw.taker], ['approved', 'mb_mia']);
  assert.throws(() => approveCover(done, r.request.id, { memberKey: 'mb_mia', at: 'y' }), (e) => e.code === 'closed'); // 두 번 승인 막힘
  assert.throws(() => respondCover(done, r.request.id, { memberKey: 'mb_ali', answer: 'available', at: 'y' }), (e) => e.code === 'closed');
  // 같은 근무의 다른 열린 요청은 닫힌다
  const two = normalize({ ...s, coverRequests: [...s.coverRequests, { ...s.coverRequests[0], id: 'cv_other', responses: {} }] });
  assert.equal(normalize(approveCover(two, r.request.id, { memberKey: 'mb_mia', at: 'z' })).coverRequests.find((c) => c.id === 'cv_other').status, 'closed');
  // 응답 뒤 근무표가 바뀌어 규칙에 걸리면 승인 순간 막힌다
  const late = addSlot(s, { id: 'sl_m', day: '2026-12-17', start: '07:00', end: '12:00', memberId: 'mb_mia' });
  assert.throws(() => approveCover(late, r.request.id, { memberKey: 'mb_mia', at: 'z' }), (e) => e.code === 'blocked' && e.blocks[0].rule === 'rest');
  // 다른 사람이 이미 채운 근무
  const taken = normalize({ ...s, shiftPlan: { ...s.shiftPlan, slots: s.shiftPlan.slots.map((x) => (x.id === 'sl_eve' ? { ...x, open: false, memberId: 'mb_ali' } : x)) } });
  assert.throws(() => approveCover(taken, r.request.id, { memberKey: 'mb_mia', at: 'z' }), (e) => e.code === 'slot-taken');
  // 닫기
  assert.equal(closeCover(s, r.request.id, { at: 'z' }).coverRequests[0].status, 'closed');
  // 아무도 없으면 보내지 않는다
  const none = normalize({ ...absent(shop()), team: shop().team.filter((m) => ['mb_owner', 'mb_jonas'].includes(m.id)) });
  assert.throws(() => openCover(none, { slotId: 'sl_eve', at: 'x' }), (e) => e.code === 'no-candidates');
});

test('직원 1탭 응답: 내 답 칸만 바뀌고 서버 동작은 cover.respond 하나 · normalize는 물어보지 않은 사람·이상한 답을 버림', () => {
  let s = absent(shop());
  const r = openCover(s, { slotId: 'sl_eve', at: '2026-12-16T09:05:00Z' });
  s = normalize(r.state);
  const next = respondCover(s, r.request.id, { memberKey: 'mb_mia', answer: 'available', at: 'x' });
  const { ops } = diffToOps(s, next, 'mb_mia');
  assert.deepEqual(ops, [{ type: 'cover.respond', args: { ref: r.request.id, answer: 'available' } }]);
  assert.equal(coverForMe(next, 'mb_mia', DAY).length, 1);
  assert.equal(coverForMe(next, 'mb_lena', DAY).length, 1 * 0 + (r.request.targetMemberKeys.includes('mb_lena') ? 1 : 0));
  const dirty = normalize({ ...next, coverRequests: [{ ...next.coverRequests[0], responses: { mb_mia: 'available', mb_x: 'available', mb_ali: 'maybe' }, reason: 'sick', note: '열이 나요' }] });
  assert.deepEqual(dirty.coverRequests[0].responses, { mb_mia: 'available' });
  assert.ok(!('reason' in dirty.coverRequests[0]) && !('note' in dirty.coverRequests[0]));
});
