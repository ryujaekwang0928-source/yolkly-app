// 10단계: 날씨·요일 프렙 가이드 엔진 — AI 없이, 3일 미만이면 숫자를 만들지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { gradeOf, codeKo, prepGuide, tagHistory, weekdayOf, MIN_SIMILAR } from '../src/advisor/prep_guide.js';

const FRI = ['2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11']; // 금요일, 비
const THU = ['2026-11-19', '2026-11-26', '2026-12-03', '2026-12-10']; // 목요일, 추움
const RAIN = { tmax: 9, tmin: 4, precip: 6.2, code: 63 };
const COLD = { tmax: 6, tmin: -1, precip: 0, code: 3 };

function shop({ fridays = FRI, thursdays = THU } = {}) {
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.ingredients = [
    { id: 'ing_milk', name: '우유', baseUnit: 'ml', shopUnits: {}, purchases: [] },
    { id: 'ing_ice', name: '얼음', baseUnit: 'g', shopUnits: {}, purchases: [] },
    { id: 'ing_sal', name: '샐러드', baseUnit: 'g', shopUnits: {}, purchases: [] },
  ];
  s.cash = [...fridays.map((d) => ({ id: `c${d}`, day: d, at: `${d}T21:00:00Z`, by: '루크', countedCents: 40000, zCents: 120000 })),
    ...thursdays.map((d) => ({ id: `c${d}`, day: d, at: `${d}T21:00:00Z`, by: '루크', countedCents: 30000, zCents: 80000 }))];
  const out = (d, name) => ({ id: `e${d}${name}`, at: `${d}T19:30:00Z`, by: 'Mia', role: 'staff', kind: 'stock', name, qty: 0, unit: 'pc', status: 'confirmed' });
  s.events = [out('2026-11-27', '우유'), out('2026-12-04', '우유'), out('2026-12-04', '얼음'), out('2026-12-11', '얼음'), out('2026-12-03', '우유')];
  s.waste = [...['2026-11-19', '2026-11-26', '2026-12-10'].map((d) => ({ id: `w${d}`, at: `${d}T21:30:00Z`, by: 'Mia', ingredientId: 'ing_sal', qty: 500, unit: 'g', lossCents: 400 }))];
  const weather = {};
  for (const d of FRI) weather[d] = RAIN;
  for (const d of THU) weather[d] = COLD;
  weather['2026-12-17'] = { tmax: 5, tmin: 0, precip: 0.2, code: 2 }; // 목요일, 추움
  weather['2026-12-18'] = { tmax: 11, tmin: 6, precip: 8, code: 61 }; // 금요일, 비
  return { s: normalize(s), weather };
}

test('날씨 등급: 비(강수) → 추움 · 선선 · 더움, 코드 → 한국어', () => {
  assert.equal(gradeOf({ tmax: 28, precip: 3, code: 61 }), 'rain');
  assert.equal(gradeOf({ tmax: 18, precip: 1.2, code: 80 }), 'rain');
  assert.equal(gradeOf({ tmax: 18, precip: 1.2, code: 2 }), 'mild'); // 비 코드가 아니고 2mm 미만
  assert.equal(gradeOf({ tmax: 8, precip: 0, code: 0 }), 'cold');
  assert.equal(gradeOf({ tmax: 25, precip: 0, code: 0 }), 'hot');
  assert.equal(gradeOf({ tmax: null }), null);
  assert.equal(codeKo(0), '맑음');
  assert.equal(codeKo(63), '비');
  assert.equal(weekdayOf('2026-12-18'), 5);
});

