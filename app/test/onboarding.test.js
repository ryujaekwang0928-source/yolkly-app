// 11단계: 셀프 온보딩 (사장 60초 3탭 · 직원 10초 1화면) · 구독 카드 숨김 · Starter 화면 게이트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { applyOnboarding, obligationCount, nextNudge } from '../src/core/onboard.js';
import { authView, onboardView, staffOnboardView, STAFF_PROMISE } from '../src/ui/views/auth.js';
import { welcomeCard, nudgeCard, timelineView } from '../src/ui/views/timeline.js';
import { planCard, planBanner, shopView } from '../src/ui/views/v6.js';
import { applicableRules } from '../src/rules/engine.js';

const TODAY = '2026-12-15';
const OB = { kind: 'cafe', name: 'Mondschein Café', me: '루크', open: 8, close: 18, state: 'SN', city: 'leipzig', alcohol: false, takeaway: true, pos: true, staff: true };
const webCtx = (s, role = 'owner', plan = { effectiveTier: 'pro', billing: false, status: 'beta' }) => ({ state: s, today: TODAY, hour: 9, ui: { nowMin: 540, web: { shopId: 'sh_1', role, plan }, acks: {} }, check: null });

test('사장 온보딩 1단계: 업종 3가지 한 화면 · 2단계: 이름·영업시간·도시·스위치 4개', () => {
  const one = authView({ auth: { step: 'ob1', ob: {} } });
  for (const k of ['cafe', 'restaurant', 'takeaway']) assert.match(one, new RegExp(`data-act="ob-kind" data-k="${k}"`));
  assert.match(one, /어떤 가게인가요/);
  const two = onboardView({ step: 'ob2', ob: { kind: 'cafe' } });
  for (const k of ['alcohol', 'takeaway', 'pos', 'staff']) assert.match(two, new RegExp(`data-act="ob-toggle" data-k="${k}"`));
  assert.match(two, /주류 판매/); assert.match(two, /포장·배달/); assert.match(two, /POS/); assert.match(two, /직원 있음/);
  assert.match(two, /id="ob-open"[\s\S]*value="7" selected/, '카페 기본 영업 시작 07:00');
  assert.match(two, /data-act="ob-finish"/);
  assert.match(two, /id="ob-me"/);
  assert.doesNotMatch(onboardView({ step: 'ob2', shopId: 'sh_1', ob: { kind: 'cafe' } }), /id="ob-me"/, '이미 있는 가게면 내 이름 칸 없음');
});

test('온보딩 결과 → 장부: 시간대·기본 배치·의무 조건이 채워지고 끝 표시', () => {
  const s = normalize(applyOnboarding(normalize(emptyState()), OB, TODAY));
  assert.equal(s.settings.onboardingDone, true);
  assert.equal(s.settings.businessPreset, 'cafe');
  assert.equal(s.settings.openHour, 8); assert.equal(s.settings.closeHour, 18);
  assert.ok(s.settings.timeBlocks.length >= 3);
  assert.ok(s.floorMap && s.floorMap.presets.length === 1);
  assert.deepEqual([s.profile.shopName, s.profile.ownerName, s.profile.city, s.profile.state, s.profile.country], ['Mondschein Café', '루크', 'leipzig', 'SN', 'DE']);
  assert.deepEqual([s.profile.alcohol, s.profile.takeaway, s.profile.pos, s.profile.employees], [false, true, true, true]);
  assert.equal(s.profile.posOn, null, '계산대 산 날짜는 지어내지 않는다');
  assert.deepEqual(s.settings.welcome, { on: TODAY, tempDone: false, closed: false });
  // 스위치가 의무 수를 바꾼다
  const ids = (x) => applicableRules(x, TODAY).map((r) => r.rule.id);
  assert.ok(ids(s).includes('de-kasse'));
  const noPos = normalize(applyOnboarding(normalize(emptyState()), { ...OB, pos: false, staff: false }, TODAY));
  assert.ok(!ids(noPos).includes('de-kasse'));
  assert.ok(obligationCount(s, TODAY) > obligationCount(noPos, TODAY));
  // 예전 가게(값 없음)는 끝난 것으로 본다
  assert.equal(normalize({}).settings.onboardingDone, true);
});

