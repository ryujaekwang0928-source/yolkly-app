// 시간대별 운영: 3종 프리셋 자동 생성 · 시간대 매칭 · 피크 판별 · 보는 사람 거르기 · 체크/연결 기록
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { buildPreset, matchBlock, nextBlock, isPeak, visibleBlock, itemDone, checkItem, blockProgress, toMin, PRESET_KINDS } from '../src/rhythm/blocks.js';

test('3종 프리셋: 빠짐없는 하루 (오픈 → 피크 → … → 마감), 연결된 일·필수 항목, id는 기록 키 한도 안', () => {
  const want = { cafe: ['오픈', '오전·점심 피크', '오후 교대', '마감'], restaurant: ['오픈', '점심 피크', '브레이크·교대', '저녁 피크', '마감'], takeaway: ['오픈', '피크', '마감'] };
  for (const k of PRESET_KINDS) {
    const b = buildPreset(k);
    assert.deepEqual(b.map((x) => x.label), want[k], k);
    assert.equal(b[0].mode, 'routine');
    assert.equal(b.at(-1).mode, 'closing');
    assert.ok(b.some((x) => x.mode === 'peak'));
    for (let i = 1; i < b.length; i += 1) assert.equal(b[i].startTime, b[i - 1].endTime, `${k}: 빈틈 없이 이어짐`);
    for (const x of b) { assert.ok(x.id.length <= 20); for (const y of x.items) { assert.ok(y.id.length <= 20); assert.equal(y.enabled, true); } }
    const links = b.flatMap((x) => x.items.map((y) => y.linkedAction)).filter(Boolean);
    assert.ok(links.includes('temp') && links.includes('cash'), k);
    assert.ok(b[0].items.find((y) => y.linkedAction === 'temp').required);
  }
  assert.equal(buildPreset('restaurant').filter((x) => x.mode === 'peak').length, 2);
  assert.ok(buildPreset('cafe')[0].items.some((y) => /에스프레소/.test(y.text)));
  assert.ok(buildPreset('takeaway').at(-1).items.some((y) => /튀김기/.test(y.text)));
});

test('영업시간에 맞춘다: 카페 8–17시면 오픈 7시, 마감 16–18시', () => {
  const b = buildPreset('cafe', { openHour: 8, closeHour: 17 });
  assert.equal(b[0].startTime, '07:00');
  assert.equal(b.at(-1).startTime, '16:00');
  assert.equal(b.at(-1).endTime, '18:00');
  const late = buildPreset('takeaway', { openHour: 17, closeHour: 23 });
  assert.equal(late.at(-1).endTime, '23:59'); // 자정 전에서 멈춘다
  const short = buildPreset('restaurant', { openHour: 11, closeHour: 15 }); // 짧은 영업에도 순서가 꼬이지 않는다
  for (let i = 1; i < short.length; i += 1) assert.ok(toMin(short[i].startTime) >= toMin(short[i - 1].startTime));
});

test('비어 있으면 자동으로 깔린다: 옛 가게·새 가게 · 업종에 맞춰 · 사장이 다 지운 건 그대로 · 집 부엌은 없음', () => {
  const s0 = normalize(emptyState());
  assert.equal(s0.settings.businessPreset, 'restaurant');
  assert.equal(s0.settings.timeBlocks.length, 5);
  const cafe = emptyState(); cafe.profile.category = 'bakery'; cafe.settings.openHour = 6; cafe.settings.closeHour = 15;
  const c = normalize(cafe);
  assert.equal(c.settings.businessPreset, 'cafe');
  assert.equal(c.settings.timeBlocks[0].startTime, '05:00');
  const imbiss = emptyState(); imbiss.profile.category = 'imbiss';
  assert.equal(normalize(imbiss).settings.businessPreset, 'takeaway');
  const wiped = normalize({ ...s0, settings: { ...s0.settings, timeBlocks: [] } });
  assert.deepEqual(wiped.settings.timeBlocks, []);
  const home = emptyState(); home.profile.kind = 'home';
  assert.deepEqual(normalize(home).settings.timeBlocks, []);
  // 다시 정리해도 같은 id (기록이 이어진다)
  assert.deepEqual(normalize(s0).settings.timeBlocks, s0.settings.timeBlocks);
  // 모르는 칸·잘못된 값은 버리거나 기본값
  const bad = normalize({ ...s0, settings: { ...s0.settings, timeBlocks: [{ id: 'x', label: '', startTime: '25:00', mode: 'party', target: 'boss', evil: 1, items: [{ id: 'i', text: 'a', linkedAction: 'pay' }] }] } }).settings.timeBlocks[0];
  assert.deepEqual([bad.label, bad.startTime, bad.mode, bad.target, bad.evil, bad.items[0].linkedAction], ['시간대', '09:00', 'routine', 'all', undefined, undefined]);
});

