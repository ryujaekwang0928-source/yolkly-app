// 베타 루틴 패치: 기능 켜기/끄기 · 필수 진행 · 다음 시간대 미리보기 · 습관 유도 카드 · 오늘 평소와 다른 점 · AI 안내 줄
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { applyOnboarding, nextNudge, habitNudges, addDays } from '../src/core/onboard.js';
import { MODULES, moduleOf, moduleOn, normalizeModules } from '../src/core/modules.js';
import { canHere } from '../src/core/plan.js';
import { blocksFor, dayProgress, checkItem } from '../src/rhythm/blocks.js';
import { todayDiff } from '../src/now/diff.js';
import { timelineView, nudgeCard } from '../src/ui/views/timeline.js';
import { zbonPanel } from '../src/ui/views/zbon.js';
import { shopView } from '../src/ui/views/v6.js';
import { onboardView } from '../src/ui/views/auth.js';
import { projectForStaff } from '../../server/src/perm.js';
import { confirmZbon } from '../src/core/zbon.js';

const TODAY = '2026-12-16';
const shop = (ob = {}) => normalize(applyOnboarding(normalize(emptyState()), { kind: 'cafe', name: '서울 카페', me: '루크', open: 7, close: 18, state: 'SN', city: 'leipzig', staff: true, ...ob }, TODAY));
const withMods = (s, m) => normalize({ ...s, settings: { ...s.settings, enabledModules: { ...s.settings.enabledModules, ...m } } });
const ctxOf = (s, { role = 'owner', min = 7 * 60 + 30, extra = {} } = {}) => ({ state: s, today: TODAY, hour: Math.floor(min / 60), ui: { nowMin: min, acks: {}, web: { shopId: 'sh_1', role, plan: { effectiveTier: 'pro' }, meta: { betaCoreOnly: true } }, ...extra }, check: null });
const welcomed = (s) => normalize({ ...s, settings: { ...s.settings, welcome: { on: TODAY, tempDone: true, closed: true } } });

// ── 기능 켜기/끄기 ──
test('enabledModules 가 없는 옛 상태·픽스처는 6개 모두 켜짐으로 읽는다', () => {
  const s = normalize(emptyState());
  assert.deepEqual(s.settings.enabledModules, Object.fromEntries(MODULES.map((k) => [k, true])));
  assert.deepEqual(normalizeModules({ haccp: 'no', bep: false, x: false }).bep, false);
  assert.equal(normalizeModules({ haccp: 'no' }).haccp, true, '이상한 값은 켜짐');
  assert.equal(moduleOn({}, 'haccp'), true);
});

test('온보딩은 기능을 끄지 않는다 · 고른 것은 focus 로만 남는다', () => {
  const s = shop({ focus: 'money' });
  assert.ok(MODULES.every((k) => s.settings.enabledModules[k] === true));
  assert.equal(s.settings.focus, 'money');
  assert.equal(shop({ focus: 'zzz' }).settings.focus, null);
  const html = onboardView({ step: 'ob2', ob: { kind: 'cafe', focus: 'team' } });
  assert.match(html, /data-act="ob-focus" data-k="team" aria-pressed="true"/);
  assert.match(html, /기능은 모두 켜져요/);
});

test('기존 루틴 항목에 모듈 태그만: 연결된 기록으로 판정, 판정 안 되는 항목은 늘 보인다', () => {
  assert.equal(moduleOf({ linkedAction: 'temp' }), 'haccp');
  assert.equal(moduleOf({ linkedAction: 'cash' }), 'closingReceipt');
  assert.equal(moduleOf({ linkedAction: 'delivery' }), 'receipts');
  assert.equal(moduleOf({ id: 'c-shift-hand' }), 'handover');
  assert.equal(moduleOf({ id: 'c-open-esp' }), null);
  const s = shop();
  const before = blocksFor(s.settings.timeBlocks, 'owner', s.settings.enabledModules).flatMap((b) => b.items.map((x) => x.id));
  const off = withMods(s, { haccp: false, closingReceipt: false });
  const after = blocksFor(off.settings.timeBlocks, 'owner', off.settings.enabledModules).flatMap((b) => b.items.map((x) => x.id));
  assert.ok(before.includes('c-open-temp') && !after.includes('c-open-temp'));
  assert.ok(before.includes('c-close-cash') && !after.includes('c-close-cash'));
  assert.ok(after.includes('c-open-esp') && after.includes('c-close-clean'), '머신 점검·세척은 그대로');
  // 블록 정의(사장이 다듬은 항목)는 바뀌지 않는다 → 다시 켜면 그대로
  assert.deepEqual(off.settings.timeBlocks, s.settings.timeBlocks);
});

