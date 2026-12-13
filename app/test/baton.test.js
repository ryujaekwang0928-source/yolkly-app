// 바통 터치: 사장/직원 분리 · 엔진만으로(AI 없이) · 직원 카드에 점수·돈·사유 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { classifyNote, splitNotes, addHandover, closingFeedback, openingBriefing, lastBaton, pendingCount, briefingFacts } from '../src/advisor/baton.js';
import { staffProjection } from '../../server/src/perm.js';

const TODAY = '2026-12-12';
const Y = '2026-12-11';
function shop() {
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.team = [{ id: 'mb_o', name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff' }, { id: 'mb_jo', name: 'Jonas', role: 'staff' }];
  s.settings.costAlertRatio = 0.35;
  s.ingredients = [{ id: 'ing_beef', name: '소고기', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p', date: '2026-12-01', grossCents: 3210, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] },
    { id: 'ing_bas', name: '바질', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'q', date: '2026-12-01', grossCents: 214, vatRate: 0.07, packQty: 100, packUnit: 'g', source: 'receipt' }] }];
  s.menus = [{ id: 'm1', name: '불고기', priceCents: 1390, taxRate: 0.07, lines: [{ ingredientId: 'ing_beef', qty: 200, unit: 'g' }] }];
  s.cash = [{ id: 'c1', day: TODAY, at: `${TODAY}T21:40:00Z`, by: '루크', countedCents: 41250, zCents: 128840 }];
  s.hygiene = [{ id: 'h1', at: `${TODAY}T08:00:00Z`, by: 'Mia', device: '냉장고', kind: 'fridge', temp: 9, ok: false }];
  s.leaves = [{ id: 'lv1', memberId: 'mb_jo', from: TODAY, to: TODAY, note: '병원 진료 SECRET_ABSENCE', status: 'approved' }, { id: 'lv2', memberId: 'mb_mia', from: '2026-12-20', to: '2026-12-21', note: '가족 일', status: 'asked' }];
  s.swaps = [{ id: 'sw1', slotId: 'sl1', kind: 'sick', from: 'mb_jo', reason: 'sick', note: '열 SECRET_SICK', status: 'asked', at: `${TODAY}T06:00:00Z`, by: 'Jonas' }];
  s.shiftPlan = { tpl: [], need: {}, slots: [{ id: 'sl1', day: TODAY, start: '10:00', end: '16:00', memberId: 'mb_jo', open: true }] };
  s.inbox = [{ id: 'ib1', kind: 'note', text: '사장 메모', by: '루크', role: 'owner' }];
  s.stock = { ing_bas: { qty: 0, unit: 'g', at: `${TODAY}T21:30:00Z`, by: 'Mia' } };
  let st = normalize(s);
  st = normalize(addHandover(st, Y, splitNotes('얼음기계 물 샘, 바질 품절'), { name: 'Mia', role: 'staff', at: `${Y}T22:00:00Z`, idBase: 'ho1' }, 'voice'));
  st = normalize(addHandover(st, TODAY, [{ text: '내일 양파 먼저 쓰기' }], { name: 'Mia', role: 'staff', at: `${TODAY}T22:05:00Z`, idBase: 'ho2' }));
  st = normalize(addHandover(st, TODAY, [{ text: '후드 필터 교체 필요' }], { name: 'Jonas', role: 'staff', at: `${TODAY}T22:06:00Z`, idBase: 'ho3' }));
  return st;
}

test('메모 나누기·분류(규칙 엔진): 설비 주의·품절·일반', () => {
  assert.deepEqual(splitNotes('얼음기계 물 샘, 바질 품절'), [{ text: '얼음기계 물 샘', kind: 'equip' }, { text: '바질 품절', kind: 'out' }]);
  assert.equal(classifyNote('Eismaschine tropft'), 'equip');
  assert.equal(classifyNote('Basilikum ist aus'), 'out');
  assert.equal(classifyNote('내일 양파 먼저 쓰기'), 'note');
});

test('사장 마감 피드백: 현금·원가율 경고·온도 이탈·승인 대기 — 모두 엔진 숫자', () => {
  const f = closingFeedback(shop(), TODAY, { role: 'owner', name: '루크' });
  assert.equal(f.audience, 'owner');
  assert.deepEqual(f.cash, { countedCents: 41250, zCents: 128840, by: '루크' });
  assert.equal(f.costWarnings.length, 1); // 200 g × 30,00 €/kg = 6,00 € / 세전 13,00 € = 46%
  assert.equal(f.costWarnings[0].name, '불고기');
  assert.ok(f.costWarnings[0].ratio > 0.46 && f.costWarnings[0].ratio < 0.47);
  assert.equal(f.tempOut, 1);
  assert.equal(f.pending, pendingCount(shop()));
  assert.equal(f.pending, 2); // 남기기 1 + 휴가 신청 1
  assert.equal(f.notes.length, 2);
});

test('직원 마감 피드백: 내 기록이 내일 오픈 조에게 전달됐다는 확인만 — 점수·돈·다른 사람 사유 없음', () => {
  const s = shop();
  for (const st of [s, staffProjection(s, { role: 'staff', member_key: 'mb_mia', name: 'Mia', delegated: [] })]) {
    const f = closingFeedback(st, TODAY, { role: 'staff', name: 'Mia' });
    assert.equal(f.audience, 'staff');
    assert.deepEqual(f.notes.map((n) => n.text), ['내일 양파 먼저 쓰기']); // 내 것만 (Jonas 것은 아님)
    assert.deepEqual(f.stock.map((x) => [x.name, x.qty]), [['바질', 0]]);
    assert.equal(f.delivered, 2);
    const json = JSON.stringify(f);
    for (const bad of ['41250', '128840', 'SECRET_ABSENCE', 'SECRET_SICK', 'ratio', 'score', 'rank', 'Jonas', '사장 메모']) assert.ok(!json.includes(bad), bad);
  }
});

test('오픈 브리핑: 사장은 기한·발주·근무 변동, 직원은 어제 바통 + 오늘 오픈 필수 체크 (사장 전용 칸 없음)', () => {
  const s = shop();
  const tomorrow = '2026-12-12';
  const ob = openingBriefing(s, tomorrow, { role: 'owner', name: '루크' });
  assert.equal(ob.baton.day, Y);
  assert.deepEqual(ob.baton.notes.map((n) => n.kind), ['equip', 'out']);
  assert.ok(ob.orders.includes('바질')); // 다 떨어진 재료 → 발주 제안 (엔진)
  assert.ok(ob.shift.some((x) => x.kind === 'leave' && x.from === 'Jonas'));
  assert.ok(ob.shift.some((x) => x.kind === 'sick'));
  assert.equal(ob.openSlots, 1);
  assert.ok(Array.isArray(ob.due));
  assert.ok(ob.checklist.some((x) => x.linkedAction === 'temp'));
  assert.match(briefingFacts(ob), /발주 제안: .*바질/);
  const staffState = staffProjection(s, { role: 'staff', member_key: 'mb_mia', name: 'Mia', delegated: [] });
  const sb = openingBriefing(staffState, tomorrow, { role: 'staff', name: 'Mia' });
  assert.deepEqual(Object.keys(sb).sort(), ['audience', 'baton', 'block', 'checklist', 'day', 'layout']);
  assert.equal(sb.layout, null); // 배치 변경 알림이 없는 날
  assert.deepEqual(sb.baton.notes.map((n) => n.text), ['얼음기계 물 샘', '바질 품절']);
  assert.equal(sb.block.label, '오픈');
  assert.ok(sb.checklist.length >= 1);
  assert.equal(briefingFacts(sb), '');
  assert.ok(!JSON.stringify(sb).includes('SECRET'));
  // 사흘 안에 메모가 없으면 빈 바통
  assert.deepEqual(lastBaton(normalize(emptyState()), TODAY).notes, []);
});

test('AI 키 없이도 카드가 다 나온다 (엔진 요약), 직원 카드에는 돈 기호가 없다', async () => {
  const { batonCards } = await import('../src/ui/views/baton.js');
  const s = shop();
  const owner = { ...s, settings: { ...s.settings, activeMember: 'mb_o' } };
  const morning = batonCards({ state: owner, today: TODAY, ai: false, ui: { nowMin: 8 * 60 + 40, web: { role: 'owner', shopId: 'sh' }, acks: {} } });
  assert.match(morning, /어제 마감 바통 터치/);
  assert.match(morning, /얼음기계 물 샘/);
  assert.doesNotMatch(morning, /AI로 한 문단/); // AI가 없으면 버튼도 없다
  const evening = batonCards({ state: owner, today: TODAY, ui: { nowMin: 21 * 60 + 30, web: { role: 'owner', shopId: 'sh' }, acks: {} } });
  assert.match(evening, /현금 412,50/);
  assert.match(evening, /승인 2건 한 번에 결재/);
  const staffState = { ...staffProjection(s, { role: 'staff', member_key: 'mb_mia', name: 'Mia', delegated: [] }) };
  const se = batonCards({ state: normalize(staffState), today: TODAY, ui: { nowMin: 21 * 60 + 30, web: { role: 'staff', shopId: 'sh' }, acks: {} } });
  assert.match(se, /잘 전달됐어요/);
  assert.doesNotMatch(se, /€|현금|승인/);
  // 확인하면 접힌다
  const folded = batonCards({ state: owner, today: TODAY, ui: { nowMin: 21 * 60 + 30, web: { role: 'owner', shopId: 'sh' }, acks: { [`${TODAY}|close`]: 'x' } } });
  assert.match(folded, /folded/);
  assert.doesNotMatch(folded, /현금 412/);
});
