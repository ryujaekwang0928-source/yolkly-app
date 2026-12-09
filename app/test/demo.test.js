import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemo, demoStateAt, SCENES, TEAM, savedSoFar } from '../src/demo/demo.js';
import { hasContent } from '../src/store/repo.js';
import { slotsOf, pendingApprovals } from '../src/shifts/plan.js';

const D = '2026-12-09';

test('체험 가게: 직원 8명 · 3주 기록 · 근무표', () => {
  const s = buildDemo(D);
  assert.equal(s.team.length, 8);
  assert.ok(hasContent(s));
  assert.ok(s.events.length > 40, `events ${s.events.length}`);
  assert.ok(s.waste.length >= 4);
  assert.equal(slotsOf(s, [D]).length, 5);
  assert.equal(s.sample, false);
});

test('13장면을 모두 돌려도 오류 없음 · 장면이 실제로 상태를 바꿈', () => {
  assert.equal(SCENES.length, 13);
  for (let i = 0; i < SCENES.length; i++) demoStateAt(D, i);
  const s4 = demoStateAt(D, 4);
  assert.ok(slotsOf(s4, [D]).some((x) => x.open), 'Lena 결근 → 빈 근무');
  const s5 = demoStateAt(D, 5);
  assert.equal(pendingApprovals(s5).length, 1, 'Tom 받음 → 사장 승인 대기');
  assert.equal(s5.settings.activeMember, '', '사장 화면');
  const s7 = demoStateAt(D, 7);
  assert.ok(s7.guestReviews.some((r) => r.rating === 2));
  const s8 = demoStateAt(D, 8);
  assert.ok(s8.ideas.some((x) => /셀프바/.test(x.text)));
  const last = demoStateAt(D, 12);
  assert.ok(last.agentRuns.some((r) => r.key === `close:${D}`));
  assert.ok(last.cash.some((c) => c.day === D));
});

test('아낀 시간 합계 (모델 가정)', () => {
  const t = savedSoFar(SCENES.length - 1);
  assert.ok(t.owner > 100 && t.irq >= 10, JSON.stringify(t));
});
