import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanIssue, linkToShop, monthLabel, sourceCount } from '../src/advisor/trends.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';
import { ISSUE } from './fixtures/trends.mjs';

test('신문: https 출처 없는 항목은 버리고, 모르는 종류는 조사로', () => {
  const c = cleanIssue(ISSUE);
  assert.equal(c.items.length, 3);
  assert.ok(c.items.every((x) => x.url.startsWith('https://')));
  assert.equal(c.items[2].kind, 'survey');
  assert.equal(c.items[2].date, '');
  assert.equal(cleanIssue({ items: [] }), null);
  assert.equal(cleanIssue(null), null);
});

test('신문 ↔ 우리 가게: 글에 나온 재료를 쓰는 메뉴와 원가율', () => {
  const s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE' } }));
  const ing = s.ingredients.find((i) => s.menus.some((m) => (m.lines || []).some((l) => l.ingredientId === i.id)));
  const item = { title: `${ing.name} 값 상승`, what: '' };
  const l = linkToShop(s, item);
  assert.ok(l && l.ingredients.includes(ing.name));
  assert.match(l.text, /메뉴 \d+개/);
  assert.equal(linkToShop(s, { title: '상관없는 이야기', what: '' }), null);
  const one = { ...s, ingredients: [...s.ingredients, { id: 'x1', name: '파', baseUnit: 'g', shopUnits: {}, purchases: [] }] };
  assert.ok(linkToShop(one, { title: '대파·파값 올라', what: '' }).ingredients.includes('파'));
  assert.ok(!(linkToShop(one, { title: '배달 파트너 수수료', what: '' }) || { ingredients: [] }).ingredients.includes('파'));
});

test('호 이름 · 출처 수', () => {
  assert.equal(monthLabel('2026-12'), '2026년 12월호');
  const c = cleanIssue(ISSUE);
  assert.equal(sourceCount([c, c, null]), 3);
});