test('3단계 환영 카드: 의무 수 + 실제 온도로 첫 기록 버튼 (4는 예시로만 채움) · 닫으면 끝', () => {
  const s = normalize(applyOnboarding(normalize(emptyState()), OB, TODAY));
  const html = welcomeCard(webCtx(s));
  assert.match(html, new RegExp(`<b class="wc-n">${obligationCount(s, TODAY)}</b>`));
  assert.match(html, /href="#admin"/);
  assert.match(html, /id="wc-temp" type="number"[^>]*value="4"/);
  assert.match(html, /온도계에 보이는 숫자로 고친 뒤/);
  assert.match(html, /data-act="wc-temp"/);
  assert.match(timelineView(webCtx(s)), /class="calm-card wc"/);
  assert.equal(welcomeCard(webCtx(s, 'staff')), '', '직원에게는 없음');
  const done = normalize({ ...s, settings: { ...s.settings, welcome: { ...s.settings.welcome, tempDone: true } } });
  assert.match(welcomeCard(webCtx(done)), /reports\/hygiene\?month=2026-12&back=now/);
  const closed = normalize({ ...s, settings: { ...s.settings, welcome: { ...s.settings.welcome, closed: true } } });
  assert.equal(welcomeCard(webCtx(closed)), '');
});

test('점진 제안: 첫 영수증·마감 3번·첫 직원 뒤 한 줄씩, 닫으면 다음 것', () => {
  let s = normalize(applyOnboarding(normalize(emptyState()), OB, TODAY));
  s = normalize({ ...s, settings: { ...s.settings, welcome: { ...s.settings.welcome, closed: true } } });
  assert.equal(nextNudge(s, TODAY), null, '아직 조건 없음');
  s = normalize({ ...s, intake: { ...s.intake, stats: { ...s.intake.stats, receipts: 1 } } });
  assert.equal(nextNudge(s, TODAY).id, 'receipt');
  assert.match(nudgeCard(webCtx(s)), /data-act="nudge-close" data-id="receipt"/);
  s = normalize({ ...s, settings: { ...s.settings, nudges: { receipt: true } }, team: [...s.team, { id: 'mb_a', name: 'A', role: 'staff' }] });
  assert.equal(nextNudge(s, TODAY, { staffCount: 1 }).id, 'staff');
  assert.equal(nextNudge(s, TODAY, { owner: false, staffCount: 1 }), null);
});

test('직원 온보딩 10초: 언어 둘 · 평가 금지 약속 한 줄(그대로) · 시작하기', () => {
  const html = staffOnboardView('ko', 'Plan Café');
  assert.match(html, /data-act="lang" data-v="ko"/); assert.match(html, /data-act="lang" data-v="de"/);
  assert.ok(html.includes(STAFF_PROMISE));
  assert.equal(STAFF_PROMISE, '이 앱의 기록은 절대 직원 평가나 점수에 쓰이지 않습니다.');
  assert.match(html, /data-act="staff-ob-go"[^>]*>시작하기</);
  assert.doesNotMatch(html, /구독|결제|€|Starter|Pro/);
});

test('구독 관리 카드: 결제 설정이 없으면 0바이트 (준비 중 문구도 없음) · 있으면 사장만', () => {
  const s = normalize(applyOnboarding(normalize(emptyState()), OB, TODAY));
  assert.equal(planCard(webCtx(s)), '');
  assert.doesNotMatch(shopView(webCtx(s)), /구독|결제 준비|€29|€59/);
  const on = webCtx(s, 'owner', { effectiveTier: 'pro', billing: true, status: 'beta', tier: 'pro', hasCustomer: false });
  const card = planCard(on);
  assert.match(card, /베타 이용 중 \(Pro 체험\)/);
  assert.match(card, /29/); assert.match(card, /59/);
  assert.match(card, /data-act="bill-checkout"/);
  assert.match(planCard(webCtx(s, 'owner', { effectiveTier: 'starter', billing: true, status: 'active', tier: 'starter', hasCustomer: true })), /Starter 구독 중[\s\S]*data-act="bill-portal"/);
  assert.equal(planCard(webCtx(s, 'staff', { effectiveTier: 'pro' })), '');
  assert.equal(planBanner(webCtx(s, 'staff', { effectiveTier: 'pro' })), '');
});

test('Starter 화면: Pro 버튼·카드는 자물쇠 없이 사라지고, 기록·문서는 그대로', () => {
  const s = normalize(applyOnboarding(normalize(emptyState()), OB, TODAY));
  const st = webCtx(s, 'owner', { effectiveTier: 'starter', billing: false });
  const home = timelineView(st);
  assert.doesNotMatch(home, /🔒|자물쇠|업그레이드|Pro 전용/);
  const shop = shopView(st);
  assert.doesNotMatch(shop, /🔒|업그레이드|Pro 전용/);
  // 해지: 읽기 전용 안내 한 줄 (결제 없으면 다시 구독 버튼 없음)
  const ro = planBanner(webCtx(s, 'owner', { effectiveTier: 'readonly', billing: false, status: 'canceled' }));
  assert.match(ro, /plan-banner/);
  assert.doesNotMatch(ro, /bill-checkout/);
});
