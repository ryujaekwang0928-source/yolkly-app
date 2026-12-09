// v6 화면이 어떤 상태에서도 그려지는지 (그리다 죽으면 앱이 '여는 중…'에서 멈춘다)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoStateAt, SCENES } from '../src/demo/demo.js';
import { emptyState } from '../src/store/schema.js';
import * as V from '../src/ui/views/v6.js';

const T = '2026-12-09';
const ctxOf = (s, ui = {}) => ({ state: s, ui, today: T, check: { allPass: true }, hour: 9 });
const as = (s, id) => ({ ...s, settings: { ...s.settings, activeMember: id } });

test('모든 장면 · 사장/직원 · 알약 펼침까지 v6 화면이 그려진다', () => {
  for (let i = 0; i < SCENES.length; i++) {
    const s = demoStateAt(T, i);
    for (const id of ['', s.team[0].id]) {
      for (const pill of [null, 'money', 'due', 'people']) {
        const c = ctxOf(as(s, id), { pill, demo: i === 3 ? { i: 3 } : null });
        for (const f of [V.nowView, V.approveView, V.recordsView, V.shopView, V.meView]) assert.equal(typeof f(c), 'string');
        assert.ok(V.navHtml(c, 'now', 3).includes('남기기'));
      }
    }
  }
  const e = emptyState(); e.profile.kind = 'shop'; e.profile.ownerName = 'X';
  assert.match(V.nowView(ctxOf(e)), /처음 10분/);
  assert.match(V.recordsView(ctxOf(e)), /더 쓸 수 있어요/);
});

test('돈 알약 펼침: 원가율 높은 순 3개 · 검산 실패면 숨김', () => {
  const s = as(demoStateAt(T, 4), '');
  const html = V.nowView({ ...ctxOf(s, { pill: 'money' }) });
  const names = [...html.matchAll(/<span class="pt-n">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.equal(names.length, 3);
  assert.match(V.nowView({ ...ctxOf(s, { pill: 'money' }), check: { allPass: false } }), /원가 숫자를 숨겼어요/);
});

test('데모일 때만 흐름 그래프', () => {
  const s = as(demoStateAt(T, 4), '');
  assert.match(V.nowView(ctxOf(s, { demo: { i: 4 } })), /흐름 그래프/);
  assert.doesNotMatch(V.nowView(ctxOf(s)), /흐름 그래프/);
});
