import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dbRepo, hasContent } from '../src/store/repo.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';

function fakeDb(init = {}) {
  const D = { ...init };
  return { D, doc: (p) => ({ get: async () => ({ data: () => D[p] ?? null }), set: async (v) => { D[p] = v; } }) };
}
const full = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE' } }));

test('빈 상태는 기록 있는 저장소를 덮어쓰지 못한다', async () => {
  const db = fakeDb({ 'shop/main': { state: JSON.stringify(full()) } });
  const r = dbRepo(db);
  await r.load();
  const empty = { ...emptyState(), agentRuns: [{ agent: 'weekly', key: 'weekly:x' }], updatedAt: new Date().toISOString() };
  assert.equal(hasContent(empty), false);
  assert.equal(await r.save(empty), false);
  assert.ok(hasContent(normalize(JSON.parse(db.D['shop/main'].state))), '기록이 그대로');
});

test("'모두 지우기'만 빈 상태 저장 허용", async () => {
  const db = fakeDb({ 'shop/main': { state: JSON.stringify(full()) } });
  const r = dbRepo(db);
  await r.load();
  assert.equal(await r.save({ ...emptyState(), wipe: true }), true);
  assert.equal(JSON.parse(db.D['shop/main'].state).wipe, undefined);
});

test('저장할 때 하루 한 번 요일 백업', async () => {
  const db = fakeDb();
  const r = dbRepo(db);
  await r.load();
  await r.save(full());
  await new Promise((res) => setTimeout(res, 5));
  const k = Object.keys(db.D).filter((x) => x.startsWith('backup/'));
  assert.equal(k.length, 1);
  const b = await r.backups();
  assert.ok(hasContent(b[0].state));
});