test('꺼진 모듈의 입구는 플랜과 상관없이 숨는다 (대타·바통·손익분기)', () => {
  const s = withMods(shop(), { shifts: false, handover: false, bep: false });
  const c = ctxOf(s);
  for (const f of ['cover', 'baton', 'bep']) assert.equal(canHere(c, f), false, f);
  assert.equal(canHere(ctxOf(shop()), 'cover'), true);
  assert.equal(canHere(c, 'mailInbox'), true, '모듈 밖 기능은 그대로');
});

test('가게 탭: 기능 켜기/끄기 스위치 6개, 꺼진 것은 checked 없음', () => {
  const html = shopView(ctxOf(withMods(shop(), { bep: false })));
  assert.equal((html.match(/data-act="mod-toggle"/g) || []).length, 6);
  assert.match(html, /data-act="mod-toggle" data-k="haccp" checked/);
  assert.doesNotMatch(html, /data-act="mod-toggle" data-k="bep" checked/);
  assert.match(html, /기록은 지우지 않고/);
});

test('직원 응답: enabledModules 는 6개 불리언만, focus·매출은 없다', () => {
  const s = withMods(shop({ focus: 'money' }), { bep: false });
  const out = projectForStaff(s, { role: 'staff', member_key: 'mb_x', delegated: [], name: '민수' });
  assert.deepEqual(Object.keys(out.settings.enabledModules).sort(), [...MODULES].sort());
  assert.equal(out.settings.enabledModules.bep, false);
  assert.equal(out.settings.focus, undefined);
  assert.equal(out.cash, undefined);
});

// ── 필수 진행 ──
test('dayProgress: 필수 기준 · 연결 기록으로 끝남 · 모두 끝나면 완료 · 꺼진 모듈 제외', () => {
  let s = shop();
  const p0 = dayProgress(s, TODAY, 'owner');
  assert.equal(p0.requiredOnly, true);
  assert.equal(p0.done, 0);
  assert.ok(p0.total >= 2);
  const req = blocksFor(s.settings.timeBlocks, 'owner').flatMap((b) => b.items.filter((x) => x.required).map((x) => [b.id, x.id]));
  for (const [b, i] of req) s = checkItem(s, TODAY, b, i, { by: '루크', at: `${TODAY}T10:00:00Z` });
  assert.equal(dayProgress(s, TODAY, 'owner').allDone, true);
  const off = withMods(shop(), { haccp: false });
  assert.equal(dayProgress(off, TODAY, 'owner').total, p0.total - 1);
  // 필수가 하나도 없으면 전체 항목 기준
  const none = normalize({ ...shop(), settings: { ...shop().settings, timeBlocks: shop().settings.timeBlocks.map((b) => ({ ...b, items: b.items.map((x) => ({ ...x, required: false })) })) } });
  assert.equal(dayProgress(none, TODAY, 'owner').requiredOnly, false);
});

test('홈: 진행 바가 그려지고, 모두 끝나면 "오늘 필수 완료" (퇴근·안전 약속 문구 없음)', () => {
  let s = shop();
  const html = timelineView(ctxOf(s));
  assert.match(html, /오늘 필수 0\/\d/);
  assert.match(html, /role="progressbar"/);
  for (const b of blocksFor(s.settings.timeBlocks, 'owner')) for (const x of b.items.filter((i) => i.required)) s = checkItem(s, TODAY, b.id, x.id, { by: '루크', at: `${TODAY}T10:00:00Z` });
  const done = timelineView(ctxOf(s));
  assert.match(done, /오늘 필수 완료/);
  assert.doesNotMatch(done, /안심|퇴근하세요/);
});

test('다음 시간대는 누르면 할 일을 미리 본다 (읽기 전용, 체크 버튼 없음)', () => {
  const s = shop();
  const closed = timelineView(ctxOf(s));
  assert.match(closed, /class="day-peek" data-act="tl-open" data-b="c-close"/);
  const open = timelineView(ctxOf(s, { extra: { tlOpen: 'c-close' } }));
  const peek = open.slice(open.indexOf('day-peek-l'));
  assert.match(peek, /머신 세척/);
  assert.doesNotMatch(peek.slice(0, peek.indexOf('</ul>')), /tb-check/);
});