test('시간대 매칭: 지금 시각이 속한 블록 · 경계 · 자정 넘김 · 영업 밖', () => {
  const b = buildPreset('restaurant'); // 오픈 09–11, 점심 11–14:30, 브레이크 14:30–17:30, 저녁 17:30–21, 마감 21–23
  const at = (h, m = 0) => matchBlock(b, h * 60 + m);
  assert.equal(at(9, 30).id, 'r-open');
  assert.equal(at(11).id, 'r-lunch'); // 시작 시각은 그 블록
  assert.equal(at(14, 29).id, 'r-lunch');
  assert.equal(at(14, 30).id, 'r-break');
  assert.equal(at(19).id, 'r-dinner');
  assert.equal(at(22, 30).id, 'r-close');
  assert.equal(at(5), null);
  assert.equal(nextBlock(b, 5 * 60).id, 'r-open');
  const night = [{ id: 'n', label: '야간', startTime: '22:00', endTime: '02:00', mode: 'closing', target: 'all', items: [] }];
  assert.equal(matchBlock(night, 23 * 60).id, 'n');
  assert.equal(matchBlock(night, 60).id, 'n');
  assert.equal(matchBlock(night, 3 * 60), null);
});

test('피크 판별 + 보는 사람 거르기: 사장 전용 블록·꺼진 항목은 직원에게 안 보인다', () => {
  const b = buildPreset('cafe');
  assert.equal(isPeak(matchBlock(b, 10 * 60)), true);
  assert.equal(isPeak(matchBlock(b, 6 * 60 + 30)), false);
  const ownerOnly = { ...b[3], target: 'owner' };
  assert.equal(visibleBlock(ownerOnly, 'staff'), null);
  assert.ok(visibleBlock(ownerOnly, 'owner'));
  const staffOnly = { ...b[0], target: 'staff' };
  assert.equal(visibleBlock(staffOnly, 'owner'), null);
  const off = { ...b[0], items: b[0].items.map((x, i) => (i === 2 ? { ...x, enabled: false } : x)) };
  assert.equal(visibleBlock(off, 'staff').items.length, 2);
});

test('체크는 rhythm에 남고, 연결된 일은 실제 기록(온도·현금)이 있으면 엔진이 끝난 것으로 본다', () => {
  let s = normalize(emptyState());
  const day = '2026-12-12';
  const open = s.settings.timeBlocks.find((x) => x.id === 'r-open');
  assert.deepEqual(blockProgress(s, day, open), { done: 0, total: 3, missingRequired: 1 });
  s = normalize(checkItem(s, day, 'r-open', 'r-open-prep', { by: 'Mia', at: `${day}T08:10:00Z` }));
  assert.equal(s.rhythm[day]['r-open'].steps['r-open-prep'], 'done');
  assert.equal(s.rhythm[day]['r-open'].by, 'Mia');
  assert.equal(itemDone(s, day, open, open.items[0]).done, false);
  s = normalize({ ...s, hygiene: [{ id: 'h1', at: `${day}T08:05:00Z`, by: 'Mia', device: '냉장고', kind: 'fridge', temp: 4, ok: true }] });
  assert.deepEqual(itemDone(s, day, open, open.items[0]), { done: true, how: 'temp', by: 'Mia', at: `${day}T08:05:00Z` });
  assert.equal(blockProgress(s, day, open).missingRequired, 0);
  const close = s.settings.timeBlocks.find((x) => x.id === 'r-close');
  s = normalize({ ...s, cash: [{ id: 'c1', day, at: `${day}T22:00:00Z`, by: '루크', countedCents: 41250 }] });
  assert.equal(itemDone(s, day, close, close.items[0]).how, 'cash');
  // 꺼진 항목·없는 블록은 체크해도 그대로
  assert.equal(checkItem(s, day, 'nope', 'x', { by: 'a', at: 'b' }), s);
});

test('화면: 피크면 급한 경고와 다른 카드 보기, 직원은 설정 화면을 못 쓴다', async () => {
  const { blockNow, blocksView } = await import('../src/ui/views/blocks.js');
  const s = emptyState();
  s.team = [{ id: 'mb_o', name: '루크', role: 'owner' }];
  s.stock = { ing1: { qty: 0, unit: 'kg', at: '2026-12-12T11:00:00Z', by: 'Mia' } };
  const st = normalize(s);
  const peak = blockNow({ state: st, today: '2026-12-12', ui: { nowMin: 12 * 60, web: { role: 'staff' } } }, { peakCollapsed: true });
  assert.match(peak, /점심 피크/);
  assert.match(peak, /다 떨어진 재료 1개/);
  assert.match(peak, /data-act="peak-open"/);
  const open = blockNow({ state: st, today: '2026-12-12', ui: { nowMin: 9 * 60 + 30, web: { role: 'staff' } } });
  assert.match(open, /data-act="tb-check"/);
  assert.match(open, /data-link="temp"/);
  assert.doesNotMatch(open, /다 떨어진/); // 피크가 아니면 경고 줄 없음
  assert.match(blockNow({ state: st, today: '2026-12-12', ui: { nowMin: 3 * 60, web: { role: 'staff' } } }), /영업 시간 밖/);
  assert.match(blocksView({ state: st, ui: { web: { role: 'staff' } } }), /사장님만/);
  const own = blocksView({ state: st, ui: { web: { role: 'owner' } } });
  assert.match(own, /data-act="tb-preset" data-v="cafe"/);
  assert.match(own, /data-f="enabled"/);
});