test('같은 요일·같은 날씨 3일 이상: 매출 증감 + 품절 Top 3 → 여유 권장 / 폐기 잦음 → 축소 권장', () => {
  const { s, weather } = shop();
  const tagged = tagHistory(s, weather, '2026-12-17');
  assert.equal(tagged.length, 8);
  assert.ok(tagged.filter((h) => h.weekday === 5).every((h) => h.grade === 'rain'));
  const g = prepGuide(s, weather, '2026-12-17');
  const [today, tomorrow] = g.days;
  // 내일 금요일·비: 비슷한 날 120.000 vs 전체 평균 100.000 → +20%, 우유·얼음 각 2번 품절
  assert.equal(tomorrow.status, 'pattern');
  assert.equal(tomorrow.similarDays, 4);
  assert.equal(tomorrow.salesDeltaPct, 20);
  assert.deepEqual(tomorrow.outs.map((x) => x.name), ['얼음', '우유']);
  assert.equal(tomorrow.action, 'more');
  assert.equal(tomorrow.line, '내일 비(11°C) · 금요일: 비슷한 날 평균 대비 매출 +20%, [얼음·우유] 품절 이력 있음 → 프렙/발주 여유 권장');
  // 오늘 목요일·추움: -20%, 샐러드 3번 폐기 (우유 품절은 1번뿐이라 빠짐)
  assert.equal(today.salesDeltaPct, -20);
  assert.deepEqual(today.outs, []);
  assert.deepEqual(today.wastes.map((x) => [x.name, x.days]), [['샐러드', 3]]);
  assert.equal(today.action, 'less');
  assert.equal(today.line, '오늘 구름 조금(5°C) · 목요일: 비슷한 날 평균 대비 매출 -20%, [샐러드] 폐기 잦음 → 프렙 축소 권장');
  assert.ok(g.days.length <= 3);
});

test('비슷한 날이 3일 미만이면 억지로 추론하지 않는다: 숫자 없이 "데이터 누적 중"', () => {
  const { s, weather } = shop({ fridays: FRI.slice(0, 2), thursdays: THU.slice(0, 2) });
  // 날씨는 있지만 가게가 연 기록(마감·폐기·재고)이 있는 날만 센다 — 지운 날은 날씨만 남음
  const s2 = normalize({ ...s, events: [], waste: [] });
  const g = prepGuide(s2, weather, '2026-12-17');
  for (const d of g.days) {
    assert.equal(d.status, 'collecting');
    assert.ok(d.similarDays < MIN_SIMILAR);
    assert.equal(d.salesDeltaPct, undefined);
    assert.equal(d.outs, undefined);
    assert.match(d.line, /데이터 누적 중\(오늘 날씨 요약만 표시\)/);
    assert.doesNotMatch(d.line, /%/);
  }
  // 날씨가 아예 없으면 가이드도 없음 (브리핑은 날씨 섹션만 생략)
  assert.equal(prepGuide(s2, {}, '2026-12-17'), null);
});

test('직원용: 날씨 + 주의 재료 이름만, 매출 숫자·증감률 없음', () => {
  const { s, weather } = shop();
  const g = prepGuide(s, weather, '2026-12-17', { audience: 'staff' });
  const json = JSON.stringify(g);
  assert.equal(g.audience, 'staff');
  for (const bad of ['salesDeltaPct', 'revenue', '%', '매출', '120000', '80000', 'historyDays', 'similarDays']) assert.ok(!json.includes(bad), bad);
  assert.equal(g.days[1].line, '내일 비(11°C) · 금요일: [얼음·우유] 자주 떨어짐 → 프렙 넉넉히·품절 재료 먼저 확인');
  assert.deepEqual(g.days[0].watch, [{ name: '샐러드', kind: 'waste' }]);
});

test('브리핑 화면: 날씨를 못 받으면 날씨 섹션만 조용히 빠진다 · 직원 화면엔 매출 % 없음', async () => {
  const { weatherHtml } = await import('../src/ui/views/baton.js');
  const { s, weather } = shop();
  assert.equal(weatherHtml({ state: s, ui: {} }, 'owner'), '');
  assert.equal(weatherHtml({ state: s, ui: { weather: { ok: false } } }, 'staff'), '');
  const owner = weatherHtml({ state: s, ui: { weather: { ok: true, source: 'Open-Meteo · DWD ICON', guide: prepGuide(s, weather, '2026-12-17') } } }, 'owner');
  assert.match(owner, /매출 \+20%/);
  assert.match(owner, /href="#approve">발주 제안 보기/); // 기존 발주 제안으로 (보내는 건 사장)
  const staff = weatherHtml({ state: s, ui: { weather: { ok: true, guide: prepGuide(s, weather, '2026-12-17', { audience: 'staff' }) } } }, 'staff');
  assert.doesNotMatch(staff, /%|매출|발주 제안/);
  assert.match(staff, /샐러드 폐기 주의/);
});