// ── 습관 유도 카드 ──
const receipts = (s, n) => normalize({ ...s, intake: { ...s.intake, stats: { ...s.intake.stats, receipts: n } } });
test('습관 카드 h-zbon: 매입 영수증 5건 이상 + Z-Bon 0건일 때만, 행동 버튼과 [나중에]', () => {
  const s = welcomed(receipts(shop(), 5));
  const n = nextNudge(s, TODAY);
  assert.equal(n.id, 'h-zbon');
  assert.equal(nextNudge(welcomed(receipts(shop(), 4)), TODAY)?.id === 'h-zbon', false);
  const html = nudgeCard(ctxOf(s));
  assert.match(html, /data-act="hb-zbon"/);
  assert.match(html, /data-act="nudge-later" data-id="h-zbon"/);
  // Z-Bon을 한 번 찍으면 저절로 사라진다
  const z = normalize(confirmZbon(s, { date: TODAY, totalGross: 10000, cashGross: 4000, cardGross: 6000, gross7: 10000, gross19: 0 }, { at: `${TODAY}T20:00:00Z`, by: '루크' }));
  assert.ok(z.cash.some((c) => c.zbon));
  assert.notEqual(nextNudge(z, TODAY)?.id, 'h-zbon');
  // 마감 영수증 기능을 꺼 두면 권하지 않는다
  assert.notEqual(nextNudge(withMods(s, { closingReceipt: false }), TODAY)?.id, 'h-zbon');
});

test('습관 카드 h-fixed·h-shifts 조건과 focus 순서', () => {
  const sales = normalize({ ...welcomed(shop()), cash: [{ id: 'c1', day: TODAY, countedCents: 5000, by: '루크', at: `${TODAY}T20:00:00Z` }] });
  assert.equal(nextNudge(sales, TODAY).id, 'h-fixed');
  const fixed = normalize({ ...sales, fixedCosts: [{ id: 'f1', name: '월세', monthlyCents: 150000, source: 'owner' }] });
  assert.notEqual(nextNudge(fixed, TODAY)?.id, 'h-fixed');
  const notes = Array.from({ length: 5 }, (_, i) => ({ id: `ho_${i}`, at: `${TODAY}T10:0${i}:00Z`, by: '서연', role: 'staff', text: '우유 두 팩 남음', kind: 'note', source: 'app' }));
  const ho = normalize({ ...sales, handovers: { [TODAY]: { notes } } });
  assert.deepEqual(habitNudges(ho).map((n) => n.id), ['h-fixed', 'h-shifts']);
  const team = normalize({ ...ho, settings: { ...ho.settings, focus: 'team' } });
  assert.deepEqual(habitNudges(team).map((n) => n.id), ['h-shifts', 'h-fixed']);
});

test('[나중에]는 가게 설정에 날짜로 저장 → 7일 숨김, 8일째 다시 · 피크·직원에게는 없음', () => {
  const s = welcomed(receipts(shop(), 6));
  const later = normalize({ ...s, settings: { ...s.settings, nudges: { 'h-zbon': addDays(TODAY, 7) } } });
  assert.equal(later.settings.nudges['h-zbon'], '2026-12-23');
  assert.notEqual(nextNudge(later, TODAY)?.id, 'h-zbon');
  assert.notEqual(nextNudge(later, '2026-12-22')?.id, 'h-zbon');
  assert.equal(nextNudge(later, '2026-12-23')?.id, 'h-zbon');
  assert.equal(nextNudge(s, TODAY, { peak: true }), null);
  assert.equal(nextNudge(s, TODAY, { owner: false }), null);
});

test('습관 문구는 법 준수·세무 안전을 약속하지 않는다', () => {
  const sales = normalize({ ...welcomed(receipts(shop(), 9)), cash: [{ id: 'c1', day: TODAY, countedCents: 5000, by: '루크', at: `${TODAY}T20:00:00Z` }], handovers: { [TODAY]: { notes: Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, at: `${TODAY}T10:00:00Z`, by: '서', role: 'staff', text: 'x', kind: 'note', source: 'app' })) } } });
  const text = JSON.stringify(habitNudges(sales));
  for (const bad of ['법적 기준', '합법', '보장', '안전합니다', 'rechtssicher', 'garantiert']) assert.ok(!text.includes(bad), bad);
});

// ── 오늘 평소와 다른 점 ──
const withShifts = (s, { slots = [], swaps = [], leaves = [], team = [] } = {}) => normalize({ ...s, team: [...s.team, ...team], shiftPlan: { ...s.shiftPlan, slots }, swaps, leaves });
test('todayDiff: 빈 근무 > 바뀐 근무·휴가 > 기한 > 어제 메모, 최대 2줄', () => {
  const team = [{ id: 'm1', name: '민수', role: 'staff' }, { id: 'm2', name: '서연', role: 'staff' }];
  const slots = [{ id: 'sl1', day: TODAY, start: '17:00', end: '22:00', label: '저녁', memberId: '', open: true }, { id: 'sl2', day: TODAY, start: '14:00', end: '18:00', label: '오후', memberId: 'm2', open: false }];
  const swaps = [{ id: 'sw1', slotId: 'sl2', kind: 'give', from: 'm1', to: null, status: 'approved', at: `${TODAY}T08:00:00Z`, by: 'm1', note: '', taker: 'm2', decidedAt: `${TODAY}T09:00:00Z`, reason: '' }];
  const leaves = [{ id: 'lv1', memberId: 'm1', from: TODAY, to: TODAY, note: '병원', status: 'approved', at: '', decidedAt: '' }];
  const s = withShifts(shop(), { slots, swaps, leaves, team });
  const owner = todayDiff(s, TODAY, { role: 'owner' });
  assert.equal(owner.length, 2);
  assert.equal(owner[0].id, 'empty');
  assert.match(owner[0].ko, /오늘 17:00 근무가 비어 있어요/);
  assert.equal(owner[1].id, 'changed');
  assert.match(owner[1].ko, /근무 변경 1건 · 휴가 1명/);
  assert.doesNotMatch(JSON.stringify(owner), /병원|민수|서연/, '사유·이름 없음');
  // 피크에는 빈 근무 한 줄만
  assert.deepEqual(todayDiff(s, TODAY, { role: 'owner', peak: true }).map((l) => l.id), ['empty']);
});

