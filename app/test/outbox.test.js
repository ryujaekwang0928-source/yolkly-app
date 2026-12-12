// 오프라인 발신함: 끊기면 담고, 연결되면 같은 요청 id로 순서대로 다시 보낸다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox, memStore, newReqId, isNetworkError } from '../src/store/outbox.js';
import { apiRepo, outboxFor, resetOutboxes } from '../src/store/api.js';
import { normalize, emptyState } from '../src/store/schema.js';

const offline = () => { const e = new TypeError('Failed to fetch'); return e; };

test('요청 id: 서버가 받는 형식', () => {
  const id = newReqId();
  assert.match(id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.notEqual(id, newReqId());
  assert.ok(isNetworkError(offline()));
});

test('끊겨 있으면 담고, 연결되면 같은 id로 담긴 순서대로 보낸다', async () => {
  let online = false;
  const seen = [];
  const box = createOutbox({ store: memStore(), send: async (it) => { if (!online) throw offline(); seen.push([it.id, it.body.n]); return { status: 200, json: { ok: true } }; } });
  const a = await box.sendOrQueue({ url: '/a', body: { n: 1 } });
  const b = await box.sendOrQueue({ url: '/b', body: { n: 2 } });
  assert.ok(a.queued && b.queued);
  assert.equal((await box.items()).length, 2);
  online = true;
  assert.equal(await box.flush(), 2);
  assert.deepEqual(seen, [[a.id, 1], [b.id, 2]]);
  assert.equal((await box.items()).length, 0);
});

test('담긴 게 있으면 새 요청도 뒤에 선다 (순서 보장)', async () => {
  const order = [];
  let up = false;
  const box = createOutbox({ store: memStore(), send: async (it) => { if (!up) throw offline(); order.push(it.body.n); return { status: 200, json: {} }; } });
  await box.sendOrQueue({ url: '/x', body: { n: 1 } });
  up = true;
  const r = await box.sendOrQueue({ url: '/x', body: { n: 2 } });
  assert.equal(r.queued, false);
  assert.deepEqual(order, [1, 2]);
});

test('처리 중(409 in-flight)·서버 오류는 나중에 다시, 권한 오류는 빼고 알린다', async () => {
  const dropped = [];
  let mode = 'inflight';
  const box = createOutbox({
    store: memStore(),
    send: async (it) => {
      if (it.body.n === 1 && mode === 'inflight') return { status: 409, json: { error: 'in-flight' } };
      if (it.body.n === 2) return { status: 403, json: { error: 'owner-only' } };
      return { status: 200, json: {} };
    },
    onDrop: (it) => dropped.push(it.body.n),
  });
  await box.enqueue({ url: '/1', body: { n: 1 } });
  await box.enqueue({ url: '/2', body: { n: 2 } });
  await box.enqueue({ url: '/3', body: { n: 3 } });
  assert.equal(await box.flush(), 0); // 1번이 막히면 뒤도 기다린다
  assert.equal((await box.items()).length, 3);
  assert.equal((await box.items())[0].tries, 1);
  mode = 'ok';
  assert.equal(await box.flush(), 2);
  assert.deepEqual(dropped, [2]);
  assert.equal((await box.items()).length, 0);
});

test('사장 상태 저장은 끊긴 동안 마지막 것 하나로 합친다', async () => {
  const box = createOutbox({ store: memStore(), send: async () => { throw offline(); } });
  await box.sendOrQueue({ url: '/state', method: 'PUT', body: { v: 1 }, coalesce: 'state' });
  await box.sendOrQueue({ url: '/ops', body: { op: 1 } });
  await box.sendOrQueue({ url: '/state', method: 'PUT', body: { v: 2 }, coalesce: 'state' });
  const items = await box.items();
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((x) => x.body), [{ op: 1 }, { v: 2 }]);
});

test('직원 저장: 끊기면 담고, 다음 저장 때 같은 동작을 또 만들지 않는다 · 복구되면 같은 요청 id로 한 번', async () => {
  resetOutboxes();
  const calls = [];
  let net = false;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!net) throw offline();
    calls.push({ url, id: init.headers['X-Client-Req-Id'], body: JSON.parse(init.body) });
    const st = normalize(emptyState());
    st.hygiene = [{ id: 'h1', at: '2026-12-12T08:00:00Z', by: 'Mia', device: '냉장고', kind: 'fridge', temp: 4, ok: true }];
    return new Response(JSON.stringify({ ok: true, version: 5, state: st }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const notes = [];
    let remote = null;
    let queued = 0;
    const box = outboxFor('sh_test', { store: memStore() });
    const repo = apiRepo({ shopId: 'sh_test', role: 'staff', memberKey: 'mb_mia', outbox: box, onNote: (m) => notes.push(m), onRemote: (s) => { remote = s; }, onQueue: (n) => { queued = n; } });
    const s0 = normalize(emptyState());
    const s1 = normalize({ ...s0, hygiene: [{ id: 'h1', at: '2026-12-12T08:00:00Z', by: 'Mia', device: '냉장고', kind: 'fridge', temp: 4, ok: true }] });
    assert.equal(await repo.save(s1), true);
    assert.equal(queued, 1);
    assert.ok(notes.some((m) => m.includes('담아 뒀어요')));
    assert.equal(await repo.save(s1), true); // 같은 상태를 또 저장해도 새 동작 없음
    assert.equal((await box.items()).length, 1);
    const queuedId = (await box.items())[0].id;
    net = true;
    await box.flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].id, queuedId); // 담을 때 정한 요청 id 그대로
    assert.equal(calls[0].body.ops.length, 1);
    assert.equal(calls[0].body.ops[0].type, 'hygiene.add');
    assert.equal(remote.hygiene.length, 1);
    assert.equal(queued, 0);
  } finally {
    globalThis.fetch = realFetch;
    resetOutboxes();
  }
});
