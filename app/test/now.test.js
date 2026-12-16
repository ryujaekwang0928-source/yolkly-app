import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import * as N from '../src/now/now.js';

test('피크·시간대', () => {
  const s = emptyState(); s.profile.category = 'cafe';
  assert.ok(N.inPeak(s, 9)); assert.ok(!N.inPeak(s, 11));
  assert.equal(N.bandOf(s, 9), 'peak');
  assert.equal(N.bandOf(s, 10), 'before');
  assert.equal(N.bandOf(s, 15), 'mid');
  assert.equal(N.bandOf(s, 21), 'close');
  assert.equal(N.bandOf(s, 2), 'after');
  const t = normalize({ ...s, settings: { ...s.settings, peak: [[18, 21]], openHour: 16, closeHour: 23 } });
  assert.deepEqual(N.peaksOf(t), [[18, 21]]); assert.equal(N.bandOf(t, 19), 'peak'); assert.equal(N.bandOf(t, 16), 'before');
});

test('승인 정렬: 기한 → 금액', () => {
  const xs = N.sortApprovals([{ id: 'a' }, { id: 'b', days: 3 }, { id: 'c', days: 3, amountCents: 5000 }, { id: 'd', days: -1 }]);
  assert.deepEqual(xs.map((x) => x.id), ['d', 'c', 'b', 'a']);
});

test('이번 주 영수증: 이번 주 것만 세고, 계산식대로 분을 더한다', () => {
  const s = emptyState();
  s.hygiene = [{ at: '2026-12-08T08:00:00Z' }, { at: '2026-12-01T08:00:00Z' }];
  s.notes = [{ id: 'n', at: '2026-12-09T10:00:00Z', text: 'x' }];
  s.swaps = [{ id: 'w', status: 'approved', decidedAt: '2026-12-09T11:00:00Z' }];
  const r = N.weeklyReceipt(s, '2026-12-10');
  assert.equal(r.weekOf, '2026-12-07');
  assert.equal(r.counts.temps, 1); assert.equal(r.counts.handovers, 1); assert.equal(r.counts.swaps, 1);
  assert.equal(r.estMinutes, 2 + 3 + 15);
  assert.equal(r.answer, null);
  const t = normalize({ ...s, settings: { ...s.settings, receipt: { '2026-12-07': 30, bad: 3 } } });
  assert.equal(N.weeklyReceipt(t, '2026-12-10').answer, 30);
  assert.deepEqual(Object.keys(t.settings.receipt), ['2026-12-07']);
});

test('이번 주 아낀 시간: 앱 안에서 끝낸 일만 · 보통 걸리는 분 × 건수 · 묻지 않는다', () => {
  const s = emptyState();
  s.hygiene = [{ at: '2026-12-08T08:00:00Z' }, { at: '2026-12-01T08:00:00Z' }]; // 이번 주 1
  s.shifts = [{ id: 'a', start: '2026-12-08T08:00:00Z', end: '2026-12-08T14:00:00Z' }, { id: 'b', start: '2026-12-09T08:00:00Z', end: '' }]; // 끝난 근무 1
  s.swaps = [{ id: 'w', status: 'approved', decidedAt: '2026-12-09T11:00:00Z' }];
  s.coverRequests = [{ id: 'cv', status: 'approved', closedAt: '2026-12-09T12:00:00Z' }, { id: 'cv2', status: 'open', createdAt: '2026-12-09T12:00:00Z' }];
  s.orders = { ing1: '2026-12-09', ing3: '2026-12-09', ing2: '2026-11-30' }; // 같은 날 두 재료 = 발주 1건
  s.cash = [{ id: 'c1', day: '2026-12-08' }, { id: 'c2', day: '2026-12-08', stornoOf: 'c1' }, { id: 'c3', day: '2026-12-01' }]; // 이번 주 정산 1건 (취소 전표 제외)
  s.ingredients = [{ id: 'i', purchases: [{ id: 'p1', date: '2026-12-08', source: 'receipt' }, { id: 'p2', date: '2026-12-09', source: 'receipt', stornoOf: 'p1' }, { id: 'p3', date: '2026-12-09', source: 'estimate' }] }];
  const r = N.timeSaved(s, '2026-12-10');
  const by = Object.fromEntries(r.items.map((x) => [x.key, x.count]));
  assert.deepEqual(by, { temps: 1, clock: 1, swaps: 1, cover: 1, orders: 1, buys: 1, closing: 1 });
  assert.equal(r.minutes, 2 + 3 + 15 + 45 + 20 + 3 + 10);
  assert.equal(r.items[0].key, 'cover'); // 많이 아낀 순
  assert.ok(r.items.every((x) => x.basis.length > 5)); // 근거 문장
  assert.equal(N.hoursMin(490), '8시간 10분');
  assert.equal(N.hoursMin(60), '1시간');
  assert.equal(N.timeSaved(emptyState(), '2026-12-10').minutes, 0);
});
