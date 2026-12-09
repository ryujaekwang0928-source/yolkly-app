import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { releaseMember, orphanSlots, validTimes, REASON, weekDays, addSlot, checkSlot, candidates, copyWeek, slotsOf, requestSwap, respondSwap, decideSwap, cancelSwap, incomingFor, pendingApprovals, whatsappText, slotHours, weekHours } from '../src/shifts/plan.js';

const base = () => normalize({ ...emptyState(), profile: { ...emptyState().profile, ownerName: '루크' },
  team: [{ id: 'm1', name: '민지', role: 'staff' }, { id: 'm2', name: 'Jonas', role: 'staff', minijob: true }] });
const T = '2026-12-09'; // 수
const AT = '2026-12-09T10:00:00Z';

test('주: 월요일부터 7일', () => {
  assert.deepEqual(weekDays(T).slice(0, 2), ['2026-12-07', '2026-12-08']);
  assert.equal(weekDays(T, 1)[0], '2026-12-14');
});

test('규칙: 휴식 11시간 · 하루 10시간 · 겹침 · 안 되는 요일', () => {
  let s = base();
  s = addSlot(s, { day: '2026-12-09', start: '16:00', end: '23:00', memberId: 'm1' });
  s = addSlot(s, { day: '2026-12-10', start: '07:00', end: '12:00', memberId: 'm1' });
  const [late, early] = s.shiftPlan.slots;
  assert.ok(checkSlot(s, early).some((w) => w.rule === 'rest' && /8시간/.test(w.text)));
  s = addSlot(s, { day: '2026-12-09', start: '08:00', end: '13:00', memberId: 'm1' });
  assert.ok(checkSlot(s, late).some((w) => w.rule === 'day'), '5+7=12시간');
  assert.ok(checkSlot(s, { ...late, id: 'x', start: '17:00', end: '18:00' }).some((w) => w.rule === 'overlap'));
  s = normalize({ ...s, availability: { m2: { no: [2] } } });
  assert.ok(checkSlot(s, { ...late, id: 'y' }, 'm2').some((w) => w.rule === 'avail'));
  assert.equal(slotHours({ day: T, start: '22:00', end: '02:00' }), 4, '자정 넘는 근무');
});

test('미니잡 한도 경고 (€633 ÷ €14.60 ≈ 43시간)', () => {
  let s = base();
  for (let d = 1; d <= 7; d++) s = addSlot(s, { day: `2026-12-0${d}`, start: '10:00', end: '16:00', memberId: 'm2' });
  const last = s.shiftPlan.slots.at(-1);
  assert.ok(checkSlot(s, { ...last, id: 'n', day: '2026-12-08' }).some((w) => w.rule === 'minijob'), '7×6=42 + 6 = 48');
});

test('지난주 그대로: 날짜만 옮기고 중복은 건너뜀', () => {
  let s = base();
  const last = weekDays(T, -1), cur = weekDays(T);
  s = addSlot(s, { day: last[0], start: '10:00', end: '16:00', memberId: 'm1', label: '오픈' });
  s = addSlot(s, { day: last[4], start: '16:00', end: '22:00', memberId: '' });
  let r = copyWeek(s, last, cur);
  assert.equal(r.n, 2);
  assert.equal(slotsOf(r.state, cur)[0].day, cur[0]);
  r = copyWeek(r.state, last, cur);
  assert.equal(r.n, 0);
});

