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
  assert.equal(r.estMinutes, 1 + 2 + 10);
  assert.equal(r.answer, null);
  const t = normalize({ ...s, settings: { ...s.settings, receipt: { '2026-12-07': 30, bad: 3 } } });
  assert.equal(N.weeklyReceipt(t, '2026-12-10').answer, 30);
  assert.deepEqual(Object.keys(t.settings.receipt), ['2026-12-07']);
});
