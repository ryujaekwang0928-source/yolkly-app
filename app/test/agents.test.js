import { test } from 'node:test';
import assert from 'node:assert/strict';
import { josa, closingCheck, morningBrief, weeklyAdvisor, dueAgents, localDayOf, isoWeek } from '../src/agents/agents.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';

const S = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', city: 'leipzig' } }));
const D = '2026-12-07';
const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).toISOString();

test('가게 날짜: 새벽 2시 기록은 전날 영업일', () => {
  assert.equal(localDayOf(at('2026-12-08', 2)), '2026-12-07');
  assert.equal(localDayOf(at('2026-12-07', 9)), '2026-12-07');
  assert.equal(isoWeek('2026-12-07'), '2026-W50');
});

test('마감 점검: 온도 없음은 위험, 기준 넘었는데 조치 없음도 위험, 퇴근 누락은 주의', () => {
  const s = S();
  let r = closingCheck(s, D);
  assert.ok(r.findings.some((f) => f.level === 'bad' && /온도 기록이 없어요/.test(f.text)));
  s.hygiene = [{ id: 'h1', at: at(D, 8), by: 'a', device: '냉장고', kind: 'fridge', temp: 9, ok: false, action: '', context: 'open' }];
  s.shifts = [{ id: 's1', memberId: 'm1', name: '민지', role: 'staff', start: at(D, 8), end: '' }];
  r = closingCheck(s, D);
  assert.ok(r.findings.some((f) => f.level === 'bad' && /조치 기록이 없어요/.test(f.text)));
  assert.ok(r.findings.some((f) => /퇴근 기록이 없어요: 민지/.test(f.text)));
  assert.equal(r.findings[0].level, 'bad', '위험이 맨 위');
  s.hygiene[0].action = '문 닫고 30분 뒤 5도';
  s.shifts[0].end = at(D, 16);
  s.cash = [{ id: 'c1', day: D, at: at(D, 21), by: 'a', countedCents: 41250, zCents: 128900 }];
  r = closingCheck(s, D);
  assert.ok(!r.findings.some((f) => f.level === 'bad'));
  assert.ok(r.findings.some((f) => /근무 1명 · 합계 8시간/.test(f.text)));
});

test('아침 브리핑: 어제 3줄 이내 + 어제 위험이 오늘 할 일로', () => {
  const s = S();
  s.rhythm = { '2026-12-06': { open: { done: true, by: 'x', at: at('2026-12-06', 10), steps: {} } } };
  const r = morningBrief(s, D);
  assert.equal(morningBrief(S(), D).findings.some((f) => /^어제:/.test(f.text)), false, '어제 기록이 아예 없으면(가입 전) 어제 경고 없음');
  assert.ok(r.lines.length >= 1 && r.lines.length <= 3);
  assert.ok(r.findings.some((f) => /^어제: 온도 기록이 없어요/.test(f.text)));
});

test('주간 참모: 같은 재료 2번 버림 → 카드(본 것·아이디어·기대 효과·시험법)', () => {
  const s = S();
  const ing = s.ingredients[0];
  s.waste = [
    { id: 'w1', at: at('2026-12-01', 21), by: 'a', ingredientId: ing.id, qty: 1, unit: 'kg', lossCents: 240 },
    { id: 'w2', at: at('2026-12-04', 21), by: 'a', ingredientId: ing.id, qty: 1, unit: 'kg', lossCents: 260 },
  ];
  const r = weeklyAdvisor(s, D);
  const c = r.cards.find((x) => x.key === `waste:${ing.id}`);
  assert.ok(c);
  assert.match(c.seen, /2번 버림/);
  assert.match(c.effect, /5,00/);
  assert.ok(c.test.length > 3);
  assert.ok(r.cards.length <= 3);
});

test('돌 차례: 같은 보고는 하루(주) 한 번만', () => {
  const s = S();
  const due = dueAgents(s, D, 8);
  assert.ok(due.some((r) => r.agent === 'brief'));
  assert.ok(due.some((r) => r.agent === 'weekly'), '월요일');
  const s2 = normalize({ ...s, agentRuns: due.map((r) => ({ ...r, at: at(D, 8), acted: {} })) });
  assert.equal(dueAgents(s2, D, 9).filter((r) => r.agent !== 'close').length, 0);
});

test('조사', () => {
  assert.equal(josa('양파', '을/를'), '양파를');
  assert.equal(josa('김치', '이/가'), '김치가');
  assert.equal(josa('쌀', '은/는'), '쌀은');
  assert.equal(josa('Milch', '이/가'), 'Milch가');
});
