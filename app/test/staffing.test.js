import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import * as SH from '../src/shifts/plan.js';
import { morningBrief } from '../src/agents/agents.js';

const base = () => { const s = emptyState(); s.team = [{ id: 'm1', name: 'Mia', role: 'staff' }, { id: 'm2', name: 'Tom', role: 'staff' }]; s.profile.kind = 'shop'; return s; };
const D = '2026-12-10'; // 목

test('필요 인원 기본 1 · 다 차면 ok', () => {
  let s = SH.addSlot(base(), { day: D, start: '10:00', end: '16:00', label: '오픈', memberId: 'm1' });
  assert.equal(SH.staffing(s, D).st, 'short');
  s = SH.addSlot(s, { day: D, start: '16:00', end: '22:00', label: '마감', memberId: 'm2' });
  assert.equal(SH.staffing(s, D).st, 'ok');
});

test('요일별 필요 인원 · 모자람 · 승인 대기', () => {
  let s = SH.addSlot(base(), { day: D, start: '10:00', end: '16:00', label: '오픈', memberId: 'm1' });
  s = SH.addSlot(s, { day: D, start: '16:00', end: '22:00', label: '마감', memberId: 'm2' });
  s = SH.setNeed(s, 't-close', SH.dow(D), 2);
  let f = SH.staffing(s, D);
  assert.equal(f.st, 'short'); assert.equal(f.short, 1);
  assert.equal(SH.needFor(s, 't-close', '2026-12-11'), 1); // 금요일은 그대로
  // 결근 → 빈 근무 → 누가 받음(승인 대기) → wait
  s = SH.setNeed(s, 't-close', 0, 1, true);
  const slot = s.shiftPlan.slots.find((x) => x.label === '마감');
  s = SH.requestSwap(s, { slotId: slot.id, kind: 'sick', from: 'm2', by: 'Tom', at: 'x', reason: 'sick' });
  assert.equal(SH.staffing(s, D).st, 'short');
  const w = s.swaps[0];
  s = SH.respondSwap(s, w.id, { memberId: 'm1', accept: true, at: 'y' });
  assert.equal(SH.staffing(s, D).st, 'wait');
  s = SH.decideSwap(s, w.id, { ok: true, at: 'z' });
  assert.equal(SH.staffing(s, D).st, 'ok');
  assert.equal(normalize(JSON.parse(JSON.stringify(s))).shiftPlan.need['t-close'][3], 1);
});

test('라벨 없는 근무는 시작 시각으로 틀에 맞춤 · 필요 0이면 빼기', () => {
  let s = SH.addSlot(base(), { day: D, start: '10:00', end: '15:00', memberId: 'm1' });
  s = SH.setNeed(s, 't-close', 0, 0, true);
  const f = SH.staffing(s, D);
  assert.equal(f.st, 'ok'); assert.equal(f.rows.length, 1);
});

test('아침 브리핑에 오늘 인원 부족', () => {
  const s = SH.addSlot(base(), { day: D, start: '10:00', end: '16:00', label: '오픈', memberId: 'm1' });
  const r = morningBrief(s, D);
  assert.match(JSON.stringify(r.findings), /오늘 인원 부족: 마감 0\/1/);
});
