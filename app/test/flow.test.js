import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFlow, pathOf } from '../src/advisor/flow.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';

const TODAY = '2026-12-07';
const S = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig' } }));

test('흐름: 5층, 모든 선은 앞층 → 뒷층(또는 같은 층 안 검산)', () => {
  const f = buildFlow(S(), TODAY);
  const L = Object.fromEntries(f.nodes.map((n) => [n.id, n.layer]));
  assert.equal(f.layers.length, 5);
  for (const e of f.edges) assert.ok(L[e.from] <= L[e.to], `${e.from}→${e.to}`);
  for (const n of f.nodes) assert.ok(['ok', 'warn', 'bad', 'idle'].includes(n.tone));
});

test('검산 실패는 빨간 점', () => {
  assert.equal(buildFlow(S(), TODAY, { checkPass: false }).nodes.find((n) => n.id === 'cx-check').tone, 'bad');
});

test('길: 가격 제안을 고르면 원인(재료 단가)과 결과(승인 대기)가 같이 밝아짐', () => {
  const f = buildFlow(S(), TODAY);
  const p = pathOf(f, 'jd-price');
  for (const id of ['lg-price', 'cx-cost', 'in-photo', 'hu-approve']) assert.ok(p.nodes.has(id), id);
  assert.ok(!p.nodes.has('lg-notes'));
});

test('집 부엌: 세금·관청 점이 없다', () => {
  const s = S();
  s.profile.kind = 'home';
  const ids = buildFlow(s, TODAY).nodes.map((n) => n.id);
  assert.ok(!ids.includes('cx-due') && !ids.includes('hu-approve') && !ids.includes('in-rules'));
});
