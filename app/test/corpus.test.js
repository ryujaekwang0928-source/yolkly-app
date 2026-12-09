// 현장 말뭉치를 테스트로 고정: 고칠 때 쓴 34문장 + 고칠 때 보지 않은 25문장
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, matchIngredient } from '../src/inbox/parse.js';
import { CORPUS } from './fixtures/corpus.mjs';
import { HOLDOUT } from './fixtures/holdout.mjs';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';

const s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE' } }));
for (const [label, list] of [['말뭉치', CORPUS], ['새 문장', HOLDOUT]]) {
  for (const [text, kind, name, qty, unit] of list) {
    test(`${label}: ${text}`, () => {
      const ev = parseText(text, s.ingredients, s.menus)[0];
      assert.equal(ev.kind, kind, '종류');
      if (name) assert.ok((ev.name || '').includes(name) || name.includes(ev.name || '@@'), `이름: ${ev.name}`);
      if (kind !== 'note' && kind !== 'menu') {
        if (qty === null) assert.equal(ev.qty, null, '수량은 비워 두고 묻기');
        else assert.ok(Math.abs((ev.qty ?? -99) - qty) < 0.01, `수량: ${ev.qty}`);
        if (qty !== 0) assert.equal(ev.unit || null, unit, '단위');
      }
    });
  }
}

test('재료 짝짓기: 일부만 겹치면 자동으로 짝짓지 않는다 (물 ≠ 콩나물)', () => {
  const ings = [{ id: 'a', name: '콩나물' }, { id: 'b', name: '우유' }, { id: 'c', name: '오트밀크' }];
  assert.deepEqual(matchIngredient('물', ings), { id: '', candidates: [] });
  assert.equal(matchIngredient('우유', ings).id, 'b');
  assert.equal(matchIngredient('밀크', ings).id, '');
});

test('"물 1.5L 6병": 수량 6병 + 한 병 = 1.5 l 정의', () => {
  const [e] = parseText('물 1.5L 6병 샀어');
  assert.equal(e.qty, 6); assert.equal(e.unit, '병');
  assert.deepEqual(e.unitDef, { amount: 1.5, unit: 'l' });
});
