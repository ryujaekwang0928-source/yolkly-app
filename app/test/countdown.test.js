// 9단계: 이번 달 손익분기 방어선 — 엔진 숫자만, 빠진 입력은 숨기지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { stornoPurchase, correctCash } from '../src/core/storno.js';
import { monthCountdown, monthPurchasesCents, remainingOpenDays, COUNTDOWN_DISCLAIMER } from '../src/core/countdown.js';
import { bepCard, headline } from '../src/ui/views/countdown.js';

function base() {
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.settings.openDays = 26;
  s.settings.labor = { costFactor: 1.2 };
  s.team = [{ id: 'mb_own', name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff', wageEur: 15 }];
  s.fixedCosts = [{ id: 'f1', name: '월세', monthlyCents: 210000, source: 'owner' }, { id: 'f2', name: '전기·가스', monthlyCents: 40000, source: 'owner' }];
  s.menus = [{ id: 'm1', name: '비빔밥', priceCents: 1490, taxRate: 0.07, mix: 1, lines: [] }];
  s.ingredients = [{ id: 'ing1', name: '버터', baseUnit: 'g', shopUnits: {}, purchases: [
    { id: 'p1', date: '2026-12-03', grossCents: 10700, netAmount: 10000, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' },
    { id: 'p2', date: '2026-12-04', grossCents: 21400, netAmount: 20000, vatRate: 0.07, packQty: 2, packUnit: 'kg', source: 'receipt' },
    { id: 'pf', date: '2026-12-04', grossCents: 500, vatRate: 0, entryType: 'pfand', packQty: 1, packUnit: 'pc', source: 'receipt' },
    { id: 'cn', date: '2026-12-06', grossCents: -1070, netAmount: -1000, vatRate: 0.07, entryType: 'credit_note', packQty: 0, packUnit: 'kg', source: 'receipt' },
    { id: 'old', date: '2026-11-28', grossCents: 99900, netAmount: 93364, vatRate: 0.07, packQty: 9, packUnit: 'kg', source: 'receipt' },
  ] }];
  s.shifts = [
    { id: 'sh1', memberId: 'mb_mia', name: 'Mia', role: 'staff', start: '2026-12-02T09:00:00.000Z', end: '2026-12-02T15:00:00.000Z' }, // 6시간
    { id: 'sh2', memberId: 'mb_own', name: '루크', role: 'owner', start: '2026-12-02T08:00:00.000Z', end: '2026-12-02T20:00:00.000Z' }, // 사장 근무는 인건비 아님
    { id: 'sh3', memberId: 'mb_mia', name: 'Mia', role: 'staff', start: '2026-11-30T09:00:00.000Z', end: '2026-11-30T17:00:00.000Z' }, // 지난달
  ];
  s.cash = [
    { id: 'c1', day: '2026-12-01', at: '2026-12-01T21:00:00Z', by: '루크', countedCents: 50000, zCents: 119000 },
    { id: 'c2', day: '2026-12-02', at: '2026-12-02T21:00:00Z', by: '루크', countedCents: 40000, zCents: 99000 },
  ];
  let st = normalize(s);
  st = stornoPurchase(st, 'ing1', 'p2', { at: '2026-12-05T10:00:00Z', by: '루크', reason: '중복 입력' }); // 취소 전표
  st.cash = correctCash(st.cash, { day: '2026-12-02', at: '2026-12-02T22:00:00Z', by: '루크', countedCents: 40000, zCents: 107000 }); // 마감 정정
  return normalize(st);
}

test('세전 매입: Pfand 제외 · Storno 반영 · 크레딧 노트 차감 · 지난달 제외', () => {
  const s = base();
  assert.deepEqual(monthPurchasesCents(s, '2026-12'), { cents: 10000 + 20000 - 20000 - 1000, count: 4 });
  // 소규모사업자는 매입세를 돌려받지 못하므로 총액
  const k = normalize({ ...s, profile: { ...s.profile, legalForm: 'klein' } });
  assert.equal(monthPurchasesCents(k, '2026-12').cents, 10700 + 21400 - 21400 - 1070);
});

test('방어선 계산: 고정비 + 매입 + 인건비(시급×시간×계수, 사장 제외) vs 세전 매출', () => {
  const c = monthCountdown(base(), '2026-12-14');
  assert.equal(c.parts.fixedCents, 250000);
  assert.equal(c.parts.purchasesCents, 9000);
  assert.equal(c.parts.laborHours, 6);
  assert.equal(c.parts.laborCents, 10800); // 6시간 × €15 × 1,2
  assert.equal(c.monthlyTarget, 269800);
  assert.equal(c.currentRevenueGross, 119000 + 107000); // 정정된 Z-Bon 사용, 취소된 원래 값은 빠짐
  assert.equal(c.currentRevenue, Math.round(226000 / 1.07));
  assert.equal(c.progressPct, 78);
  // 12월 14일, 오늘 아직 마감 전 → 18일 남음 × 26/31 ≈ 15 영업일
  assert.equal(c.remainingDays, 15);
  const gap = 269800 - Math.round(226000 / 1.07);
  assert.equal(c.dailyNeeded, Math.ceil((gap * 1.07) / 15));
  assert.equal(c.status, 'running');
  assert.deepEqual(c.missingDataFlags, []);
  assert.equal(c.disclaimer, COUNTDOWN_DISCLAIMER);
  assert.match(headline(c), /^방어선 78% 달성 · 남은 영업일 15일 · 일평균 €42 필요$/); // 부족분 €585,85 ×1,07 ÷ 15일 = €41,79
  // 오늘 마감을 하면 오늘은 남은 날에서 빠진다
  const s2 = base();
  s2.cash.push({ id: 'c3', day: '2026-12-14', at: '2026-12-14T21:00:00Z', by: '루크', countedCents: 10000, zCents: 10700 });
  assert.equal(monthCountdown(normalize(s2), '2026-12-14').remainingDays, Math.round((17 * 26) / 31));
});

test('방어선 돌파: 필요 매출 0, 예상 잉여 표시', () => {
  const s = base();
  s.cash.push({ id: 'c9', day: '2026-12-10', at: '2026-12-10T21:00:00Z', by: '루크', countedCents: 100000, zCents: 214000 });
  const c = monthCountdown(normalize(s), '2026-12-14');
  assert.equal(c.status, 'crossed');
  assert.equal(c.dailyNeeded, 0);
  assert.equal(c.surplusCents, Math.round(440000 / 1.07) - 269800);
  assert.ok(c.progressPct >= 100);
  assert.match(headline(c), /^방어선 돌파! 예상 잉여 \+€\d/);
});

test('말일 마감 후 남은 영업일 0일: 0으로 나누지 않는다 (Infinity·NaN 없음)', () => {
  const s = base();
  s.cash.push({ id: 'c31', day: '2026-12-31', at: '2026-12-31T21:00:00Z', by: '루크', countedCents: 10000, zCents: 10700 });
  const c = monthCountdown(normalize(s), '2026-12-31');
  assert.equal(c.remainingDays, 0);
  assert.equal(c.dailyNeeded, null);
  assert.equal(c.status, 'month-over');
  assert.ok(c.shortfallCents > 0);
  assert.ok(!JSON.stringify(c).match(/Infinity|NaN/));
  assert.match(headline(c), /이번 달 영업일 끝/);
  // 말일인데 아직 마감 전이면 오늘 하루
  assert.equal(remainingOpenDays('2026-12', '2026-12-31', 26, false), 1);
  assert.equal(remainingOpenDays('2026-02', '2026-02-28', 26, true), 0);
  // 기록이 하나도 없으면 방어선도 없음 (0으로 나누지 않음)
  const e = monthCountdown(normalize(emptyState()), '2026-12-14');
  assert.equal(e.status, 'no-target');
  assert.equal(e.progressPct, null);
  assert.equal(e.dailyNeeded, 0);
});

test('누락 데이터 플래그: 고정비·시급·계수·Z-Bon·메뉴 부가세·끝 없는 근무·인건비 중복', () => {
  const s = base();
  s.fixedCosts = [];
  s.settings.labor = {};
  s.team = [{ id: 'mb_own', name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff' }];
  s.menus = [];
  s.cash.push({ id: 'c5', day: '2026-12-05', at: '2026-12-05T21:00:00Z', by: 'Mia', countedCents: 30000, zCents: null });
  s.shifts.push({ id: 'sh9', memberId: 'mb_mia', name: 'Mia', role: 'staff', start: '2026-12-13T09:00:00.000Z', end: '' });
  const c = monthCountdown(normalize(s), '2026-12-14');
  const codes = c.missingDataFlags.map((f) => f.code);
  assert.deepEqual(codes, ['fixed-costs-missing', 'wage-missing', 'labor-factor-unset', 'open-shift', 'z-missing', 'vat-assumed']);
  assert.deepEqual(c.missingDataFlags.find((f) => f.code === 'wage-missing').names, ['Mia']);
  assert.equal(c.parts.laborCents, Math.round(6 * 13.9 * 100)); // 법정 최저 시급으로 계산하되 표시
  // 고정비에 '인건비' 항목 + 근무 기록 인건비 → 겹침 경고, 금액 빈 고정비 → 확인
  const s2 = base();
  s2.fixedCosts.push({ id: 'f3', name: '인건비', monthlyCents: 300000, source: 'owner' }, { id: 'f4', name: '보험', monthlyCents: null, source: 'estimate' });
  const c2 = monthCountdown(normalize(s2), '2026-12-14');
  assert.deepEqual(c2.missingDataFlags.map((f) => f.code), ['fixed-cost-blank', 'labor-in-fixed']);
  // 카드: 미입력 항목 있음 + 1탭 이동 버튼 + 세무사 확인 문구
  const html = bepCard({ state: normalize(s), today: '2026-12-14', ui: {} });
  assert.match(html, /미입력 항목 있음 \(확인 필요\)/);
  assert.match(html, /data-act="bep-fix" data-to="fixed"/);
  assert.match(html, /data-act="bep-fix" data-to="labor"/);
  assert.match(html, /장부 입력 기준 추정치 \(최종 정산은 세무사 확인\)/);
  const ok = bepCard({ state: base(), today: '2026-12-14', ui: {} });
  assert.doesNotMatch(ok, /미입력 항목/);
  assert.match(ok, /aria-valuenow="78"/);
});

test('시급 범위 밖 계수는 저장되지 않는다', () => {
  const s = base();
  s.settings.labor = { costFactor: 3 };
  assert.equal(normalize(s).settings.labor.costFactor, undefined);
  s.settings.labor = { costFactor: 1.25 };
  assert.equal(normalize(s).settings.labor.costFactor, 1.25);
});