test('todayDiff 직원: 본인 근무 변경과 어제 메모 수만 (기한·남의 근무·빈 칸 없음)', () => {
  const team = [{ id: 'm1', name: '민수', role: 'staff' }, { id: 'm2', name: '서연', role: 'staff' }];
  const slots = [{ id: 'sl1', day: TODAY, start: '17:00', end: '22:00', label: '저녁', memberId: '', open: true }, { id: 'sl2', day: TODAY, start: '14:00', end: '18:00', label: '오후', memberId: 'm2', open: false }];
  const swaps = [{ id: 'sw1', slotId: 'sl2', kind: 'give', from: 'm1', to: null, status: 'approved', at: '', by: 'm1', note: '', taker: 'm2', decidedAt: '', reason: '' }];
  const y = addDays(TODAY, -1);
  const s = normalize({ ...withShifts(shop(), { slots, swaps, team }), handovers: { [y]: { notes: [{ id: 'n1', at: `${y}T20:00:00Z`, by: '민수', role: 'staff', text: '그라인더 소리', kind: 'note', source: 'app' }] } } });
  const m2 = todayDiff(s, TODAY, { role: 'staff', memberId: 'm2' });
  assert.deepEqual(m2.map((l) => l.id), ['changed', 'notes']);
  assert.match(m2[0].ko, /오늘 내 근무가 바뀌었어요 · 14:00–18:00/);
  assert.match(m2[1].ko, /어제 남긴 메모 1건/);
  assert.doesNotMatch(JSON.stringify(m2), /그라인더/, '메모 본문 없음');
  assert.deepEqual(todayDiff(s, TODAY, { role: 'staff', memberId: 'm1' }).map((l) => l.id), ['notes']);
});

test('todayDiff: 3일 안 세금·관청 기한은 사장에게만, 아무것도 없으면 빈 배열 → 그리지 않음', () => {
  const s = shop();
  // 12월 초 USt-VA 등 실제 일정에서 3일 안인 날을 찾는다
  const days = Array.from({ length: 40 }, (_, i) => addDays('2026-12-01', i));
  const hit = days.find((d) => todayDiff(s, d, { role: 'owner' }).some((l) => l.id === 'due'));
  if (hit) {
    assert.ok(todayDiff(s, hit, { role: 'staff', memberId: 'm1' }).every((l) => l.id !== 'due'));
  }
  const quiet = days.find((d) => todayDiff(s, d, { role: 'owner' }).length === 0);
  assert.ok(quiet, '조용한 날이 있다');
  const html = timelineView({ ...ctxOf(s), today: quiet });
  assert.doesNotMatch(html, /day-diff/);
});

test('모듈을 끄면 그 모듈의 다른 점 줄도 빠진다', () => {
  const s = withShifts(shop(), { slots: [{ id: 'sl1', day: TODAY, start: '17:00', end: '22:00', label: '', memberId: '', open: true }] });
  assert.equal(todayDiff(s, TODAY)[0].id, 'empty');
  assert.ok(todayDiff(withMods(s, { shifts: false }), TODAY).every((l) => l.id !== 'empty'));
});

// ── AI 안내 줄 ──
test('검수 화면 AI 안내 1줄: AI 초안일 때만', () => {
  const base = { state: shop(), today: TODAY, ui: {}, zbonAi: true };
  const vals = { date: TODAY, totalGross: 10000, cashGross: 4000, cardGross: 6000, gross7: 10000, gross19: 0 };
  const ai = zbonPanel({ ...base, ui: { sheet: { zb: { thumb: 'data:image/jpeg;base64,AA', vals, checked: true, manual: false } } } });
  assert.match(ai, /AI가 읽은 초안이에요\. 최종 확인과 세무 처리는 사장님과 세무사 몫이에요\./);
  const manual = zbonPanel({ ...base, ui: { sheet: { zb: { vals, manual: true } } } });
  assert.doesNotMatch(manual, /AI가 읽은 초안/);
});