test('넘기기: 요청 → 동료 받음 → 사장 승인 → 근무 주인 바뀜', () => {
  let s = addSlot(base(), { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' });
  const slot = s.shiftPlan.slots[0];
  s = requestSwap(s, { slotId: slot.id, kind: 'give', from: 'm1', to: null, by: '민지', at: AT });
  assert.equal(incomingFor(s, 'm2').length, 1);
  assert.equal(incomingFor(s, 'm1').length, 0, '자기 요청은 안 보임');
  assert.equal(requestSwap(s, { slotId: slot.id, from: 'm1', by: '민지', at: AT }).swaps.length, 1, '같은 근무 중복 요청 없음');
  s = respondSwap(s, s.swaps[0].id, { memberId: 'm2', accept: true, at: AT });
  assert.equal(pendingApprovals(s).length, 1);
  s = normalize(s);
  s = decideSwap(s, s.swaps[0].id, { ok: true, at: AT });
  assert.equal(s.shiftPlan.slots[0].memberId, 'm2');
  assert.equal(s.swaps[0].status, 'approved');
  assert.match(whatsappText(s, s.swaps[0]), /12\.12\. \(Sa\) 10:00–16:00/);
});

test('결근: 바로 빈 근무, 취소하면 원래대로, 지정 요청은 그 사람만', () => {
  let s = addSlot(base(), { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' });
  const id = s.shiftPlan.slots[0].id;
  s = requestSwap(s, { slotId: id, kind: 'sick', from: 'm1', by: '민지', at: AT });
  assert.equal(s.shiftPlan.slots[0].open, true);
  assert.deepEqual(weekHours(s, weekDays('2026-12-12')), {}, '빈 근무는 시간에 안 셈');
  s = cancelSwap(s, s.swaps[0].id);
  assert.equal(s.shiftPlan.slots[0].open, false);
  s = requestSwap(s, { slotId: id, kind: 'swap', from: 'm1', to: '', by: '민지', at: AT });
  assert.equal(incomingFor(s, 'm2').length, 0);
  assert.equal(incomingFor(s, '').length, 1, '사장에게 지정');
  s = respondSwap(s, s.swaps.at(-1).id, { memberId: '', accept: false, at: AT });
  assert.equal(s.swaps.at(-1).status, 'rejected');
});

test('후보: 겹치는 사람은 빠지고 경고 적은 순', () => {
  let s = addSlot(base(), { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' });
  s = addSlot(s, { day: '2026-12-12', start: '09:00', end: '15:00', memberId: 'm2' });
  const c = candidates(s, s.shiftPlan.slots[0]);
  assert.deepEqual(c.map((m) => m.id), ['']);
});

test('저장 왕복', () => {
  let s = addSlot(base(), { day: '2026-12-12', start: '22:00', end: '02:00', memberId: 'm1' });
  s = requestSwap(s, { slotId: s.shiftPlan.slots[0].id, kind: 'give', from: 'm1', to: null, by: '민지', at: AT });
  const b = normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(b.shiftPlan.slots[0].end, '02:00');
  assert.equal(b.swaps[0].to, null);
  assert.equal(b.team[1].minijob, true);
});

test('결근 사유: 저장되지만 WhatsApp 문구엔 이름·사유가 없다', () => {
  let s = addSlot(base(), { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' });
  s = requestSwap(s, { slotId: s.shiftPlan.slots[0].id, kind: 'sick', from: 'm1', by: '민지', at: AT, reason: 'sick' });
  const b = normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(b.swaps[0].reason, 'sick');
  assert.equal(REASON[b.swaps[0].reason], '병가');
  const msg = whatsappText(b, b.swaps[0]);
  assert.doesNotMatch(msg, /민지|krank|Krank/);
  assert.match(msg, /Ersatz/);
  const g = requestSwap(addSlot(base(), { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' }), { slotId: 'x', kind: 'give', from: 'm1', by: '민지', at: AT, reason: 'sick' });
  assert.equal(g.swaps[0].reason, '', '결근이 아니면 사유 없음');
});

test('팀에서 빠지면: 오늘 이후 근무는 빈 근무, 진행 중 요청 취소, 지난 근무는 그대로', () => {
  let s = addSlot(base(), { day: '2026-12-05', start: '10:00', end: '16:00', memberId: 'm1' });
  s = addSlot(s, { day: '2026-12-12', start: '10:00', end: '16:00', memberId: 'm1' });
  s = requestSwap(s, { slotId: s.shiftPlan.slots[1].id, kind: 'give', from: 'm1', by: '민지', at: AT });
  s = releaseMember(s, 'm1', T);
  assert.equal(s.shiftPlan.slots[0].memberId, 'm1');
  assert.equal(s.shiftPlan.slots[1].open, true);
  assert.equal(s.swaps[0].status, 'cancelled');
  const ghost = { ...base(), shiftPlan: { tpl: [], slots: [{ id: 'g', day: T, start: '10:00', end: '16:00', memberId: 'gone', open: false, label: '' }] } };
  assert.equal(orphanSlots(ghost).length, 1);
  assert.equal(validTimes('10:00', '10:00'), false);
});
