import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentRitual, missedRituals, clockIn, clockOut, openShift, shiftHours, recordTemps, tempOk, recordCash, markStep, finishRitual, isDone, RITUALS } from '../src/rhythm/rituals.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { parseText } from '../src/inbox/parse.js';
import { applyEvent } from '../src/inbox/apply.js';
import { decide, similarIdeas, tagIdea, needsResult, enrich } from '../src/advisor/ideas.js';
import { sampleData } from '../src/store/sample.js';

const shop = () => normalize(emptyState());
const home = () => { const s = normalize(emptyState()); s.profile.kind = 'home'; return s; };
const D = '2026-12-07';

test('루틴은 6탭 안: 단계는 최대 5개', () => {
  for (const [id, r] of Object.entries(RITUALS)) assert.ok(r.steps.length <= 5, id);
});

test('지금 루틴: 아침=오픈, 밤=마감, 새벽 1시도 마감(전날), 집은 자기 전 정리', () => {
  assert.equal(currentRitual(shop(), D, 8), 'open');
  assert.equal(currentRitual(shop(), D, 14), null);
  assert.equal(currentRitual(shop(), D, 21), 'close');
  assert.equal(currentRitual(shop(), D, 1), 'close');
  assert.equal(currentRitual(home(), D, 22), 'night');
  const s = finishRitual(shop(), D, 'open', { by: 'a', at: 'x' });
  assert.equal(currentRitual(s, D, 8), null, '끝낸 루틴은 다시 안 뜸');
  assert.ok(isDone(s, D, 'open'));
});

test('놓친 루틴은 한 줄로만: 오후 2시에 오픈 안 했으면', () => {
  assert.deepEqual(missedRituals(shop(), D, 14).map((x) => x.id), ['open']);
});

test('근무 시작·끝: 한 사람에 열린 근무는 하나, 끝내면 시간 계산', () => {
  const m = { id: '', name: '루크', role: 'owner' };
  let s = clockIn(shop(), m, '2026-12-07T08:00:00Z');
  s = clockIn(s, m, '2026-12-07T09:00:00Z');
  assert.equal(s.shifts.length, 1);
  s = clockOut(s, m, '2026-12-07T16:30:00Z');
  assert.equal(shiftHours(s.shifts[0]), 8.5);
  assert.equal(openShift(s, m), null);
  assert.equal(normalize(s).shifts[0].end, '2026-12-07T16:30:00Z');
});

test('온도: 냉장 7°C 이하, 냉동 −18°C 이하 / 벗어나면 조치 기록', () => {
  assert.equal(tempOk('fridge', 5), true); assert.equal(tempOk('fridge', 9), false);
  assert.equal(tempOk('freezer', -20), true); assert.equal(tempOk('freezer', -12), false);
  const s = recordTemps(shop(), [{ name: '냉장고', kind: 'fridge', temp: 9, action: '문 닫힘 확인, 1시간 뒤 다시' }], { by: '미아', at: `${D}T07:00:00Z` });
  const n = normalize(s).hygiene[0];
  assert.equal(n.ok, false); assert.match(n.action, /다시/);
});

test('현금: 다시 세면 덮어쓰지 않고 취소 전표 + 새 기록 (유효한 건 하루 하나)', async () => {
  const { effectiveCash } = await import('../src/core/storno.js');
  let s = recordCash(shop(), { countedCents: 41250, by: 'a', at: 'x', day: D });
  s = recordCash(s, { countedCents: 41300, by: 'a', at: 'y', day: D });
  const all = normalize(s).cash;
  assert.equal(all.length, 3);
  assert.equal(all[1].countedCents, -41250);
  assert.equal(all[1].stornoOf, all[0].id);
  assert.equal(all.reduce((a, c) => a + c.countedCents, 0), 41300);
  assert.deepEqual(effectiveCash(all).map((c) => c.countedCents), [41300]);
  // 같은 값을 다시 적으면 아무것도 늘지 않는다
  assert.equal(normalize(recordCash(s, { countedCents: 41300, by: 'a', at: 'z', day: D })).cash.length, 3);
});

test('단계 건너뛰기 기록', () => {
  const s = markStep(shop(), D, 'close', 'idea', 'skip');
  assert.equal(normalize(s).rhythm[D].close.steps.idea, 'skip');
});

test('아이디어: 말 → 저장(이름 없이 가능) → 해 보자(2주) → 결과 묻기', () => {
  let s = shop();
  const [ev] = parseText('아이디어: 우유를 문 쪽 냉장고에 두면 덜 걸어요');
  assert.equal(ev.kind, 'idea');
  s = applyEvent(s, { ...ev, anon: true }, { by: '미아', role: 'staff', today: D }).state;
  const idea = normalize(s).ideas[0];
  assert.equal(idea.by, ''); assert.equal(idea.anon, true); assert.equal(idea.tag, 'process');
  s = decide(s, idea.id, 'try', { reply: '다음 주부터', today: D, by: '루크' });
  const t = normalize(s).ideas[0];
  assert.equal(t.until, '2026-12-21');
  assert.ok(!needsResult(t, '2026-12-20')); assert.ok(needsResult(t, '2026-12-21'));
});

test('비슷한 아이디어 묶기 · 분류', () => {
  const ideas = [{ id: 'a', text: '비건 메뉴 하나 있으면 좋겠어요', status: 'new' }, { id: 'b', text: '손님들이 비건 메뉴 찾아요', status: 'new' }, { id: 'c', text: '퇴근 전에 바닥 청소 순서 바꾸기', status: 'new' }];
  assert.deepEqual(similarIdeas(ideas, ideas[0]).map((x) => x.id), ['b']);
  assert.equal(tagIdea('손님들이 비건 메뉴 찾아요'), 'menu');
});

test('참모 살 붙이기: 말에 나온 메뉴의 원가율 (엔진 숫자)', () => {
  const s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE' } }));
  const out = enrich(s, { text: '김치찌개 반 그릇 메뉴 만들면 어때요' }, D);
  assert.ok(out.some((l) => /김치찌개: 원가율/.test(l)));
});
